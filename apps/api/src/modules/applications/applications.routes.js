import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Application, StudentProfile, STAGES, REJECTION_REASONS, TRANSITIONS } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { emitToUser } from '../../lib/realtime.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { findJob, isPublic, sameCompany } from '../jobs/jobs.service.js';
import { toApplicationDto, findApplication, companyReviewers, companyOf } from './applications.service.js';
import { applicationResume } from '../resumes/resumes.routes.js';
import { Resume, User, Company, FeedbackEvent, MatchResult } from '../../models/index.js';
import { isBlind, forViewer } from '../../lib/blind.js';
import { templateForJob } from '../../lib/pipeline.js';
import { markInvitationApplied } from '../hiring/hiring.service.js';

const router = Router();
router.use(authenticate);

const applyBody = z.object({
  jobId: z.string().min(1).max(40),
  resumeName: z.string().trim().max(200).optional().default(''),
  answers: z.array(z.object({ q: z.string().max(300), a: z.string().trim().max(1000) })).max(10).optional().default([]),
}).strict();

router.post('/', authorize('job.apply'), validate({ body: applyBody }), asyncHandler(async (req, res) => {
  const job = await findJob(req.body.jobId);
  if (!isPublic(job)) throw badRequest('This job is no longer accepting applications.');
  if (job.deadline && job.deadline < new Date(new Date().toDateString())) throw badRequest('The application deadline for this job has passed.');
  const profile = await StudentProfile.findOne({ userId: req.user._id });
  if (!profile) throw badRequest('Complete your profile before applying.');
  const knockouts = (job.screening || []).filter((s) => s.knockout && s.type === 'yesno');
  for (const k of knockouts) {
    const answer = req.body.answers.find((a) => a.q === k.q);
    if (answer && /^no$/i.test(answer.a)) throw badRequest(`This job requires “${k.q}”.`);
  }
  let app;
  try {
    const resume = (req.body.resumeName && await Resume.findOne({ userId: req.user._id, name: req.body.resumeName }).sort({ version: -1 }))
      || await Resume.findOne({ userId: req.user._id, isDefault: true });
    app = await Application.create({
      jobId: job._id, candidateId: req.user._id, profileId: profile._id, resumeName: req.body.resumeName || resume?.name || '', resumeId: resume?._id || null, answers: req.body.answers,
      history: [{ stage: 'Applied', at: new Date(), by: req.user.name }],
    });
  } catch (e) {
    if (e.code === 11000) throw conflict('You have already applied to this job.');
    throw e;
  }
  await markInvitationApplied(job._id, req.user._id);
  const dto = await toApplicationDto(app);
  // Reviewers with blind review on get a notification without the candidate's name.
  const reviewers = await User.find({ _id: { $in: await companyReviewers(job.companyId) } });
  const blindFlags = await Promise.all(reviewers.map((u) => isBlind(u)));
  const named = reviewers.filter((_, i) => !blindFlags[i]).map((u) => u._id);
  const hidden = reviewers.filter((_, i) => blindFlags[i]).map((u) => u._id);
  await notify(named, { type: 'application', title: `New applicant: ${req.user.name}`, body: job.title, to: `/recruiter/candidates/${dto.id}` });
  await notify(hidden, { type: 'application', title: 'New applicant', body: job.title, to: `/recruiter/candidates/${dto.id}` });
  for (const id of await companyReviewers(job.companyId)) emitToUser(id, 'application', dto);
  res.status(201).json({ application: dto });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const app = await findApplication(req.params.id);
  const job = await findJob(String(app.jobId));
  const mine = String(app.candidateId) === String(req.user._id);
  if (!mine && !(sameCompany(req.user, job) && req.user.companyRole !== 'interviewer')) throw notFound('Application not found');
  const { items, candidates } = await toApplicationDto.many([app], { withCandidates: !mine });
  if (mine) return res.json({ application: items[0] });
  const v = await forViewer(req.user, { applications: items, candidates });
  res.json({ application: v.applications[0], candidate: v.candidates[0] });
}));

router.get('/:id/resume', authorize('applicant.view'), applicationResume);

router.post('/:id/withdraw', authorize('job.apply'), asyncHandler(async (req, res) => {
  const app = await findApplication(req.params.id);
  if (String(app.candidateId) !== String(req.user._id)) throw notFound('Application not found');
  if (['Hired', 'Rejected', 'Withdrawn'].includes(app.stage)) throw badRequest(`This application is already ${app.stage.toLowerCase()}.`);
  app.stage = 'Withdrawn';
  app.history.push({ stage: 'Withdrawn', at: new Date(), by: req.user.name });
  await app.save();
  const dto = await toApplicationDto(app);
  const job = await findJob(String(app.jobId));
  for (const id of await companyReviewers(job.companyId)) emitToUser(id, 'application', dto);
  res.json({ application: dto });
}));

const stageBody = z.object({
  stage: z.enum(STAGES).exclude(['Applied', 'Withdrawn']).optional(),
  subStage: z.string().max(40).optional(), // a stage key from the job's pipeline template
  rejectionReason: z.enum(REJECTION_REASONS).optional(),
}).strict()
  .refine((b) => b.stage || b.subStage, { message: 'Choose a stage', path: ['stage'] })
  .refine((b) => b.stage !== 'Rejected' || b.rejectionReason, { message: 'Choose a rejection reason', path: ['rejectionReason'] });

// Recruiter moves an application. Every move is recorded in its history; the student is notified (in-app + email).
router.patch('/:id/stage', authorize('applicant.decide'), validate({ body: stageBody }), asyncHandler(async (req, res) => {
  const app = await findApplication(req.params.id);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  const { rejectionReason } = req.body;
  // A custom pipeline stage maps onto a fixed stage; the fixed stage decides which moves are allowed.
  const settings = await Company.findById(job.companyId).select('settings');
  const template = templateForJob(job, settings);
  let { stage } = req.body;
  let subStage = null;
  if (req.body.subStage) {
    const ts = template.stages.find((s) => s.key === req.body.subStage);
    if (!ts) throw badRequest('That stage isn’t part of this job’s pipeline.');
    if (stage && stage !== ts.base) throw badRequest('The stage and the pipeline stage don’t match.');
    if (ts.base === 'Applied') throw badRequest('Applications can’t be moved back to Applied.');
    stage = ts.base; subStage = ts.key;
  }
  const sameStage = stage === app.stage;
  if (sameStage && (subStage || null) === (app.subStage || null)) return res.json({ application: await toApplicationDto(app) });
  if (!sameStage && !TRANSITIONS[app.stage]?.includes(stage)) throw badRequest(`Can’t move an application from ${app.stage} to ${stage}.`);
  const from = app.stage;
  app.stage = stage;
  app.subStage = subStage;
  app.rejectionReason = stage === 'Rejected' ? rejectionReason : null;
  app.history.push({ stage, subStage: subStage || undefined, at: new Date(), by: req.user.name, reason: stage === 'Rejected' ? rejectionReason : undefined });
  await app.save();
  // Every human decision is recorded with the AI score shown at the time (evaluation data for the ranking).
  const cached = await MatchResult.findOne({ profileId: app.profileId, jobId: job._id });
  await FeedbackEvent.create({ applicationId: app._id, jobId: job._id, companyId: job.companyId, actorId: req.user._id, from, to: stage, subStage, reason: rejectionReason,
    matchTotal: cached?.total, tier: cached?.tier, engineVersion: cached?.engineVersion });
  if (sameStage) { // a move inside the same fixed stage (e.g. Technical test → Final interview): no student notification
    const dto = await toApplicationDto(app);
    for (const id of await companyReviewers(job.companyId)) if (String(id) !== String(req.user._id)) emitToUser(id, 'application', dto);
    return res.json({ application: dto });
  }
  const dto = await toApplicationDto(app);
  const company = await companyOf(job);
  // Students see a neutral message for rejections; the reason code is for the company's records and analytics.
  await notify(app.candidateId, {
    type: 'status', pref: 'status', to: '/student/applications',
    title: stage === 'Rejected' ? 'Application update' : `Application moved to ${stage}`,
    body: stage === 'Rejected' ? `${job.title} at ${company?.name}: the team decided not to move forward this time.` : `${job.title} at ${company?.name}`,
    emailSubject: stage === 'Rejected' ? `Update on your application to ${company?.name}` : `Your application to ${company?.name} moved to ${stage}`,
  });
  emitToUser(app.candidateId, 'application', dto);
  for (const id of await companyReviewers(job.companyId)) if (String(id) !== String(req.user._id)) emitToUser(id, 'application', dto);
  await audit(req, 'application.stage', { targetType: 'application', targetId: app._id, target: job.title, meta: { from, to: stage, reason: rejectionReason } });
  res.json({ application: dto });
}));

export default router;
