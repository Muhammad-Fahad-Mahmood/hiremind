// Shared logic for Phase 8: who a recruiter may search, rediscovery, interview and thread DTOs.
import { Application, Interview, Invitation, Job, StudentProfile, User, Company } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { publicId, byPublicId } from '../../lib/ids.js';
import { notify } from '../../lib/notify.js';
import { logger } from '../../lib/logger.js';
import { getQueue } from '../../lib/queue.js';
import { isBlind, blindLabel } from '../../lib/blind.js';
import { utcToZoned } from '../../lib/time.js';
import { toCandidate } from '../profiles/profiles.routes.js';
import { withCompanies } from '../jobs/jobs.service.js';
import { companyReviewers } from '../applications/applications.service.js';

// The people a company's recruiters may search: everyone who applied to one of its jobs, plus students who opted into
// the HireMind talent pool. Nobody else (B4 privacy).
export async function searchPool(companyId) {
  const jobs = await Job.find({ companyId }).select('_id');
  const apps = await Application.find({ jobId: { $in: jobs.map((j) => j._id) }, stage: { $ne: 'Withdrawn' } }).select('candidateId jobId stage seedKey createdAt').sort({ createdAt: -1 });
  const applicantIds = [...new Set(apps.map((a) => String(a.candidateId)))];
  const users = await User.find({ role: 'student', status: 'active', $or: [{ _id: { $in: applicantIds } }, { 'consent.talentPool': true }] }).limit(5000);
  const profiles = await StudentProfile.find({ userId: { $in: users.map((u) => u._id) } });
  const P = new Map(profiles.map((p) => [String(p.userId), p]));
  const latestApp = new Map();
  for (const a of apps) if (!latestApp.has(String(a.candidateId))) latestApp.set(String(a.candidateId), a);
  return users.filter((u) => P.has(String(u._id))).map((u) => ({ user: u, profile: P.get(String(u._id)), candidate: toCandidate(P.get(String(u._id)), u), application: latestApp.get(String(u._id)) || null }));
}

// ---------- rediscovery: when a job is published, the talent pool already holds people who fit ----------

export async function rediscoverFor(job) {
  const pool = (await searchPool(job.companyId)).filter((p) => p.user.consent?.talentPool);
  const applied = new Set((await Application.find({ jobId: job._id }).select('candidateId')).map((a) => String(a.candidateId)));
  const cands = pool.filter((p) => !applied.has(String(p.user._id)));
  if (!cands.length) return { results: [] };
  const [dto] = await withCompanies([job]);
  const r = await aiClient.call('/v1/search/rediscover', { method: 'POST', timeoutMs: 30000, body: { job: dto, candidates: cands.map((p) => p.candidate) } });
  const C = new Map(cands.map((p) => [p.candidate.id, p]));
  return { results: r.results.map((x) => ({ ...x, entry: C.get(x.candidateId) })).filter((x) => x.entry) };
}

export const REDISCOVER = 'rediscover';
export async function enqueueRediscovery(job) {
  try { await (await getQueue(REDISCOVER)).add({ jobId: String(job._id) }, { attempts: 2 }); } catch (err) { logger.warn({ err: err.message }, 'Could not queue rediscovery'); }
}
export async function startRediscoveryWorker() {
  const q = await getQueue(REDISCOVER);
  q.process(async (task) => {
    const job = await Job.findById(task.data.jobId);
    if (!job || job.status !== 'Open') return;
    const { results } = await rediscoverFor(job);
    if (!results.length) return;
    const strong = results.filter((r) => r.tier === 'Strong').length;
    await notify(await companyReviewers(job.companyId), {
      type: 'ai', title: `${results.length} talent-pool student${results.length > 1 ? 's' : ''} already fit ${job.title}`,
      body: `${strong} strong, ${results.length - strong} possible. Invite them to apply.`, to: `/recruiter/candidates?job=${publicId(job)}`,
    });
  }, { concurrency: 1 });
  return q;
}

// When a student applies to a job they were invited to, the invitation is marked applied.
export async function markInvitationApplied(jobId, candidateId) {
  await Invitation.updateOne({ jobId, candidateId, status: 'sent' }, { status: 'applied' });
}

// ---------- interviews ----------

export async function toInterviewDtos(ivs, viewer) {
  const [users, apps, jobs] = await Promise.all([
    User.find({ _id: { $in: [...new Set(ivs.flatMap((i) => [i.candidateId, ...i.interviewerIds]).map(String))] } }).select('name email seedKey'),
    Application.find({ _id: { $in: ivs.map((i) => i.applicationId) } }).select('seedKey stage'),
    Job.find({ _id: { $in: ivs.map((i) => i.jobId) } }),
  ]);
  const U = new Map(users.map((u) => [String(u._id), u]));
  const A = new Map(apps.map((a) => [String(a._id), a]));
  const J = new Map((await withCompanies(jobs)).map((j) => [j.id, j]));
  const JI = new Map(jobs.map((j) => [String(j._id), publicId(j)]));
  const blind = viewer?.role === 'recruiter' && await isBlind(viewer);
  const mine = viewer?.role === 'student';
  return ivs.map((i) => {
    const local = utcToZoned(i.startsAt);
    const app = A.get(String(i.applicationId));
    const job = J.get(JI.get(String(i.jobId)));
    return {
      id: publicId(i), applicationId: app ? publicId(app) : null, stage: app?.stage, jobId: job?.id, jobTitle: job?.title, company: job?.company ? { id: job.company.id, name: job.company.name, logo: job.company.logo } : null,
      candidateName: blind ? blindLabel(publicId(app || i)) : U.get(String(i.candidateId))?.name,
      date: local.date, time: local.time, startsAt: i.startsAt, duration: i.duration, type: i.type, mode: i.mode, link: i.link || null, location: i.location || null,
      interviewers: i.interviewerIds.map((id) => U.get(String(id))?.name).filter(Boolean), interviewerIds: mine ? undefined : i.interviewerIds.map(String),
      status: i.status, rescheduleRequest: i.rescheduleRequest?.at ? i.rescheduleRequest : null,
      scorecards: mine ? undefined : (i.scorecards || []).map((s) => ({ byId: String(s.byId), by: s.by, ratings: Object.fromEntries((s.ratings || []).map((r) => [r.criterion, r.score])), recommendation: s.recommendation, notes: s.notes, at: s.at })),
      scorecardCount: (i.scorecards || []).length,
    };
  });
}

export const findInterview = (id) => Interview.findOne(byPublicId(id));

export const companyName = async (companyId) => (await Company.findById(companyId).select('name'))?.name;
