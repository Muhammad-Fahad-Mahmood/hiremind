// Student AI (Phase 7): resume analysis (C6), rewrites (A4), recommendations (C7), career assistant, Job Match Lab,
// student dashboard and the weekly recommendations digest. The AI service does the work; this layer gathers the
// student's data, caches deterministic results and records feedback.
import { feature } from '../../lib/settings.js';
import { Application, Job, Resume, ResumeReport, RecoFeedback, StudentProfile, User, Notification } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { AppError, notFound } from '../../lib/errors.js';
import { byPublicId, publicId } from '../../lib/ids.js';
import { notify } from '../../lib/notify.js';
import { logger } from '../../lib/logger.js';
import { config } from '../../config.js';
import { toCandidate } from '../profiles/profiles.routes.js';
import { withCompanies, isPublic, publicJobFilter } from '../jobs/jobs.service.js';
import { matchesForStudent } from '../matching/matching.service.js';
import { toResumeDto } from '../resumes/resumes.service.js';

export const RUBRIC_VERSION = '1.0.0';

const aiDown = (err) => new AppError(503, 'AI_UNAVAILABLE', 'The AI service isn’t available right now. Try again in a minute.', { cause: err.code });

export async function profileOf(user) {
  const profile = await StudentProfile.findOne({ userId: user._id });
  if (!profile) throw notFound('Profile not found');
  return { profile, candidate: toCandidate(profile, user) };
}

// Open public jobs as the AI service expects them, plus the student's applied job ids.
async function openJobs(user) {
  const [jobs, apps] = await Promise.all([Job.find(publicJobFilter()), Application.find({ candidateId: user._id }).select('jobId stage')]);
  const pub = jobs.filter(isPublic);
  const dtos = await withCompanies(pub);
  const appliedIds = new Set(apps.filter((a) => a.stage !== 'Withdrawn').map((a) => String(a.jobId)));
  return { jobs: pub, dtos, applied: pub.filter((j) => appliedIds.has(String(j._id))).map(publicId) };
}

// ---------- resume analysis (C6) ----------

async function resumeFor(user, resumeId) {
  if (resumeId) {
    const r = await Resume.findOne({ ...byPublicId(resumeId), userId: user._id });
    if (!r) throw notFound('Resume not found');
    return r;
  }
  return (await Resume.findOne({ userId: user._id, isDefault: true })) || Resume.findOne({ userId: user._id }).sort({ version: -1 });
}

// The analysis reads the student's profile (what recruiters see and what matching uses) and, for an uploaded file,
// that file's layout facts (for the ATS checks). Cached per resume version × profile version × rubric version.
export async function analysisFor(user, { resumeId, fresh = false } = {}) {
  const [{ profile, candidate }, resume] = await Promise.all([profileOf(user), resumeFor(user, resumeId)]);
  const key = { userId: user._id, resumeId: resume?._id || null, parsedAt: resume?.parsedAt || null, profileVersion: profile.profileVersion, rubricVersion: RUBRIC_VERSION };
  let doc = fresh ? null : await ResumeReport.findOne(key);
  const cached = !!doc;
  if (!doc) {
    let result;
    try {
      result = await aiClient.call('/v1/analyze/resume', { method: 'POST', timeoutMs: 20000, body: { candidate, layout: resume?.parsed?.layout || null } });
    } catch (err) { throw aiDown(err); }
    doc = await ResumeReport.findOneAndUpdate(key, { $set: { ...key, resumeVersion: resume?.version, overall: result.overall, ats: result.ats, result } }, { upsert: true, new: true });
    if (resume) await Resume.updateOne({ _id: resume._id }, { scores: { overall: result.overall, ats: result.ats } });
  }
  return {
    report: { ...doc.result, at: doc.updatedAt, cached },
    resume: resume ? toResumeDto(resume) : null,
    basis: resume?.parsed?.layout ? 'file' : 'profile', // 'profile' = no uploaded file, so no ATS score
  };
}

// Score history: the latest report for each resume version.
export async function analysisHistory(user) {
  const [reports, resumes] = await Promise.all([ResumeReport.find({ userId: user._id }).sort({ updatedAt: 1 }).select('resumeId resumeVersion overall ats updatedAt profileVersion'),
    Resume.find({ userId: user._id }).select('name version seedKey')]);
  const R = new Map(resumes.map((r) => [String(r._id), r]));
  const latest = new Map();
  for (const r of reports) latest.set(String(r.resumeId), r);
  return [...latest.values()].map((r) => ({ resumeId: r.resumeId ? publicId(R.get(String(r.resumeId))) : null, name: R.get(String(r.resumeId))?.name || 'Profile',
    version: r.resumeVersion || null, overall: r.overall, ats: r.ats, at: r.updatedAt })).sort((a, b) => (a.version || 0) - (b.version || 0));
}

// ---------- rewrites (A4) ----------

export async function rewritesFor(user, targetRole) {
  const { candidate } = await profileOf(user);
  try {
    return await aiClient.call('/v1/generate/rewrite', { method: 'POST', timeoutMs: 45000, body: { candidate, ...(targetRole ? { targetRole } : {}) } });
  } catch (err) { throw aiDown(err); }
}

export async function tailorFor(user, jobId) {
  const job = await Job.findOne(byPublicId(jobId));
  if (!job || !isPublic(job)) throw notFound('Job not found');
  const [{ candidate }, [dto]] = await Promise.all([profileOf(user), withCompanies([job])]);
  try {
    return { job: dto, ...(await aiClient.call('/v1/generate/tailor', { method: 'POST', body: { candidate, job: dto, company: dto.company?.name || null } })) };
  } catch (err) { throw aiDown(err); }
}

// ---------- recommendations (C7) ----------

export async function feedbackOf(user) {
  const fb = await RecoFeedback.find({ userId: user._id });
  const jobs = await Job.find({ _id: { $in: fb.map((f) => f.jobId) } }).select('seedKey');
  const J = new Map(jobs.map((j) => [String(j._id), publicId(j)]));
  return { up: fb.filter((f) => f.value === 'up').map((f) => J.get(String(f.jobId))).filter(Boolean), down: fb.filter((f) => f.value === 'down').map((f) => J.get(String(f.jobId))).filter(Boolean) };
}

export async function recommendationsFor(user, { limit = 20 } = {}) {
  const [{ candidate }, { dtos, applied }, feedback, scored] = await Promise.all([profileOf(user), openJobs(user), feedbackOf(user), matchesForStudent(user)]);
  // Cached match scores (Phase 5) so recommendations agree with the scores shown everywhere else.
  const matches = Object.fromEntries(scored.matches.filter((m) => m.match).map((m) => [m.jobId, m.match]));
  let r;
  try {
    r = await aiClient.call('/v1/recommend', { method: 'POST', timeoutMs: 20000, body: { candidate, jobs: dtos, matches, feedback, applied, limit } });
  } catch (err) { throw aiDown(err); }
  const J = new Map(dtos.map((j) => [j.id, j]));
  return { items: r.items.map((x) => ({ ...x, job: J.get(x.jobId) })).filter((x) => x.job), feedback, version: r.version };
}

export async function setFeedback(user, jobId, value) {
  const job = await Job.findOne(byPublicId(jobId)).select('_id');
  if (!job) throw notFound('Job not found');
  if (value === null) await RecoFeedback.deleteOne({ userId: user._id, jobId: job._id });
  else await RecoFeedback.updateOne({ userId: user._id, jobId: job._id }, { $set: { value } }, { upsert: true });
  return feedbackOf(user);
}

// ---------- career assistant + Job Match Lab ----------

export async function careerFor(user, whatIf = []) {
  const [{ candidate }, { dtos }] = await Promise.all([profileOf(user), openJobs(user)]);
  let r;
  try {
    r = await aiClient.call('/v1/career', { method: 'POST', timeoutMs: 30000, body: { candidate, jobs: dtos, whatIf } });
  } catch (err) { throw aiDown(err); }
  const J = new Map(dtos.map((j) => [j.id, { id: j.id, title: j.title, company: j.company }]));
  return { ...r, gaps: r.gaps.map((g) => ({ ...g, jobs: g.jobs.map((id) => J.get(id)).filter(Boolean) })),
    whatIf: r.whatIf && { ...r.whatIf, rows: r.whatIf.rows.map((x) => ({ ...x, job: J.get(x.jobId) })) } };
}

export async function matchExternal(user, text) {
  const { candidate } = await profileOf(user);
  try {
    return await aiClient.call('/v1/match/external', { method: 'POST', timeoutMs: 30000, body: { candidate, text } });
  } catch (err) { throw aiDown(err); }
}

// ---------- student dashboard ----------

const COMPLETENESS = [
  ['headline', (c) => !!c.headline], ['summary', (c) => (c.summary || '').split(/\s+/).length >= 15], ['skills', (c) => c.skills.length >= 5],
  ['experience or projects', (c) => c.experience.length + c.projects.length >= 1], ['education', (c) => c.education.length >= 1],
  ['location', (c) => !!c.location], ['phone', (c) => !!c.phone], ['job preferences', (c) => !!(c.preferences?.targetRoles?.length || c.preferences?.cities?.length)],
];

export async function dashboardFor(user) {
  const [{ candidate }, apps, unread, report, scored] = await Promise.all([
    profileOf(user), Application.find({ candidateId: user._id }).select('stage'), Notification.countDocuments({ userId: user._id, read: false }),
    ResumeReport.findOne({ userId: user._id }).sort({ updatedAt: -1 }).select('overall ats updatedAt resumeId'), matchesForStudent(user)]);
  const byStage = {};
  for (const a of apps) byStage[a.stage] = (byStage[a.stage] || 0) + 1;
  const done = COMPLETENESS.filter(([, f]) => f(candidate));
  let recommendations = [];
  try { recommendations = (await recommendationsFor(user, { limit: 3 })).items; } catch { /* AI down: the page shows the rest */ }
  return {
    completeness: { pct: Math.round((100 * done.length) / COMPLETENESS.length), missing: COMPLETENESS.filter(([, f]) => !f(candidate)).map(([k]) => k) },
    applications: { total: apps.length, active: apps.filter((a) => !['Rejected', 'Withdrawn', 'Hired'].includes(a.stage)).length, byStage },
    saved: (user.savedJobs || []).length, unread,
    strongMatches: scored.matches.filter((m) => m.match?.tier === 'Strong').length,
    resumeScore: report ? { overall: report.overall, ats: report.ats, at: report.updatedAt } : null,
    recommendations,
  };
}

// ---------- weekly digest ----------

const weekdayHour = (d) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: config.APP_TIMEZONE, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d).map((p) => [p.type, p.value]));
  return { weekday: parts.weekday, hour: Number(parts.hour) };
};

// Sends each opted-in student their top new job picks, at most once every 6 days. Returns how many were sent.
export async function runWeeklyDigest(now = new Date()) {
  if (!feature('recommendations')) return { sent: 0, considered: 0, disabled: true };
  const cutoff = new Date(now.getTime() - 6 * 864e5);
  const students = await User.find({ role: 'student', status: 'active', 'notificationPrefs.digest': { $ne: false }, $or: [{ lastDigestAt: null }, { lastDigestAt: { $lt: cutoff } }] });
  let sent = 0;
  for (const u of students) {
    try {
      u.lastDigestAt = now; // marked first, so a student whose picks can't be computed isn't retried every hour
      await u.save();
      const { items } = await recommendationsFor(u, { limit: 5 });
      const picks = items.filter((x) => x.match.tier !== 'Weak').slice(0, 3);
      if (!picks.length) continue;
      await notify(u._id, { type: 'ai', title: `Your weekly job picks: ${picks.length} match${picks.length > 1 ? 'es' : ''}`,
        body: picks.map((p) => `${p.job.title} at ${p.job.company?.name || 'a company'} (${p.match.total}%)`).join(' · '), to: '/student/jobs?sort=recommended',
        pref: 'digest', emailSubject: 'Your weekly HireMind job picks' });
      sent += 1;
    } catch (err) {
      logger.warn({ err: err.message, userId: String(u._id) }, 'Digest skipped for a student');
    }
  }
  return { sent, considered: students.length };
}

// Checks every hour; runs on Mondays from 09:00 (APP_TIMEZONE). lastDigestAt keeps it to one digest per student per week.
export function startDigestScheduler() {
  const tick = () => {
    const { weekday, hour } = weekdayHour(new Date());
    if (weekday === 'Mon' && hour >= 9) runWeeklyDigest().then((r) => r.sent && logger.info(r, 'Weekly digest sent')).catch((err) => logger.error({ err: err.message }, 'Weekly digest failed'));
  };
  const t = setInterval(tick, 60 * 60 * 1000);
  t.unref?.();
  return t;
}
