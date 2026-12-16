// Trust & safety (Phase 9): job moderation, company risk, account anomaly scan and the actions admins take.
// Rule of the module: models score and explain; only an admin suspends a company or an account, and every such action
// carries a reason and an audit entry. The one automatic step is holding a high-risk job for review (not public until
// an admin approves it), which doesn't touch the account that posted it.
import { settings, feature } from '../../lib/settings.js';
import { config } from '../../config.js';
import { Job, Company, User, File, Session, Application, Message, AuditLog, RiskFlag, MatchResult } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { notify } from '../../lib/notify.js';
import { logger } from '../../lib/logger.js';
import { getQueue } from '../../lib/queue.js';
import { publicId } from '../../lib/ids.js';

export const HOLD_THRESHOLD = () => Number(process.env.MODERATION_HOLD_THRESHOLD || settings().moderation.holdThreshold); // ≥ held until reviewed
export const REVIEW_THRESHOLD = () => Number(process.env.MODERATION_REVIEW_THRESHOLD || settings().moderation.reviewThreshold); // ≥ stays public, listed for review
const MODERATE = 'moderate-job';

const adminIds = async () => (await User.find({ role: 'admin', status: 'active' }).select('_id')).map((u) => u._id);
const companyStaffIds = async (companyId, roles = ['owner', 'recruiter']) => (await User.find({ companyId, companyRole: { $in: roles }, status: { $ne: 'deleted' } }).select('_id')).map((u) => u._id);
const jobText = (j) => [j.title, j.summary, ...(j.responsibilities || [])].filter(Boolean).join(' ');

// ---------- jobs ----------

async function jobContext(job) {
  const [company, recent, salaries] = await Promise.all([
    Company.findById(job.companyId),
    Job.find({ _id: { $ne: job._id }, status: { $ne: 'Draft' }, createdAt: { $gte: new Date(Date.now() - 60 * 864e5) } }).sort({ createdAt: -1 }).limit(200).select('title summary responsibilities'),
    Job.find({ status: 'Open', 'salary.max': { $gt: 0 } }).select('salary.max').limit(1000),
  ]);
  const s = salaries.map((j) => j.salary.max).sort((a, b) => a - b);
  return {
    company: company && { verified: company.verification?.status === 'verified', ageDays: Math.floor((Date.now() - company.createdAt) / 864e5), name: company.name },
    others: recent.map(jobText),
    marketMedian: s.length >= 5 ? s[Math.floor(s.length / 2)] : null,
    companyDoc: company,
  };
}

// Scores a job and applies the moderation rules. Returns the AI result, or null when the AI service is unavailable
// (the job keeps its current state and a retry is queued by the caller).
export async function moderateJob(job, { reason = 'publish' } = {}) {
  const ctx = await jobContext(job);
  const r = await aiClient.call('/v1/risk/job', {
    method: 'POST', timeoutMs: 8000,
    body: { job: { title: job.title, summary: job.summary || '', responsibilities: job.responsibilities || [], requirements: { mustHave: job.requirements?.mustHave || [] }, salary: { min: job.salary?.min || 0, max: job.salary?.max || 0 } }, company: ctx.company, others: ctx.others, marketMedian: ctx.marketMedian },
  });
  const m = job.moderation || {};
  const before = m.status || 'approved';
  let status = before;
  if (before !== 'removed') {
    const adminApproved = m.decision === 'approved' && m.checkedVersion === job.version; // an admin already cleared this exact text
    if (adminApproved) status = 'approved';
    else if (r.score >= HOLD_THRESHOLD()) status = feature('fraudHold') ? 'pending' : 'review'; // flag off: listed for review, stays public
    else if (r.score >= REVIEW_THRESHOLD() || (m.reports || 0) >= 3 || before === 'hidden' || (before === 'review' && !m.decision)) status = 'review'; // edited hidden jobs and reported ones keep a place in the queue
    else status = 'approved';
  }
  job.set('moderation', {
    ...(m.toObject?.() || m), status, riskScore: r.score, category: r.category, signals: r.signals.map((s) => s.text), modelProbability: r.modelProbability,
    checkedAt: new Date(), checkedVersion: job.version, modelVersion: r.modelVersion,
    ...(status !== before && before === 'hidden' ? { decision: null } : {}),
  });
  await job.save();
  if (status === 'pending' && before !== 'pending') {
    const title = `“${job.title}” is under review`;
    await notify(await companyStaffIds(job.companyId), { type: 'risk', title, body: 'Our automated checks asked a HireMind admin to look at this job before students can see it. You’ll hear back soon; you don’t need to do anything.', to: `/recruiter/jobs/${publicId(job)}`, pref: 'status' });
    await notify(await adminIds(), { type: 'risk', title: `Job held for review (risk ${r.score})`, body: `${ctx.companyDoc?.name || 'A company'} · ${job.title} · ${r.category}`, to: '/admin/moderation' });
  }
  if (r.score >= 70 && ctx.companyDoc) {
    await raiseFlag({
      kind: 'company', type: 'Fraud pattern', subjectId: ctx.companyDoc._id, subject: `${ctx.companyDoc.name} (company)`, score: r.score, source: 'job-risk',
      signals: [`Job “${job.title}” scored ${r.score} (${r.category})`, ...r.signals.slice(0, 3).map((s) => s.text)],
    });
  }
  logger.info({ jobId: String(job._id), reason, score: r.score, from: before, to: status }, 'Job moderated');
  return r;
}

export async function enqueueModeration(jobId, reason) {
  try { await (await getQueue(MODERATE)).add({ jobId: String(jobId), reason }, { attempts: 5 }); } catch (err) { logger.warn({ err: err.message }, 'Could not queue job moderation'); }
}

// Synchronous check (publish, edit); falls back to the queue when the AI service is down so a scam can't slip
// through for good. Returns the updated job.
export async function moderateNowOrLater(job, reason) {
  try { await moderateJob(job, { reason }); } catch (err) {
    logger.warn({ err: err.message, jobId: String(job._id) }, 'Job risk check unavailable, queued');
    await enqueueModeration(job._id, reason);
  }
  return job;
}

export async function startModerationWorker() {
  const q = await getQueue(MODERATE);
  q.process(async (j) => {
    const job = await Job.findById(j.data.jobId);
    if (job && job.status !== 'Draft') await moderateJob(job, { reason: j.data.reason });
  }, { concurrency: 1 });
  // Backfill: open jobs that were never checked (seeded data, or posted while the AI service was down).
  const unchecked = await Job.find({ status: 'Open', 'moderation.checkedAt': null }).select('_id').limit(500);
  for (const j of unchecked) await enqueueModeration(j._id, 'backfill');
  return q;
}

// ---------- companies ----------

export async function companyRisk(company) {
  const [docs, owner, jobs, members] = await Promise.all([
    File.find({ companyId: company._id, purpose: 'verification-document' }).select('originalName'),
    User.findOne({ companyId: company._id, companyRole: 'owner' }).select('email'),
    Job.find({ companyId: company._id }).select('createdAt moderation.riskScore'),
    User.find({ companyId: company._id }).select('_id'),
  ]);
  const firstHour = jobs.filter((j) => j.createdAt - company.createdAt < 3600e3).length;
  const ips = await Session.distinct('ip', { userId: { $in: members.map((m) => m._id) }, ip: { $ne: null } });
  let shared = 0;
  if (ips.length) {
    const suspended = await User.find({ status: 'suspended', _id: { $nin: members.map((m) => m._id) } }).select('_id');
    if (suspended.length) shared = (await Session.distinct('userId', { userId: { $in: suspended.map((u) => u._id) }, ip: { $in: ips.filter((ip) => !/^(::1|127\.|::ffff:127\.)/.test(ip)) } })).length;
  }
  const r = await aiClient.call('/v1/risk/company', {
    method: 'POST', timeoutMs: 5000,
    body: { name: company.name, website: company.website || '', ownerEmail: owner?.email || '', documents: docs.map((d) => d.originalName), ageDays: Math.floor((Date.now() - company.createdAt) / 864e5), jobsFirstHour: firstHour, sharedIpWithSuspended: shared, maxJobRisk: Math.max(0, ...jobs.map((j) => j.moderation?.riskScore || 0)) },
  });
  company.set('verification.riskScore', r.score);
  company.set('verification.riskReasons', r.reasons);
  company.set('verification.riskPositives', r.positives);
  company.set('verification.riskAt', new Date());
  await company.save();
  if (r.score >= 70) await raiseFlag({ kind: 'company', type: 'Fraud pattern', subjectId: company._id, subject: `${company.name} (company)`, score: r.score, source: 'company-risk', signals: r.reasons });
  return r;
}

export async function companyRiskSafe(company) {
  try { return await companyRisk(company); } catch (err) { logger.warn({ err: err.message }, 'Company risk unavailable'); return null; }
}

// Suspend or reactivate a company. Admin-only, reason required, audited by the caller.
export async function setCompanyStatus(company, status, reason, actor) {
  company.status = status;
  company.statusReason = status === 'suspended' ? reason : null;
  await company.save();
  await Job.updateMany({ companyId: company._id }, { $set: { 'moderation.companyHold': status === 'suspended' } });
  const staff = await User.find({ companyId: company._id }).select('_id email name');
  if (status === 'suspended') {
    await Session.updateMany({ userId: { $in: staff.map((u) => u._id) }, revokedAt: null }, { revokedAt: new Date() });
    // Students who applied to its open jobs are told the jobs were taken down, so nobody pays a scammer.
    const jobs = await Job.find({ companyId: company._id }).select('_id title');
    const apps = await Application.find({ jobId: { $in: jobs.map((j) => j._id) } }).select('candidateId');
    await notify([...new Set(apps.map((a) => String(a.candidateId)))], { type: 'risk', title: `Jobs from ${company.name} were taken down`, body: 'HireMind suspended this company after a review. Never pay an employer to apply or to get a job. If they contacted you outside HireMind, please report it.', to: '/student/applications', pref: 'status' });
  }
  await notify(staff.map((u) => u._id), { type: 'verify', title: status === 'suspended' ? `${company.name} has been suspended` : `${company.name} is active again`, body: status === 'suspended' ? `Reason: ${reason}. Contact support if you believe this is a mistake.` : 'Your jobs are visible again.', pref: 'status' });
  logger.info({ companyId: String(company._id), status, by: actor?.name }, 'Company status changed');
}

// ---------- risk flags ----------

export async function raiseFlag({ kind, type, subjectId, subject, score, signals, source }) {
  const dedupeKey = `${kind}:${subjectId}:${type}`;
  const open = await RiskFlag.findOne({ dedupeKey, status: 'Open' });
  if (open) {
    open.score = Math.max(open.score, score);
    open.signals = [...new Set([...signals, ...open.signals])].slice(0, 8);
    await open.save();
    return open;
  }
  const flag = await RiskFlag.create({ kind, type, subjectId, subject, score, signals: signals.slice(0, 8), source, dedupeKey });
  if (score >= 60) await notify(await adminIds(), { type: 'risk', title: `${type}: ${subject}`, body: signals[0] || '', to: '/admin/risk' });
  return flag;
}

// ---------- anomaly scan ----------

// The model ranks accounts by how unusual they are; these floors keep ordinary low-volume accounts out of the queue.
const FLOORS = { applications24h: 25, messages24h: 60, jobsPosted24h: 6, failedLogins24h: 10, newIps24h: 4 };
const TYPE_BY_FEATURE = { applications24h: 'Mass applying', avgMatchApplied: 'Mass applying', messages24h: 'Message spam', jobsPosted24h: 'Posting burst', failedLogins24h: 'Unusual login', newIps24h: 'Unusual login' };

export async function accountFeatures(now = new Date()) {
  const since = new Date(now.getTime() - 864e5);
  const users = await User.find({ role: { $in: ['student', 'recruiter'] }, status: { $in: ['active', 'flagged', 'pending'] } }).select('name email role companyId');
  const ids = users.map((u) => u._id);
  const [apps, msgs, posts, fails, sessions] = await Promise.all([
    Application.find({ candidateId: { $in: ids }, appliedAt: { $gte: since } }).select('candidateId profileId jobId'),
    Message.aggregate([{ $match: { fromId: { $in: ids }, createdAt: { $gte: since } } }, { $group: { _id: '$fromId', n: { $sum: 1 } } }]),
    AuditLog.aggregate([{ $match: { action: 'job.create', actorId: { $in: ids }, at: { $gte: since } } }, { $group: { _id: '$actorId', n: { $sum: 1 } } }]),
    AuditLog.aggregate([{ $match: { action: 'auth.login_failed', at: { $gte: since } } }, { $group: { _id: '$targetId', n: { $sum: 1 } } }]),
    Session.find({ userId: { $in: ids }, createdAt: { $gte: since }, ip: { $ne: null } }).select('userId ip'),
  ]);
  const matches = apps.length ? await MatchResult.find({ $or: apps.slice(0, 2000).map((a) => ({ profileId: a.profileId, jobId: a.jobId })) }).select('profileId jobId total') : [];
  const matchOf = new Map(matches.map((m) => [`${m.profileId}|${m.jobId}`, m.total]));
  const by = (rows) => new Map(rows.map((r) => [String(r._id), r.n]));
  const [M, P, F] = [by(msgs), by(posts), by(fails)];
  const A = new Map(); const S = new Map();
  for (const a of apps) {
    const k = String(a.candidateId); const e = A.get(k) || { n: 0, sum: 0, scored: 0 };
    e.n += 1; const t = matchOf.get(`${a.profileId}|${a.jobId}`); if (t != null) { e.sum += t; e.scored += 1; }
    A.set(k, e);
  }
  for (const s of sessions) { const k = String(s.userId); S.set(k, (S.get(k) || new Set()).add(s.ip)); }
  return users.map((u) => {
    const k = String(u._id); const a = A.get(k);
    return { user: u, features: {
      applications24h: a?.n || 0, avgMatchApplied: a?.scored ? Math.round(a.sum / a.scored) : 70, messages24h: M.get(k) || 0,
      jobsPosted24h: P.get(k) || 0, failedLogins24h: F.get(k) || 0, newIps24h: S.get(k)?.size || 0,
    } };
  });
}

export async function runAnomalyScan({ now = new Date(), actor = null } = {}) {
  const rows = await accountFeatures(now);
  const r = await aiClient.call('/v1/risk/anomaly', { method: 'POST', timeoutMs: 30000, body: { accounts: rows.map((x) => ({ id: String(x.user._id), features: x.features })) } });
  const byId = new Map(rows.map((x) => [String(x.user._id), x]));
  const raised = [];
  for (const f of r.flagged || []) {
    const row = byId.get(f.id);
    const over = Object.entries(FLOORS).filter(([k, min]) => row.features[k] >= min).map(([k]) => k);
    if (!over.length) continue;
    const u = row.user;
    const flag = await raiseFlag({ kind: 'user', type: TYPE_BY_FEATURE[over[0]] || 'Unusual activity', subjectId: u._id, subject: `${u.name} (${u.role})`, score: Math.max(f.risk, 50), signals: f.signals, source: 'anomaly-scan' });
    raised.push(String(flag._id));
  }
  const summary = { scored: r.scored, modelFlagged: (r.flagged || []).length, raised: raised.length };
  await AuditLog.create({ actorId: actor?._id || null, actorName: actor?.name || 'System', actorRole: actor ? 'admin' : 'system', action: 'risk.scan', targetType: 'platform', meta: summary });
  return summary;
}

const zonedHour = (d) => Number(new Intl.DateTimeFormat('en-US', { timeZone: config.APP_TIMEZONE, hour: 'numeric', hourCycle: 'h23' }).format(d));

// Nightly at 02:00 (APP_TIMEZONE). Hourly tick; a scan in the last 20 hours means tonight's already done.
export function startAnomalyScheduler() {
  const tick = async () => {
    if (zonedHour(new Date()) !== 2) return;
    if (await AuditLog.exists({ action: 'risk.scan', at: { $gte: new Date(Date.now() - 20 * 3600e3) } })) return;
    runAnomalyScan().then((s) => logger.info(s, 'Nightly anomaly scan')).catch((err) => logger.error({ err: err.message }, 'Anomaly scan failed'));
  };
  const t = setInterval(() => { tick().catch(() => {}); }, 60 * 60 * 1000);
  t.unref?.();
  return t;
}

// Signups vs flagged accounts per day, for the Risk center chart.
export async function anomalySeries(days = 14, now = new Date()) {
  const start = new Date(now.getTime() - (days - 1) * 864e5);
  start.setUTCHours(0, 0, 0, 0);
  const [users, flags] = await Promise.all([User.find({ createdAt: { $gte: start } }).select('createdAt'), RiskFlag.find({ detectedAt: { $gte: start } }).select('detectedAt')]);
  const key = (d) => new Intl.DateTimeFormat('en-US', { timeZone: config.APP_TIMEZONE, month: 'short', day: 'numeric' }).format(d);
  const out = [];
  for (let i = 0; i < days; i += 1) out.push({ day: key(new Date(start.getTime() + i * 864e5 + 12 * 3600e3)), signups: 0, flagged: 0 });
  const idx = new Map(out.map((o, i) => [o.day, i]));
  for (const u of users) { const i = idx.get(key(u.createdAt)); if (i != null) out[i].signups += 1; }
  for (const f of flags) { const i = idx.get(key(f.detectedAt)); if (i != null) out[i].flagged += 1; }
  return out;
}

// ---------- resumes ----------

export async function flagResumeIntegrity(resume, parsed) {
  const integ = parsed?.integrity;
  if (!integ?.suspicious) return null;
  const user = await User.findById(resume.userId).select('name');
  return raiseFlag({
    kind: 'resume', type: 'Hidden text in resume', subjectId: resume.userId, subject: `${user?.name || 'A student'} (resume “${resume.name}”)`,
    score: integ.injections?.length ? 70 : 55, source: 'resume-integrity',
    signals: [...integ.findings, ...(integ.injections || []).map((i) => `Instruction aimed at AI: “${i.slice(0, 80)}”`), 'The hidden text was ignored, so match scores are unaffected'],
  });
}

