// Phase 8: talent search (C8) + invitations (A9), interviews (A1) with .ics invites and scorecards, messages with
// templates and AI drafts, and the recruiter overview.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize, requireFeature } from '../../middleware/auth.js';
import { badRequest, forbidden, notFound, AppError } from '../../lib/errors.js';
import { aiClient } from '../../lib/aiClient.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { emitToUser } from '../../lib/realtime.js';
import { publicId, byPublicId, isoDate } from '../../lib/ids.js';
import { isBlind, redactCandidate, blindLabel } from '../../lib/blind.js';
import { interviewIcs } from '../../lib/ics.js';
import { zonedToUtc, utcToZoned } from '../../lib/time.js';
import { config } from '../../config.js';
import { can } from '../../lib/permissions.js';
import { Application, Interview, Invitation, Thread, Message, EmailTemplate, DEFAULT_TEMPLATES, Job, User, StudentProfile } from '../../models/index.js';
import { TRANSITIONS } from '../../models/Application.js';
import { findApplication, companyReviewers } from '../applications/applications.service.js';
import { findJob, sameCompany, withCompanies } from '../jobs/jobs.service.js';
import { toCandidate } from '../profiles/profiles.routes.js';
import { matchesForApplications } from '../matching/matching.service.js';
import { searchPool, rediscoverFor, toInterviewDtos, findInterview, companyName } from './hiring.service.js';

const aiDown = (err) => new AppError(503, 'AI_UNAVAILABLE', 'The AI service isn’t available right now. Try again in a minute.', { cause: err.code });

// =====================================================================================================================
// Talent search + invitations + rediscovery
// =====================================================================================================================
export const searchRoutes = Router();
searchRoutes.use(authenticate, authorize('talent.search'));

const filtersSchema = z.object({
  skills: z.array(z.string().max(60)).max(12).default([]), roles: z.array(z.string().max(20)).max(4).default([]), city: z.string().max(40).nullable().optional(),
  minYears: z.number().min(0).max(40).default(0), relocate: z.boolean().default(false), remote: z.boolean().default(false), educationLevel: z.enum(['Bachelor', 'Master', 'PhD']).nullable().optional(),
}).strict(); // only these filters exist: nothing about gender, age, religion…

// q alone: the AI interprets it (blocked if it asks for a protected characteristic). filters: the recruiter edited the chips.
searchRoutes.post('/candidates', requireFeature('nlSearch'), validate({ body: z.object({ q: z.string().trim().max(300).default(''), filters: filtersSchema.optional() }).strict() }), asyncHandler(async (req, res) => {
  const { q } = req.body;
  let filters = req.body.filters;
  let interpretation = null;
  try {
    // The guard always runs on the query, even when the recruiter sends edited filters.
    if (q) interpretation = await aiClient.call('/v1/search/interpret', { method: 'POST', body: { q } });
  } catch (err) { throw aiDown(err); }
  if (interpretation?.blocked) {
    await audit(req, 'search.blocked', { targetType: 'company', targetId: req.user.companyId, meta: { category: interpretation.category } });
    return res.json({ blocked: true, term: interpretation.term, category: interpretation.category, message: interpretation.message, results: [], total: 0 });
  }
  filters ||= interpretation?.filters || filtersSchema.parse({});
  const pool = await searchPool(req.user.companyId);
  let ranked;
  try {
    ranked = await aiClient.call('/v1/search/rank', { method: 'POST', timeoutMs: 30000, body: { q, filters, candidates: pool.map((p) => p.candidate), limit: 100 } });
  } catch (err) { throw aiDown(err); }
  const P = new Map(pool.map((p) => [p.candidate.id, p]));
  const invited = new Set((await Invitation.find({ companyId: req.user.companyId }).select('candidateId')).map((i) => String(i.candidateId)));
  const blind = await isBlind(req.user);
  const results = ranked.results.map((r) => {
    const p = P.get(r.candidateId);
    const cand = blind ? redactCandidate(p.candidate) : p.candidate;
    return { ...r, candidate: { id: cand.id, name: cand.name, headline: cand.headline, location: cand.location, relocate: cand.relocate, skills: cand.skills, focus: cand.focus, blind: !!cand.blind },
      applicationId: p.application ? publicId(p.application) : null, talentPool: !!p.user.consent?.talentPool, invited: invited.has(String(p.user._id)) };
  });
  res.json({ blocked: false, filters, method: interpretation?.method || 'edited', results, total: ranked.total, poolSize: pool.length });
}));

// Invite a talent-pool student (or a past applicant) to apply to one of the company's open jobs.
searchRoutes.post('/invitations', validate({ body: z.object({ candidateId: z.string().max(40), jobId: z.string().max(40), message: z.string().trim().min(1).max(2000), source: z.enum(['search', 'rediscovery']).default('search') }).strict() }), asyncHandler(async (req, res) => {
  const job = await findJob(req.body.jobId);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  if (job.status !== 'Open') throw badRequest('You can only invite people to open jobs.');
  const pool = await searchPool(req.user.companyId);
  const p = pool.find((x) => x.candidate.id === req.body.candidateId);
  if (!p) throw notFound('Candidate not found');
  if (!p.user.consent?.talentPool && !p.application) throw forbidden('This student hasn’t opted into the talent pool.');
  if (await Application.exists({ jobId: job._id, candidateId: p.user._id, stage: { $ne: 'Withdrawn' } })) throw badRequest('They have already applied to this job.');
  const exists = await Invitation.findOne({ jobId: job._id, candidateId: p.user._id });
  if (exists) throw badRequest('You have already invited them to this job.');
  const inv = await Invitation.create({ companyId: req.user.companyId, jobId: job._id, candidateId: p.user._id, invitedBy: req.user._id, invitedByName: req.user.name, message: req.body.message, source: req.body.source });
  const co = await companyName(job.companyId);
  await notify(p.user._id, { type: 'invitation', title: `${co} invited you to apply`, body: `${job.title}: ${req.body.message.slice(0, 160)}`, to: `/student/jobs/${publicId(job)}`, pref: 'recommendations', emailSubject: `${co} invited you to apply for ${job.title}` });
  await audit(req, 'candidate.invite', { targetType: 'job', targetId: job._id, target: job.title, meta: { candidate: String(p.user._id) } });
  res.status(201).json({ invitation: { id: String(inv._id), jobId: publicId(job), candidateId: req.body.candidateId, status: inv.status, createdAt: inv.createdAt } });
}));

searchRoutes.get('/invitations', asyncHandler(async (req, res) => {
  const list = await Invitation.find({ companyId: req.user.companyId }).sort({ createdAt: -1 }).limit(200);
  const [jobs, users] = await Promise.all([Job.find({ _id: { $in: list.map((i) => i.jobId) } }).select('title seedKey'), User.find({ _id: { $in: list.map((i) => i.candidateId) } }).select('name')]);
  const J = new Map(jobs.map((j) => [String(j._id), j])); const U = new Map(users.map((u) => [String(u._id), u]));
  const blind = await isBlind(req.user);
  res.json({ invitations: list.map((i) => ({ id: String(i._id), jobId: publicId(J.get(String(i.jobId))), jobTitle: J.get(String(i.jobId))?.title, candidateName: blind ? blindLabel(String(i.candidateId)) : U.get(String(i.candidateId))?.name,
    status: i.status, source: i.source, by: i.invitedByName, at: i.createdAt })) });
}));

// Talent-pool students who already fit a job (also sent as a notification when the job is published).
searchRoutes.get('/rediscovery/:jobId', asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  let r;
  try { r = await rediscoverFor(job); } catch (err) { throw aiDown(err); }
  const invited = new Set((await Invitation.find({ jobId: job._id }).select('candidateId')).map((i) => String(i.candidateId)));
  const blind = await isBlind(req.user);
  res.json({ jobId: publicId(job), results: r.results.map((x) => {
    const c = blind ? redactCandidate(x.entry.candidate) : x.entry.candidate;
    return { candidateId: x.candidateId, total: x.total, tier: x.tier, missingMust: x.missingMust, name: c.name, headline: c.headline, location: c.location, invited: invited.has(String(x.entry.user._id)) };
  }) });
}));

// Students: invitations they received.
export const studentInvitations = Router();
studentInvitations.get('/invitations', authenticate, authorize('job.apply'), asyncHandler(async (req, res) => {
  const list = await Invitation.find({ candidateId: req.user._id }).sort({ createdAt: -1 });
  const dtos = await withCompanies(await Job.find({ _id: { $in: list.map((i) => i.jobId) } }));
  const J = new Map(dtos.map((j) => [j._id ? String(j._id) : j.id, j]));
  const jobs = await Job.find({ _id: { $in: list.map((i) => i.jobId) } }).select('seedKey');
  const JP = new Map(jobs.map((j) => [String(j._id), publicId(j)]));
  res.json({ invitations: list.map((i) => ({ id: String(i._id), job: J.get(JP.get(String(i.jobId))) || null, message: i.message, from: i.invitedByName, status: i.status, at: i.createdAt })) });
}));

// =====================================================================================================================
// Interviews
// =====================================================================================================================
export const interviewRoutes = Router();
interviewRoutes.use(authenticate);

const MODES = ['Google Meet', 'Zoom', 'Microsoft Teams', 'On-site', 'Phone'];
const ivBody = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/), duration: z.number().int().min(15).max(240).default(60),
  type: z.string().trim().min(2).max(40).default('Technical'), mode: z.enum(MODES).default('Google Meet'), link: z.string().trim().max(300).optional(), location: z.string().trim().max(200).optional(),
  interviewerIds: z.array(z.string().max(40)).max(6).default([]),
});

async function icsFor(iv, { cancelled = false } = {}) {
  const [cand, job, interviewers, organizer] = await Promise.all([User.findById(iv.candidateId).select('name email'), Job.findById(iv.jobId).select('title companyId'),
    User.find({ _id: { $in: iv.interviewerIds } }).select('name email'), User.findById(iv.createdBy).select('name email')]);
  const co = await companyName(job.companyId);
  return interviewIcs({
    uid: String(iv._id), startsAt: iv.startsAt, duration: iv.duration, sequence: iv.__v || 0, cancelled,
    summary: `${iv.type} interview: ${job.title} (${co})`,
    description: `${iv.type} interview for ${job.title} at ${co}.${iv.link ? `\nJoin: ${iv.link}` : ''}\nManage it on HireMind: ${config.APP_URL}/#/student/interviews`,
    location: iv.mode === 'On-site' ? iv.location : iv.link || iv.mode, organizer: organizer && { name: organizer.name, email: organizer.email },
    attendees: [cand, ...interviewers].filter(Boolean).map((u) => ({ name: u.name, email: u.email })),
  });
}

async function teamIds(companyId, ids) {
  const users = await User.find({ _id: { $in: ids.filter((x) => /^[a-f0-9]{24}$/i.test(x)) }, companyId, role: 'recruiter', status: 'active' }).select('_id');
  if (users.length !== ids.length) throw badRequest('Interviewers must be active members of your team.');
  return users.map((u) => u._id);
}

const describe = (iv) => { const l = utcToZoned(iv.startsAt); return `${l.date} at ${l.time} (${iv.duration} min, ${iv.mode})`; };

// Schedule. If the application isn't at Interview yet, it moves there (allowed moves only) and the student is told.
interviewRoutes.post('/', authorize('applicant.decide'), validate({ body: ivBody.extend({ applicationId: z.string().max(40) }).strict() }), asyncHandler(async (req, res) => {
  const app = await findApplication(req.body.applicationId);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  if (['Rejected', 'Withdrawn', 'Hired'].includes(app.stage)) throw badRequest(`This application is ${app.stage.toLowerCase()}.`);
  const startsAt = zonedToUtc(req.body.date, req.body.time);
  if (startsAt < new Date()) throw badRequest('Pick a time in the future.');
  if (req.body.mode === 'On-site' && !req.body.location) throw badRequest('Add the address for an on-site interview.');
  const interviewerIds = await teamIds(job.companyId, req.body.interviewerIds.length ? req.body.interviewerIds : [String(req.user._id)]);
  const iv = await Interview.create({ applicationId: app._id, jobId: job._id, companyId: job.companyId, candidateId: app.candidateId, startsAt, duration: req.body.duration,
    type: req.body.type, mode: req.body.mode, link: req.body.link, location: req.body.location, interviewerIds, createdBy: req.user._id });
  if (app.stage !== 'Interview') {
    if (!TRANSITIONS[app.stage]?.includes('Interview')) throw badRequest(`Can’t move an application from ${app.stage} to Interview.`);
    app.stage = 'Interview';
    app.history.push({ stage: 'Interview', at: new Date(), by: req.user.name });
    await app.save();
  }
  const ics = await icsFor(iv);
  const co = await companyName(job.companyId);
  await notify(app.candidateId, { type: 'interview', title: `Interview invitation from ${co}`, body: `${iv.type} interview for ${job.title} on ${describe(iv)}.`, to: '/student/interviews',
    pref: 'interviews', emailSubject: `Interview: ${job.title} at ${co}`, attachments: [{ filename: 'interview.ics', content: ics, contentType: 'text/calendar; method=REQUEST' }] });
  const others = interviewerIds.filter((id) => String(id) !== String(req.user._id));
  if (others.length) await notify(others, { type: 'interview', title: 'You’re on an interview panel', body: `${iv.type} interview for ${job.title} on ${describe(iv)}.`, to: '/recruiter/interviews', pref: 'interviews', attachments: [{ filename: 'interview.ics', content: ics, contentType: 'text/calendar; method=REQUEST' }] });
  await audit(req, 'interview.schedule', { targetType: 'application', targetId: app._id, meta: { startsAt } });
  const [dto] = await toInterviewDtos([iv], req.user);
  res.status(201).json({ interview: dto, applicationStage: app.stage });
}));

// Recruiter: the company's interviews; student: their own.
interviewRoutes.get('/', validate({ query: z.object({ from: z.string().optional(), to: z.string().optional(), status: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const q = req.user.role === 'student' ? { candidateId: req.user._id } : req.user.role === 'recruiter' ? { companyId: req.user.companyId } : null;
  if (!q) throw forbidden();
  if (req.user.role === 'recruiter' && !can(req.user, 'applicant.view')) q.interviewerIds = req.user._id; // interviewers see their own panels
  if (req.query.from) q.startsAt = { ...(q.startsAt || {}), $gte: new Date(req.query.from) };
  if (req.query.to) q.startsAt = { ...(q.startsAt || {}), $lt: new Date(req.query.to) };
  if (req.query.status) q.status = { $in: req.query.status.split(',') };
  const ivs = await Interview.find(q).sort({ startsAt: 1 }).limit(500);
  res.json({ interviews: await toInterviewDtos(ivs, req.user) });
}));

async function loadForUser(req) {
  const iv = await findInterview(req.params.id);
  if (!iv) throw notFound('Interview not found');
  const ok = req.user.role === 'student' ? String(iv.candidateId) === String(req.user._id) : req.user.role === 'recruiter' && String(iv.companyId) === String(req.user.companyId);
  if (!ok) throw notFound('Interview not found');
  return iv;
}

interviewRoutes.get('/:id', asyncHandler(async (req, res) => {
  const [dto] = await toInterviewDtos([await loadForUser(req)], req.user);
  res.json({ interview: dto });
}));

// Add to calendar.
interviewRoutes.get('/:id/ics', asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  res.set('Content-Type', 'text/calendar; charset=utf-8').set('Content-Disposition', `attachment; filename="interview-${utcToZoned(iv.startsAt).date}.ics"`).send(await icsFor(iv, { cancelled: iv.status === 'Cancelled' }));
}));

// Recruiter: reschedule, change details or cancel. The student gets an updated calendar invite.
interviewRoutes.patch('/:id', authorize('applicant.decide'), validate({ body: ivBody.partial().extend({ status: z.enum(['Cancelled']).optional() }).strict() }), asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  if (['Completed', 'Cancelled'].includes(iv.status)) throw badRequest(`This interview is ${iv.status.toLowerCase()}.`);
  const b = req.body;
  if (b.status === 'Cancelled') iv.status = 'Cancelled';
  if (b.date || b.time) {
    const l = utcToZoned(iv.startsAt);
    const startsAt = zonedToUtc(b.date || l.date, b.time || l.time);
    if (startsAt < new Date()) throw badRequest('Pick a time in the future.');
    iv.startsAt = startsAt; iv.status = 'Scheduled'; iv.rescheduleRequest = undefined; iv.reminderSentAt = null;
  }
  for (const k of ['duration', 'type', 'mode', 'link', 'location']) if (b[k] !== undefined) iv[k] = b[k];
  if (b.interviewerIds) iv.interviewerIds = await teamIds(iv.companyId, b.interviewerIds);
  iv.increment();
  await iv.save();
  const job = await Job.findById(iv.jobId).select('title');
  const cancelled = iv.status === 'Cancelled';
  const ics = await icsFor(iv, { cancelled });
  await notify(iv.candidateId, { type: 'interview', title: cancelled ? 'Interview cancelled' : 'Interview updated', body: cancelled ? `Your interview for ${job.title} was cancelled.` : `${job.title}: now ${describe(iv)}.`,
    to: '/student/interviews', pref: 'interviews', attachments: [{ filename: 'interview.ics', content: ics, contentType: `text/calendar; method=${cancelled ? 'CANCEL' : 'REQUEST'}` }] });
  const [dto] = await toInterviewDtos([iv], req.user);
  res.json({ interview: dto });
}));

// Student: confirm attendance, or ask for another time.
interviewRoutes.post('/:id/confirm', authorize('job.apply'), asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  if (!['Scheduled', 'Reschedule requested'].includes(iv.status)) throw badRequest(`This interview is ${iv.status.toLowerCase()}.`);
  iv.status = 'Confirmed';
  await iv.save();
  const job = await Job.findById(iv.jobId).select('title');
  await notify([iv.createdBy, ...iv.interviewerIds], { type: 'interview', title: `${req.user.name} confirmed their interview`, body: `${job.title} · ${describe(iv)}`, to: '/recruiter/interviews' });
  const [dto] = await toInterviewDtos([iv], req.user);
  res.json({ interview: dto });
}));

interviewRoutes.post('/:id/reschedule-request', authorize('job.apply'), validate({ body: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/), reason: z.string().trim().min(3).max(500) }).strict() }), asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  if (!['Scheduled', 'Confirmed'].includes(iv.status)) throw badRequest(`This interview is ${iv.status.toLowerCase()}.`);
  iv.status = 'Reschedule requested';
  iv.rescheduleRequest = { ...req.body, at: new Date() };
  await iv.save();
  const job = await Job.findById(iv.jobId).select('title');
  await notify([iv.createdBy, ...iv.interviewerIds], { type: 'interview', title: `${req.user.name} asked for a new interview time`, body: `${job.title}: suggests ${req.body.date} at ${req.body.time}. “${req.body.reason.slice(0, 120)}”`, to: '/recruiter/interviews' });
  const [dto] = await toInterviewDtos([iv], req.user);
  res.json({ interview: dto });
}));

// Scorecards: one per panel member (they can update theirs). Ratings 1–5 per criterion, evidence-based notes.
interviewRoutes.post('/:id/scorecards', authorize('scorecard.submit'), validate({ body: z.object({
  ratings: z.record(z.string().max(60), z.number().int().min(1).max(5)).refine((r) => Object.keys(r).length >= 1 && Object.keys(r).length <= 10, 'Rate between 1 and 10 criteria.'),
  recommendation: z.enum(['Strong yes', 'Yes', 'No', 'Strong no']), notes: z.string().trim().max(4000).default(''),
}).strict() }), asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  if (iv.status === 'Cancelled') throw badRequest('This interview was cancelled.');
  const onPanel = iv.interviewerIds.some((id) => String(id) === String(req.user._id)) || can(req.user, 'applicant.decide');
  if (!onPanel) throw forbidden('Only the interview panel can submit a scorecard.');
  if (iv.startsAt > new Date(Date.now() + 15 * 60000)) throw badRequest('Scorecards can be submitted once the interview has started.');
  iv.scorecards = [...iv.scorecards.filter((s) => String(s.byId) !== String(req.user._id)), { byId: req.user._id, by: req.user.name, recommendation: req.body.recommendation, notes: req.body.notes, ratings: Object.entries(req.body.ratings).map(([criterion, score]) => ({ criterion, score })), at: new Date() }];
  iv.status = 'Completed';
  await iv.save();
  await audit(req, 'scorecard.submit', { targetType: 'interview', targetId: iv._id, meta: { recommendation: req.body.recommendation } });
  const others = (await companyReviewers(iv.companyId)).filter((id) => String(id) !== String(req.user._id));
  for (const id of others) emitToUser(id, 'interview', { id: publicId(iv) });
  const [dto] = await toInterviewDtos([iv], req.user);
  res.json({ interview: dto });
}));

// Interview kit for an application (recruiter) — questions with rubrics and scorecard criteria.
export const kitRoutes = Router();
kitRoutes.get('/:id/interview-kit', authenticate, authorize('scorecard.submit'), requireFeature('interviewKits'), asyncHandler(async (req, res) => {
  const app = await findApplication(req.params.id);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  const [profile, user] = await Promise.all([StudentProfile.findOne({ _id: app.profileId }), User.findById(app.candidateId)]);
  const [dto] = await withCompanies([job]);
  try {
    res.json({ kit: await aiClient.call('/v1/generate/interview-kit', { method: 'POST', body: { candidate: toCandidate(profile, user), job: dto } }) });
  } catch (err) { throw aiDown(err); }
}));

// Student prep for one of their interviews: the same kit, from their side.
interviewRoutes.get('/:id/prep', authorize('job.apply'), asyncHandler(async (req, res) => {
  const iv = await loadForUser(req);
  const [profile, job] = await Promise.all([StudentProfile.findOne({ userId: req.user._id }), Job.findById(iv.jobId)]);
  const [dto] = await withCompanies([job]);
  try {
    const kit = await aiClient.call('/v1/generate/interview-kit', { method: 'POST', body: { candidate: toCandidate(profile, req.user), job: dto } });
    res.json({ prep: { technical: kit.technical.map(({ q, why, rubric }) => ({ q, why, strong: rubric.replace(/^Strong: /, '').split(' Weak:')[0] })), behavioral: kit.behavioral.map(({ q, why, rubric }) => ({ q, why, strong: rubric.replace(/^Strong: /, '').split(' Weak:')[0] })), tips: kit.tips } });
  } catch (err) { throw aiDown(err); }
}));

// Reminders: 24 hours before, to the student and the panel. Runs every 15 minutes.
export async function sendInterviewReminders(now = new Date()) {
  const due = await Interview.find({ status: { $in: ['Scheduled', 'Confirmed'] }, reminderSentAt: null, startsAt: { $gt: now, $lte: new Date(now.getTime() + 24 * 3600e3) } });
  for (const iv of due) {
    const job = await Job.findById(iv.jobId).select('title');
    await notify(iv.candidateId, { type: 'interview', title: 'Interview tomorrow', body: `${job.title}: ${describe(iv)}. Your AI prep is ready.`, to: '/student/interviews', pref: 'interviews', emailSubject: `Reminder: interview for ${job.title}` });
    await notify(iv.interviewerIds, { type: 'interview', title: 'Interview reminder', body: `${job.title}: ${describe(iv)}.`, to: '/recruiter/interviews', pref: 'interviews' });
    iv.reminderSentAt = now;
    await iv.save();
  }
  return { sent: due.length };
}
export function startReminderScheduler() {
  const t = setInterval(() => sendInterviewReminders().catch(() => {}), 15 * 60 * 1000);
  t.unref?.();
  return t;
}

// =====================================================================================================================
// Messages + email templates + AI drafts
// =====================================================================================================================
export const messageRoutes = Router();
messageRoutes.use(authenticate);

async function threadDtos(threads, viewer) {
  const [users, apps] = await Promise.all([User.find({ _id: { $in: threads.map((t) => t.candidateId) } }).select('name seedKey'), Application.find({ _id: { $in: threads.map((t) => t.applicationId).filter(Boolean) } }).select('seedKey stage jobId')]);
  const jobs = await Job.find({ _id: { $in: [...apps.map((a) => a.jobId)] } }).select('title seedKey companyId');
  const U = new Map(users.map((u) => [String(u._id), u])); const A = new Map(apps.map((a) => [String(a._id), a])); const J = new Map(jobs.map((j) => [String(j._id), j]));
  const blind = viewer.role === 'recruiter' && await isBlind(viewer);
  const coNames = new Map(await Promise.all([...new Set(threads.map((t) => String(t.companyId)))].map(async (id) => [id, await companyName(id)])));
  return threads.map((t) => {
    const app = t.applicationId && A.get(String(t.applicationId)); const job = app && J.get(String(app.jobId));
    return { id: String(t._id), subject: t.subject, lastText: t.lastText, lastMessageAt: t.lastMessageAt,
      unread: viewer.role === 'student' ? t.unreadFor.some((x) => String(x) === String(viewer._id)) : t.unreadByCompany,
      candidate: { id: publicId(U.get(String(t.candidateId)) || { _id: t.candidateId }), name: blind ? blindLabel(String(t.candidateId)) : U.get(String(t.candidateId))?.name },
      company: { id: String(t.companyId), name: coNames.get(String(t.companyId)) },
      application: app ? { id: publicId(app), stage: app.stage, jobId: publicId(job), jobTitle: job?.title } : null };
  });
}

async function threadFor(req) {
  const t = await Thread.findById(/^[a-f0-9]{24}$/i.test(req.params.id) ? req.params.id : null);
  const ok = t && (req.user.role === 'student' ? String(t.candidateId) === String(req.user._id) : req.user.role === 'recruiter' && String(t.companyId) === String(req.user.companyId) && can(req.user, 'applicant.view'));
  if (!ok) throw notFound('Conversation not found');
  return t;
}

messageRoutes.get('/threads', asyncHandler(async (req, res) => {
  const q = req.user.role === 'student' ? { candidateId: req.user._id } : req.user.role === 'recruiter' && can(req.user, 'applicant.view') ? { companyId: req.user.companyId } : null;
  if (!q) throw forbidden();
  res.json({ threads: await threadDtos(await Thread.find(q).sort({ lastMessageAt: -1 }).limit(300), req.user) });
}));

messageRoutes.get('/threads/:id', asyncHandler(async (req, res) => {
  const t = await threadFor(req);
  const msgs = await Message.find({ threadId: t._id }).sort({ createdAt: 1 }).limit(1000);
  // Reading marks the thread read for this side.
  if (req.user.role === 'student') await Thread.updateOne({ _id: t._id }, { $pull: { unreadFor: req.user._id } });
  else await Thread.updateOne({ _id: t._id }, { unreadByCompany: false });
  const blind = req.user.role === 'recruiter' && await isBlind(req.user);
  const [dto] = await threadDtos([t], req.user);
  res.json({ thread: dto, messages: msgs.map((m) => ({ id: String(m._id), from: blind && m.fromRole === 'student' ? dto.candidate.name : m.fromName, fromRole: m.fromRole, mine: String(m.fromId) === String(req.user._id), text: m.text, at: m.createdAt, aiDrafted: m.aiDrafted })) });
}));

async function post(t, user, text, aiDrafted = false) {
  const m = await Message.create({ threadId: t._id, fromId: user._id, fromName: user.name, fromRole: user.role === 'student' ? 'student' : 'recruiter', text, aiDrafted });
  const fromStudent = user.role === 'student';
  await Thread.updateOne({ _id: t._id }, { lastMessageAt: m.createdAt, lastText: text.slice(0, 200), ...(fromStudent ? { unreadByCompany: true } : { $addToSet: { unreadFor: t.candidateId } }) });
  if (fromStudent) {
    const team = await companyReviewers(t.companyId);
    await notify(team, { type: 'message', title: `New message from ${user.name}`, body: text.slice(0, 160), to: '/recruiter/messages' });
  } else {
    const co = await companyName(t.companyId);
    await notify(t.candidateId, { type: 'message', title: `New message from ${co}`, body: text.slice(0, 160), to: '/student/messages', pref: 'status', emailSubject: `${co}: ${t.subject || 'a message about your application'}` });
  }
  return m;
}

// Recruiters start (or continue) the conversation with a candidate who applied to the company or is in the talent pool.
messageRoutes.post('/threads', authorize('applicant.view'), validate({ body: z.object({ applicationId: z.string().max(40).optional(), candidateId: z.string().max(40).optional(), subject: z.string().trim().max(160).optional(), text: z.string().trim().min(1).max(5000), aiDrafted: z.boolean().default(false) }).strict() }), asyncHandler(async (req, res) => {
  let candidateUserId; let app = null;
  if (req.body.applicationId) {
    app = await findApplication(req.body.applicationId);
    const job = await findJob(String(app.jobId));
    if (!sameCompany(req.user, job)) throw notFound('Application not found');
    candidateUserId = app.candidateId;
  } else if (req.body.candidateId) {
    const p = (await searchPool(req.user.companyId)).find((x) => x.candidate.id === req.body.candidateId);
    if (!p) throw notFound('Candidate not found');
    candidateUserId = p.user._id;
  } else throw badRequest('Choose who to message.');
  let t = await Thread.findOne({ companyId: req.user.companyId, candidateId: candidateUserId });
  if (!t) {
    const job = app && await Job.findById(app.jobId).select('title');
    t = await Thread.create({ companyId: req.user.companyId, candidateId: candidateUserId, applicationId: app?._id || null, subject: req.body.subject || (job ? `Your application: ${job.title}` : `Message from ${await companyName(req.user.companyId)}`) });
  } else if (app && !t.applicationId) { t.applicationId = app._id; await t.save(); }
  await post(t, req.user, req.body.text, req.body.aiDrafted);
  const [dto] = await threadDtos([await Thread.findById(t._id)], req.user);
  res.status(201).json({ thread: dto });
}));

messageRoutes.post('/threads/:id/messages', validate({ body: z.object({ text: z.string().trim().min(1).max(5000), aiDrafted: z.boolean().default(false) }).strict() }), asyncHandler(async (req, res) => {
  const t = await threadFor(req);
  const m = await post(t, req.user, req.body.text, req.body.aiDrafted);
  res.status(201).json({ message: { id: String(m._id), from: m.fromName, fromRole: m.fromRole, mine: true, text: m.text, at: m.createdAt, aiDrafted: m.aiDrafted } });
}));

messageRoutes.get('/unread', asyncHandler(async (req, res) => {
  const count = req.user.role === 'student' ? await Thread.countDocuments({ candidateId: req.user._id, unreadFor: req.user._id })
    : req.user.role === 'recruiter' ? await Thread.countDocuments({ companyId: req.user.companyId, unreadByCompany: true }) : 0;
  res.json({ unread: count });
}));

// AI draft for a candidate: stage-appropriate, grounded in the job, the next interview and one line of their own profile.
messageRoutes.post('/draft', authorize('applicant.view'), validate({ body: z.object({ applicationId: z.string().max(40), kind: z.enum(['screening', 'interview', 'offer', 'rejection', 'followup']).optional() }).strict() }), asyncHandler(async (req, res) => {
  const app = await findApplication(req.body.applicationId);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  const kind = req.body.kind || ({ Applied: 'screening', Screening: 'screening', Shortlisted: 'interview', Interview: 'interview', Offer: 'offer', Rejected: 'rejection' }[app.stage] || 'followup');
  const [user, profile, iv, co] = await Promise.all([User.findById(app.candidateId).select('name'), StudentProfile.findById(app.profileId), Interview.findOne({ applicationId: app._id, status: { $in: ['Scheduled', 'Confirmed'] } }).sort({ startsAt: 1 }), companyName(job.companyId)]);
  const best = (profile?.experience || []).flatMap((e) => e.bullets || []).find((b) => /\d/.test(b)) || profile?.projects?.[0]?.desc || '';
  const interviewers = iv ? (await User.find({ _id: { $in: iv.interviewerIds } }).select('name')).map((u) => u.name) : [];
  const l = iv && utcToZoned(iv.startsAt);
  const context = { firstName: user.name.split(' ')[0], jobTitle: job.title, company: co, recruiterName: req.user.name, evidence: kind === 'rejection' ? '' : best,
    interview: iv ? { type: iv.type, date: new Date(`${l.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), time: l.time, duration: iv.duration, mode: iv.mode, interviewers } : null };
  try {
    res.json({ draft: await aiClient.call('/v1/generate/message', { method: 'POST', body: { kind, context } }), kind });
  } catch (err) { throw aiDown(err); }
}));

// Email templates: the company's own, starting from three defaults.
export const templateRoutes = Router();
// Mounted under /api/companies next to other routers, so the checks go on each route (not router.use).
const tplAuth = [authenticate, authorize('applicant.view')];
async function ensureTemplates(companyId) {
  if (!(await EmailTemplate.exists({ companyId }))) await EmailTemplate.insertMany(DEFAULT_TEMPLATES.map((t) => ({ ...t, companyId })));
  return EmailTemplate.find({ companyId }).sort({ createdAt: 1 });
}
const tplDto = (t) => ({ id: String(t._id), name: t.name, subject: t.subject, body: t.body, updatedAt: t.updatedAt });
const tplBody = z.object({ name: z.string().trim().min(2).max(80), subject: z.string().trim().max(160).default(''), body: z.string().trim().min(5).max(5000) }).strict();
templateRoutes.get('/me/email-templates', ...tplAuth, asyncHandler(async (req, res) => res.json({ templates: (await ensureTemplates(req.user.companyId)).map(tplDto) })));
templateRoutes.post('/me/email-templates', ...tplAuth, validate({ body: tplBody }), asyncHandler(async (req, res) => {
  await ensureTemplates(req.user.companyId);
  res.status(201).json({ template: tplDto(await EmailTemplate.create({ ...req.body, companyId: req.user.companyId })) });
}));
templateRoutes.put('/me/email-templates/:id', ...tplAuth, validate({ body: tplBody }), asyncHandler(async (req, res) => {
  const t = await EmailTemplate.findOneAndUpdate({ _id: /^[a-f0-9]{24}$/i.test(req.params.id) ? req.params.id : null, companyId: req.user.companyId }, req.body, { new: true });
  if (!t) throw notFound('Template not found');
  res.json({ template: tplDto(t) });
}));
templateRoutes.delete('/me/email-templates/:id', ...tplAuth, asyncHandler(async (req, res) => {
  const r = await EmailTemplate.deleteOne({ _id: /^[a-f0-9]{24}$/i.test(req.params.id) ? req.params.id : null, companyId: req.user.companyId });
  if (!r.deletedCount) throw notFound('Template not found');
  res.json({ ok: true });
}));

// =====================================================================================================================
// Recruiter overview: numbers and today's priorities, computed from the company's own pipeline.
// =====================================================================================================================
export const recruiterDashboard = Router();
recruiterDashboard.get('/dashboard', authenticate, authorize('applicant.view'), asyncHandler(async (req, res) => {
  const now = new Date();
  const jobs = await Job.find({ companyId: req.user.companyId });
  const open = jobs.filter((j) => j.status === 'Open');
  const apps = await Application.find({ jobId: { $in: jobs.map((j) => j._id) } });
  const matches = await matchesForApplications(apps);
  const users = await User.find({ _id: { $in: apps.map((a) => a.candidateId) } }).select('name');
  const U = new Map(users.map((u) => [String(u._id), u.name]));
  const blind = await isBlind(req.user);
  const nameOf = (a) => (blind ? blindLabel(publicId(a)) : U.get(String(a.candidateId)));
  const week = 7 * 864e5;
  const newThis = apps.filter((a) => now - a.createdAt <= week).length;
  const newPrev = apps.filter((a) => now - a.createdAt > week && now - a.createdAt <= 2 * week).length;
  const ivs = await Interview.find({ companyId: req.user.companyId, status: { $in: ['Scheduled', 'Confirmed', 'Reschedule requested'] }, startsAt: { $gte: now, $lt: new Date(now.getTime() + week) } }).sort({ startsAt: 1 });
  // Median days from applying to shortlist, from real stage history.
  const days = apps.map((a) => { const s = a.history.find((h) => h.stage === 'Shortlisted'); return s ? (s.at - a.createdAt) / 864e5 : null; }).filter((d) => d != null && d >= 0).sort((a, b) => a - b);
  const median = days.length ? Math.round(10 * days[Math.floor(days.length / 2)]) / 10 : null;
  // Priorities
  const waiting = apps.filter((a) => ['Applied', 'Screening'].includes(a.stage) && ['Strong', 'Possible'].includes(matches[publicId(a)]?.tier)).sort((a, b) => (matches[publicId(b)]?.total || 0) - (matches[publicId(a)]?.total || 0));
  const atRisk = open.filter((j) => j.deadline && j.deadline - now <= 7 * 864e5 && j.deadline >= now).map((j) => ({ job: j, strong: apps.filter((a) => String(a.jobId) === String(j._id) && matches[publicId(a)]?.tier === 'Strong').length })).filter((x) => x.strong < 2).sort((a, b) => a.job.deadline - b.job.deadline)[0];
  let insight = null;
  for (const j of open) {
    const ja = apps.filter((a) => String(a.jobId) === String(j._id) && matches[publicId(a)]);
    if (ja.length < 3) continue;
    const counts = {};
    for (const a of ja) for (const s of matches[publicId(a)].missingMust || []) counts[s] = (counts[s] || 0) + 1;
    const [skill, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
    if (skill && (!insight || n / ja.length > insight.share)) insight = { jobId: publicId(j), jobTitle: j.title, skill, missing: n, of: ja.length, share: n / ja.length };
  }
  const rsAtRisk = atRisk ? await rediscoverFor(atRisk.job).then((r) => r.results.length).catch(() => null) : null;
  const unread = await Thread.countDocuments({ companyId: req.user.companyId, unreadByCompany: true });
  // Applications per week, last 8 weeks.
  const weekly = Array.from({ length: 8 }, (_, i) => {
    const end = new Date(now.getTime() - (7 - i) * week); const start = new Date(end.getTime() - week);
    const wk = apps.filter((a) => a.createdAt >= start && a.createdAt < end);
    const scored = wk.map((a) => matches[publicId(a)]?.total).filter((t) => t != null);
    return { week: isoDate(start), applications: wk.length, avgMatch: scored.length ? Math.round(scored.reduce((x, y) => x + y, 0) / scored.length) : null };
  });
  res.json({
    openJobs: open.length, drafts: jobs.filter((j) => j.status === 'Draft').length,
    activeCandidates: apps.filter((a) => !['Rejected', 'Hired', 'Withdrawn'].includes(a.stage)).length,
    newApplicants: { thisWeek: newThis, lastWeek: newPrev }, unreadMessages: unread,
    interviewsThisWeek: { count: ivs.length, next: ivs[0] ? (await toInterviewDtos([ivs[0]], req.user))[0] : null },
    medianDaysToShortlist: median,
    priorities: {
      review: { count: waiting.length, top: waiting.slice(0, 3).map((a) => ({ applicationId: publicId(a), name: nameOf(a), total: matches[publicId(a)].total, jobId: publicId(jobs.find((j) => String(j._id) === String(a.jobId))) })) },
      atRisk: atRisk ? { jobId: publicId(atRisk.job), jobTitle: atRisk.job.title, deadline: isoDate(atRisk.job.deadline), strong: atRisk.strong, talentPoolFits: rsAtRisk } : null,
      insight,
    },
    weekly,
  });
}));

