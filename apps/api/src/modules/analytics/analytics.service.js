// Analytics (Phase 10). Every number is computed from the database at request time (aggregation over the company's or
// the platform's records), so totals always match what a direct count would give. AI is used only to word insights
// from these numbers (A8) and to compute the adverse-impact statistics (A5); neither can change a figure.
import { Application, Job, MatchResult, FeedbackEvent, Interview, User, Company, Demographic, DEMOGRAPHIC_DIMENSIONS, AiCall, RiskFlag, Ticket } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { publicId } from '../../lib/ids.js';
import { logger } from '../../lib/logger.js';
import { settings } from '../../lib/settings.js';
import { effectivePlan } from '../../lib/billing.js';
import { publicJobFilter } from '../jobs/jobs.service.js';

const DAY = 864e5;
const RANK = { Applied: 0, Screening: 1, Shortlisted: 2, Interview: 3, Offer: 4, Hired: 5 };
export const AI_SOURCES = ['AI recommendation', 'Talent search', 'Rediscovery'];

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

// Highest stage an application reached (Rejected/Withdrawn don't count as progress), and when it first reached a rank.
export function reached(app) {
  let max = RANK[app.stage] ?? 0;
  for (const h of app.history || []) if (RANK[h.stage] > max) max = RANK[h.stage];
  return max;
}
const firstAt = (app, rank) => {
  const hits = (app.history || []).filter((h) => (RANK[h.stage] ?? -1) >= rank && h.at).map((h) => new Date(h.at).getTime());
  return hits.length ? Math.min(...hits) : null;
};
const daysTo = (app, rank) => { const t = firstAt(app, rank); return t == null ? null : Math.max(0, (t - new Date(app.appliedAt).getTime()) / DAY); };
const firstDecisionDays = (app) => {
  const first = (app.history || []).filter((h) => h.stage !== 'Applied' && h.at).map((h) => new Date(h.at).getTime()).sort((a, b) => a - b)[0];
  return first == null ? null : Math.max(0, (first - new Date(app.appliedAt).getTime()) / DAY);
};

// ---------- recruiter ----------

async function companyData(companyId, jobPublicId) {
  const jobs = await Job.find({ companyId }).select('title status postedAt createdAt seedKey publicId requirements').lean();
  const scope = jobPublicId ? jobs.filter((j) => publicId(j) === jobPublicId || String(j._id) === jobPublicId) : jobs;
  const jobIds = scope.map((j) => j._id);
  const apps = await Application.find({ jobId: { $in: jobIds } }).select('jobId candidateId profileId stage rejectionReason source appliedAt history').lean();
  const matches = await MatchResult.find({ jobId: { $in: jobIds }, profileId: { $in: apps.map((a) => a.profileId) } }).select('profileId jobId total tier result.missingMust').lean();
  const matchOf = new Map(matches.map((m) => [`${m.profileId}:${m.jobId}`, m]));
  return { jobs: scope, allJobs: jobs, apps, matchOf: (a) => matchOf.get(`${a.profileId}:${a.jobId}`) };
}

function weeksBack(now, weeks) {
  const end = new Date(now); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - (weeks * 7 - 1) * DAY);
  return Array.from({ length: weeks }, (_, i) => ({ from: new Date(start.getTime() + i * 7 * DAY), to: new Date(start.getTime() + (i + 1) * 7 * DAY) }));
}
const label = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function kpisFor(apps, from, to) {
  const cohort = apps.filter((a) => a.appliedAt >= from && a.appliedAt < to);
  const tts = cohort.map((a) => daysTo(a, RANK.Shortlisted)).filter((x) => x != null);
  const shortlisted = cohort.filter((a) => reached(a) >= RANK.Shortlisted).length;
  const offers = cohort.filter((a) => reached(a) >= RANK.Offer);
  const resolved = offers.filter((a) => ['Hired', 'Rejected', 'Withdrawn'].includes(a.stage));
  const hired = offers.filter((a) => a.stage === 'Hired').length;
  return { applications: cohort.length, timeToShortlistDays: round1(median(tts)), shortlisted, shortlistRate: pct(shortlisted, cohort.length), offers: offers.length, offersResolved: resolved.length, hired, offerAcceptance: pct(hired, resolved.length) };
}

export async function recruiterAnalytics(user, { weeks = 12, jobId, now = new Date() } = {}) {
  const { jobs, allJobs, apps, matchOf } = await companyData(user.companyId, jobId);
  const buckets = weeksBack(now, weeks);
  const from = buckets[0].from; const to = buckets.at(-1).to;
  const prevFrom = new Date(from.getTime() - (to - from));
  const current = kpisFor(apps, from, to);
  const previous = kpisFor(apps, prevFrom, from);
  const cohort = apps.filter((a) => a.appliedAt >= from && a.appliedAt < to);

  const weekly = buckets.map((b) => {
    const xs = apps.filter((a) => a.appliedAt >= b.from && a.appliedAt < b.to);
    const scores = xs.map((a) => matchOf(a)?.total).filter((x) => x != null);
    return { week: label(b.from), applications: xs.length, avgMatch: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null, strong: xs.filter((a) => matchOf(a)?.tier === 'Strong').length };
  });

  const funnel = [
    { stage: 'Applied', count: cohort.length },
    { stage: 'AI screened', count: cohort.filter((a) => matchOf(a)).length },
    { stage: 'Reviewed', count: cohort.filter((a) => a.stage !== 'Applied' || (a.history || []).some((h) => h.stage !== 'Applied')).length },
    { stage: 'Shortlisted', count: cohort.filter((a) => reached(a) >= RANK.Shortlisted).length },
    { stage: 'Interviewed', count: cohort.filter((a) => reached(a) >= RANK.Interview).length },
    { stage: 'Offer', count: cohort.filter((a) => reached(a) >= RANK.Offer).length },
    { stage: 'Hired', count: cohort.filter((a) => a.stage === 'Hired').length },
  ];

  const bySource = {};
  for (const a of cohort) { const s = a.source || 'Platform'; bySource[s] ||= { name: s, value: 0, shortlisted: 0, ai: AI_SOURCES.includes(s) }; bySource[s].value += 1; if (reached(a) >= RANK.Shortlisted) bySource[s].shortlisted += 1; }
  const sources = Object.values(bySource).sort((x, y) => y.value - x.value);

  // Time to shortlist per month (last 6 months, by month the application was submitted).
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)); return { from: d, to: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)) }; });
  const timeToShortlist = months.map((m) => {
    const xs = apps.filter((a) => a.appliedAt >= m.from && a.appliedAt < m.to).map((a) => daysTo(a, RANK.Shortlisted)).filter((x) => x != null);
    return { month: m.from.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), days: round1(median(xs)), n: xs.length };
  });

  // Screening: human decisions against the AI tier shown at that moment (FeedbackEvent), in the period.
  const events = await FeedbackEvent.find({ companyId: user.companyId, createdAt: { $gte: from, $lt: to }, ...(jobId ? { jobId: { $in: jobs.map((j) => j._id) } } : {}) }).select('to tier reason').lean();
  const shortlists = events.filter((e) => e.to === 'Shortlisted');
  const tierCount = (t) => shortlists.filter((e) => e.tier === t).length;
  const overrides = events.filter((e) => (e.to === 'Shortlisted' && e.tier === 'Weak') || (e.to === 'Rejected' && e.tier === 'Strong')).length;
  const rejections = events.filter((e) => e.to === 'Rejected');
  const weak = cohort.filter((a) => matchOf(a)?.tier === 'Weak');
  const weakClosed3d = weak.filter((a) => a.stage === 'Rejected' && (firstDecisionDays(a) ?? 99) <= 3).length;
  const screening = {
    shortlistedByTier: ['Strong', 'Possible', 'Weak'].map((t) => ({ tier: t, count: tierCount(t), share: pct(tierCount(t), shortlists.length) })),
    decisions: events.length, shortlists: shortlists.length, overrides,
    agreement: pct(tierCount('Strong') + tierCount('Possible'), shortlists.length),
    medianDaysToFirstDecision: round1(median(cohort.map(firstDecisionDays).filter((x) => x != null))),
    rejectionsWithReason: pct(rejections.filter((e) => e.reason).length, rejections.length),
    weakClosedWithin3Days: pct(weakClosed3d, weak.length), weakApplicants: weak.length,
  };

  // Quality: score distribution of current applicants per job.
  const distribution = jobs.filter((j) => j.status !== 'Draft').map((j) => {
    const scores = apps.filter((a) => String(a.jobId) === String(j._id)).map((a) => matchOf(a)?.total).filter((x) => x != null);
    const bins = ['<50', '50–59', '60–69', '70–79', '80–89', '90+'].map((b, i) => ({ b, n: scores.filter((s) => (i === 0 ? s < 50 : i === 5 ? s >= 90 : s >= 40 + i * 10 && s < 50 + i * 10)).length }));
    return { jobId: publicId(j), title: j.title, applicants: scores.length, bins };
  });

  const insights = await recruiterInsights({ current, previous, weeks, jobs, allJobs, apps, matchOf, now });
  return {
    period: { from, to, weeks, label: `last ${weeks} weeks` }, jobId: jobId || null,
    jobs: allJobs.filter((j) => j.status !== 'Draft').map((j) => ({ id: publicId(j), title: j.title, status: j.status })),
    kpis: { current, previous }, weekly, funnel, sources, timeToShortlist, screening, distribution, insights,
  };
}

async function recruiterInsights({ current, previous, weeks, jobs, apps, matchOf, now }) {
  const periodLabel = `${weeks} weeks`;
  const signals = [
    { id: 'apps', label: 'Applications', value: current.applications, previous: previous.applications, better: 'up', periodLabel },
    ...(current.timeToShortlistDays != null && previous.timeToShortlistDays != null ? [{ id: 'tts', label: 'Time to shortlist', value: current.timeToShortlistDays, previous: previous.timeToShortlistDays, unit: 'days', better: 'down', periodLabel }] : []),
    ...(current.shortlistRate != null && previous.shortlistRate != null ? [{ id: 'sr', label: 'Shortlist rate', value: current.shortlistRate, previous: previous.shortlistRate, unit: '%', better: 'neutral', periodLabel }] : []),
  ];
  const findings = [];
  // Thin pipelines: open jobs posted 14+ days ago with fewer than 5 applicants.
  for (const j of jobs.filter((x) => x.status === 'Open' && x.postedAt && now - new Date(x.postedAt) > 14 * DAY)) {
    const n = apps.filter((a) => String(a.jobId) === String(j._id)).length;
    if (n < 5) findings.push({ title: `${j.title} has a thin pipeline`, body: `${n} applicant${n === 1 ? '' : 's'} in ${Math.floor((now - new Date(j.postedAt)) / DAY)} days. Try Talent search or widen the requirements.`, tone: 'warn' });
  }
  // Most common missing must-have per job, from the cached match results.
  for (const j of jobs.filter((x) => x.status === 'Open')) {
    const ms = apps.filter((a) => String(a.jobId) === String(j._id)).map(matchOf).filter(Boolean);
    if (ms.length < 4) continue;
    const missing = {};
    for (const m of ms) for (const s of m.result?.missingMust || []) missing[s] = (missing[s] || 0) + 1;
    const [skill, n] = Object.entries(missing).sort((a, b) => b[1] - a[1])[0] || [];
    if (skill && n >= Math.ceil(ms.length / 2)) findings.push({ title: `${skill} is the most common gap for ${j.title}`, body: `${n} of ${ms.length} applicants lack ${skill}. If it can be learned on the job, moving it to nice-to-have widens the shortlist.`, tone: 'info' });
  }
  return narrate({ audience: 'recruiter', period: `last ${periodLabel}`, signals, findings: findings.slice(0, 3) });
}

async function narrate(body) {
  try {
    return await aiClient.call('/v1/insights/narrate', { method: 'POST', body: { ...body, limit: 4 }, timeoutMs: 8000 });
  } catch (err) {
    logger.warn({ err: err.message }, 'Insights unavailable');
    return { insights: [], source: 'unavailable', dropped: 0 };
  }
}

// ---------- fairness (A5) ----------

export async function fairnessReport(companyId, { dimension = 'gender', weeks = 12, jobId, now = new Date() } = {}) {
  if (!DEMOGRAPHIC_DIMENSIONS[dimension]) dimension = 'gender';
  const { apps } = await companyData(companyId, jobId);
  const from = new Date(now.getTime() - weeks * 7 * DAY);
  const cohort = apps.filter((a) => a.appliedAt >= from);
  // Only students who gave consent have a row; everyone else counts as "Not disclosed".
  const consented = await User.find({ _id: { $in: cohort.map((a) => a.candidateId) }, 'consent.demographics': true }).select('_id').lean();
  const demo = await Demographic.find({ userId: { $in: consented.map((u) => u._id) } }).select(`userId ${dimension}`).lean();
  const groupOf = new Map(demo.map((d) => [String(d.userId), d[dimension] && d[dimension] !== 'Prefer not to say' ? d[dimension] : 'Not disclosed']));
  const groups = {};
  for (const a of cohort) {
    const g = groupOf.get(String(a.candidateId)) || 'Not disclosed';
    groups[g] ||= { group: g, applied: 0, selected: 0 };
    groups[g].applied += 1;
    if (reached(a) >= RANK.Shortlisted) groups[g].selected += 1;
  }
  const base = { dimension, dimensionLabel: DEMOGRAPHIC_DIMENSIONS[dimension], dimensions: DEMOGRAPHIC_DIMENSIONS, weeks, applicants: cohort.length, declared: cohort.filter((a) => groupOf.has(String(a.candidateId)) && groupOf.get(String(a.candidateId)) !== 'Not disclosed').length };
  try {
    const r = await aiClient.call('/v1/fairness/adverse-impact', { method: 'POST', body: { dimension, groups: Object.values(groups) }, timeoutMs: 5000 });
    return { ...base, ...r, available: true };
  } catch {
    return { ...base, available: false, message: 'The fairness report needs the AI service, which is unavailable right now.', groups: Object.values(groups).map((g) => ({ ...g, rate: pct(g.selected, g.applied) })) };
  }
}

// ---------- reports (CSV) ----------

export const RECRUITER_REPORTS = {
  funnel: { name: 'Hiring funnel by job', desc: 'Stage counts and conversion for every job' },
  'time-to-hire': { name: 'Time to shortlist and time to hire', desc: 'Median days per job' },
  sources: { name: 'Source effectiveness', desc: 'Applications, shortlists and hires by source' },
  'ai-screening': { name: 'AI screening report', desc: 'Tier distribution and shortlists by AI tier per job', ai: true },
  fairness: { name: 'Fairness (adverse impact) report', desc: 'Selection rates by self-declared group with the 4/5 rule check', ai: true },
  'rejection-reasons': { name: 'Rejection reasons', desc: 'Reason codes by job' },
  interviewers: { name: 'Interviewer activity', desc: 'Interviews and scorecards submitted per interviewer' },
};

export async function recruiterReport(user, type, { weeks = 12, now = new Date() } = {}) {
  const from = new Date(now.getTime() - weeks * 7 * DAY);
  const { jobs, apps, matchOf } = await companyData(user.companyId);
  const inPeriod = apps.filter((a) => a.appliedAt >= from);
  const forJob = (j) => inPeriod.filter((a) => String(a.jobId) === String(j._id));
  switch (type) {
    case 'funnel': return [['Job', 'Status', 'Applied', 'AI screened', 'Shortlisted', 'Interviewed', 'Offer', 'Hired', 'Applied → shortlisted %'],
      ...jobs.map((j) => { const xs = forJob(j); const sl = xs.filter((a) => reached(a) >= 2).length; return [j.title, j.status, xs.length, xs.filter((a) => matchOf(a)).length, sl, xs.filter((a) => reached(a) >= 3).length, xs.filter((a) => reached(a) >= 4).length, xs.filter((a) => a.stage === 'Hired').length, pct(sl, xs.length) ?? '']; })];
    case 'time-to-hire': return [['Job', 'Applications', 'Median days to shortlist', 'Median days to hire', 'Hires'],
      ...jobs.map((j) => { const xs = forJob(j); return [j.title, xs.length, round1(median(xs.map((a) => daysTo(a, 2)).filter((x) => x != null))) ?? '', round1(median(xs.map((a) => daysTo(a, 5)).filter((x) => x != null))) ?? '', xs.filter((a) => a.stage === 'Hired').length]; })];
    case 'sources': {
      const s = {};
      for (const a of inPeriod) { const k = a.source || 'Platform'; s[k] ||= [k, 0, 0, 0]; s[k][1] += 1; if (reached(a) >= 2) s[k][2] += 1; if (a.stage === 'Hired') s[k][3] += 1; }
      return [['Source', 'Applications', 'Shortlisted', 'Hired', 'Shortlist rate %'], ...Object.values(s).sort((x, y) => y[1] - x[1]).map((r) => [...r, pct(r[2], r[1]) ?? ''])];
    }
    case 'ai-screening': {
      const ev = await FeedbackEvent.find({ companyId: user.companyId, createdAt: { $gte: from }, to: 'Shortlisted' }).select('jobId tier').lean();
      return [['Job', 'Strong', 'Possible', 'Weak', 'Not scored', 'Shortlisted from Strong', 'Shortlisted from Possible', 'Shortlisted from Weak'],
        ...jobs.map((j) => { const xs = forJob(j); const t = (x) => xs.filter((a) => matchOf(a)?.tier === x).length; const e = (x) => ev.filter((v) => String(v.jobId) === String(j._id) && v.tier === x).length; return [j.title, t('Strong'), t('Possible'), t('Weak'), xs.filter((a) => !matchOf(a)).length, e('Strong'), e('Possible'), e('Weak')]; })];
    }
    case 'fairness': {
      const rows = [['Dimension', 'Group', 'Applied', 'Selected', 'Selection rate %', 'Impact ratio', '4/5 rule', 'p-value']];
      for (const dim of Object.keys(DEMOGRAPHIC_DIMENSIONS)) {
        const r = await fairnessReport(user.companyId, { dimension: dim, weeks, now });
        for (const g of r.groups) rows.push([DEMOGRAPHIC_DIMENSIONS[dim], g.group, g.applied, g.selected, g.suppressed ? 'not reported (fewer than 5)' : g.rate ?? '', g.impactRatio ?? '', g.passes == null ? '' : g.passes ? 'Pass' : 'Review', g.pValue ?? '']);
      }
      return rows;
    }
    case 'rejection-reasons': {
      const r = {};
      for (const a of inPeriod.filter((x) => x.stage === 'Rejected')) { const j = jobs.find((x) => String(x._id) === String(a.jobId)); const k = `${j?.title}|${a.rejectionReason || 'No reason given'}`; r[k] = (r[k] || 0) + 1; }
      return [['Job', 'Reason', 'Rejections'], ...Object.entries(r).sort((x, y) => y[1] - x[1]).map(([k, n]) => [...k.split('|'), n])];
    }
    case 'interviewers': {
      const ivs = await Interview.find({ companyId: user.companyId, startsAt: { $gte: from, $lte: now }, status: { $ne: 'Cancelled' } }).select('interviewerIds scorecards startsAt duration').lean();
      const people = await User.find({ _id: { $in: [...new Set(ivs.flatMap((i) => i.interviewerIds.map(String)))] } }).select('name').lean();
      return [['Interviewer', 'Interviews', 'Scorecards submitted', 'Submitted within 24 h'], ...people.map((p) => {
        const mine = ivs.filter((i) => i.interviewerIds.some((x) => String(x) === String(p._id)));
        const cards = mine.map((i) => ({ i, c: (i.scorecards || []).find((s) => String(s.byId) === String(p._id)) })).filter((x) => x.c);
        const onTime = cards.filter(({ i, c }) => c.at && new Date(c.at) - new Date(i.startsAt) <= (i.duration || 60) * 60_000 + DAY).length;
        return [p.name, mine.length, cards.length, onTime];
      })];
    }
    default: return null;
  }
}

export const toCsv = (rows) => `\uFEFF${rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n')}\r\n`;

// ---------- platform (admin) ----------

const monthStart = (now, back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));

export async function platformMetrics({ now = new Date(), months = 6 } = {}) {
  const thisMonth = monthStart(now, 0); const lastMonth = monthStart(now, 1);
  const active = { status: { $nin: ['deleted'] } };
  const [students, recruiters, companies, openJobs, appsThisMonth, appsLastMonth, companyDocs] = await Promise.all([
    User.countDocuments({ role: 'student', ...active }), User.countDocuments({ role: 'recruiter', ...active }),
    Company.countDocuments({}), Job.countDocuments(publicJobFilter()),
    Application.countDocuments({ appliedAt: { $gte: thisMonth } }), Application.countDocuments({ appliedAt: { $gte: lastMonth, $lt: thisMonth } }),
    Company.find({}).select('name plan subscription status').lean(),
  ]);
  const paying = companyDocs.filter((c) => c.status === 'active' && ['active', 'past_due'].includes(c.subscription?.status || 'active') && effectivePlan(c).price > 0);
  const mrr = paying.reduce((s, c) => s + effectivePlan(c).price, 0);
  const byPlan = settings().plans.map((p) => ({ plan: p.id, companies: companyDocs.filter((c) => (c.plan || 'Free') === p.id).length, mrr: paying.filter((c) => effectivePlan(c).id === p.id).reduce((s, c) => s + effectivePlan(c).price, 0) }));

  const series = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const from = monthStart(now, i); const to = monthStart(now, i - 1);
    const [newStudents, newRecruiters, jobsPosted, applications, aiCalls, totalStudents] = await Promise.all([
      User.countDocuments({ role: 'student', createdAt: { $gte: from, $lt: to } }), User.countDocuments({ role: 'recruiter', createdAt: { $gte: from, $lt: to } }),
      Job.countDocuments({ postedAt: { $gte: from, $lt: to } }), Application.countDocuments({ appliedAt: { $gte: from, $lt: to } }),
      AiCall.countDocuments({ at: { $gte: from, $lt: to } }), User.countDocuments({ role: 'student', createdAt: { $lt: to }, ...active }),
    ]);
    series.push({ month: from.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }), newStudents, newRecruiters, students: totalStudents, jobs: jobsPosted, applications, aiCalls,
      appsPerJob: jobsPosted ? round1(applications / jobsPosted) : null, aiCallsPerApp: applications ? round1(aiCalls / applications) : null });
  }
  const spend = await AiCall.aggregate([{ $match: { at: { $gte: thisMonth } } }, { $group: { _id: null, cost: { $sum: '$costUsd' }, calls: { $sum: 1 } } }]);
  return {
    generatedAt: now, kpis: { students, recruiters, companies, openJobs, applicationsThisMonth: appsThisMonth, applicationsLastMonth: appsLastMonth, mrr, payingCompanies: paying.length, pastDue: companyDocs.filter((c) => c.subscription?.status === 'past_due').length },
    series, revenue: { mrr, byPlan, currency: 'PKR' },
    ai: { callsThisMonth: spend[0]?.calls || 0, costUsdThisMonth: Math.round((spend[0]?.cost || 0) * 100) / 100, budgetUsd: settings().ai.monthlyBudgetUsd, usdToPkr: settings().ai.usdToPkr },
  };
}

let briefingCache = null;
export async function adminBriefing({ refresh = false, now = new Date() } = {}) {
  if (!refresh && briefingCache && now - briefingCache.at < 60 * 60_000) return briefingCache.value;
  const week = 7 * DAY;
  const w1 = new Date(now - week); const w2 = new Date(now - 2 * week);
  const [s1, s0, a1, a0, j1, j0, flags, urgent, ai1, aiFail] = await Promise.all([
    User.countDocuments({ role: 'student', createdAt: { $gte: w1 } }), User.countDocuments({ role: 'student', createdAt: { $gte: w2, $lt: w1 } }),
    Application.countDocuments({ appliedAt: { $gte: w1 } }), Application.countDocuments({ appliedAt: { $gte: w2, $lt: w1 } }),
    Job.countDocuments({ postedAt: { $gte: w1 } }), Job.countDocuments({ postedAt: { $gte: w2, $lt: w1 } }),
    RiskFlag.countDocuments({ status: 'Open' }), Ticket.countDocuments({ status: { $ne: 'Resolved' }, priority: 'Urgent' }),
    AiCall.countDocuments({ at: { $gte: new Date(now - DAY) } }), AiCall.countDocuments({ at: { $gte: new Date(now - DAY) }, ok: false }),
  ]);
  const held = await Job.countDocuments({ 'moderation.status': { $in: ['pending', 'review'] }, 'moderation.decision': null });
  const metrics = await platformMetrics({ now, months: 1 });
  const signals = [
    { id: 'students', label: 'New students', value: s1, previous: s0, better: 'up', periodLabel: 'week' },
    { id: 'apps', label: 'Applications', value: a1, previous: a0, better: 'up', periodLabel: 'week' },
    { id: 'jobs', label: 'Jobs posted', value: j1, previous: j0, better: 'up', periodLabel: 'week' },
  ];
  const findings = [];
  if (held) findings.push({ title: `${held} job post${held === 1 ? '' : 's'} waiting for moderation`, body: 'Held posts stay hidden from students until an admin decides.', tone: 'warn' });
  if (flags) findings.push({ title: `${flags} open risk alert${flags === 1 ? '' : 's'}`, body: 'Review them in the Risk center; nothing is restricted automatically.', tone: flags > 5 ? 'warn' : 'info' });
  if (urgent) findings.push({ title: `${urgent} urgent support ticket${urgent === 1 ? '' : 's'} unresolved`, body: 'Urgent tickets are usually fraud reports; answer them first.', tone: 'warn' });
  if (ai1 >= 20 && aiFail >= 3 && aiFail / ai1 > 0.05) findings.push({ title: `AI failure rate is ${Math.round((aiFail / ai1) * 100)}% today`, body: `${aiFail} of ${ai1} AI calls failed in the last 24 hours. Check AI operations.`, tone: 'warn' });
  const { costUsdThisMonth, budgetUsd } = metrics.ai;
  if (budgetUsd && costUsdThisMonth > 0.8 * budgetUsd) findings.push({ title: 'LLM spend is near the monthly budget', body: `US$ ${costUsdThisMonth} of US$ ${budgetUsd} used this month.`, tone: 'warn' });
  const r = await narrate({ audience: 'admin', period: 'this week vs last week', signals, findings });
  const value = { ...r, generatedAt: now };
  if (r.source !== 'unavailable') briefingCache = { at: now, value };
  return value;
}
export const clearBriefingCache = () => { briefingCache = null; };
