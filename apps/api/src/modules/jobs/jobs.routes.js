import { assertCanPublish } from '../../lib/billing.js';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Job, Company, Application } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { escapeRegex } from '../../lib/ids.js';
import { pageResult } from '../../lib/paginate.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { withCompanies, isPublic, findJob, sameCompany, publicJobFilter } from './jobs.service.js';
import { moderateNowOrLater } from '../trust/trust.service.js';
import { toApplicationDto } from '../applications/applications.service.js';
import { matchesForApplications, enqueueRescore } from '../matching/matching.service.js';
import { aiClient } from '../../lib/aiClient.js';
import { forViewer } from '../../lib/blind.js';
import { logger } from '../../lib/logger.js';
import { enqueueRediscovery } from '../hiring/hiring.service.js';

const router = Router();
router.use(authenticate);

const str = (max) => z.string().trim().max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const jobBody = z.object({
  title: str(140).min(3), department: str(80), location: str(80), workMode: z.enum(['On-site', 'Hybrid', 'Remote']),
  type: z.enum(['Full-time', 'Part-time', 'Internship', 'Contract']), seniority: str(40),
  salary: z.object({ min: z.number().int().min(0).max(10_000_000), max: z.number().int().min(0).max(10_000_000) }).refine((s) => s.max >= s.min, 'Maximum salary must be at least the minimum'),
  openings: z.number().int().min(1).max(500), deadline: day.nullable(), hiringManager: str(100), recruiter: str(100),
  summary: str(3000), responsibilities: z.array(str(400)).max(20), focus: z.array(str(40)).max(10),
  requirements: z.object({
    mustHave: z.array(str(60)).max(15), niceToHave: z.array(str(60)).max(20), minYears: z.number().min(0).max(30),
    educationLevel: str(40), educationFields: z.array(str(80)).max(10),
  }),
  weights: z.object({ skills: z.number().min(0).max(100), semantic: z.number().min(0).max(100), experience: z.number().min(0).max(100), education: z.number().min(0).max(100), constraints: z.number().min(0).max(100) }),
  screening: z.array(z.object({ q: str(300).min(3), type: z.enum(['yesno', 'number', 'text']), knockout: z.boolean() })).max(10),
  // The recruiter confirms the (AI-extracted) requirements before the job can be published.
  requirementsConfirmed: z.boolean(),
  pipelineTemplateId: z.string().max(40).nullable(),
}).partial();

const listQuery = z.object({
  q: str(100).optional(), workMode: z.string().optional(), type: z.string().optional(), location: z.string().optional(),
  minSalary: z.coerce.number().int().min(0).optional(), company: z.string().optional(),
  sort: z.enum(['new', 'salary', 'deadline']).default('new'),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const csv = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

// Public job search for students: open jobs only. Keyword search covers title, skills, department and company name.
router.get('/', validate({ query: listQuery }), asyncHandler(async (req, res) => {
  const { q, workMode, type, location, minSalary, company, sort, page, pageSize } = req.query;
  const filter = publicJobFilter();
  if (csv(workMode).length) filter.workMode = { $in: csv(workMode) };
  if (csv(type).length) filter.type = { $in: csv(type) };
  if (csv(location).length) filter.location = { $in: csv(location) };
  if (minSalary) filter['salary.max'] = { $gte: minSalary };
  if (company) {
    const c = await Company.findOne(/^[a-f\d]{24}$/i.test(company) ? { _id: company } : { seedKey: company });
    filter.companyId = c ? c._id : null;
  }
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const companyIds = (await Company.find({ name: rx }).select('_id')).map((c) => c._id);
    filter.$or = [{ title: rx }, { department: rx }, { summary: rx }, { 'requirements.mustHave': rx }, { 'requirements.niceToHave': rx }, { companyId: { $in: companyIds } }];
  }
  const order = sort === 'salary' ? { 'salary.max': -1, postedAt: -1 } : sort === 'deadline' ? { deadline: 1, postedAt: -1 } : { postedAt: -1, _id: -1 };
  const [rows, total] = await Promise.all([
    Job.find(filter).sort(order).skip((page - 1) * pageSize).limit(pageSize),
    Job.countDocuments(filter),
  ]);
  res.json(pageResult(await withCompanies(rows), total, { page, pageSize }));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  const visible = isPublic(job) || sameCompany(req.user, job) || req.user.role === 'admin'
    || (req.user.role === 'student' && await Application.exists({ jobId: job._id, candidateId: req.user._id }));
  if (!visible) throw notFound('Job not found');
  if (req.user.role === 'student' && isPublic(job)) await Job.updateOne({ _id: job._id }, { $inc: { views: 1 } });
  const [dto] = await withCompanies([job]);
  res.json({ job: dto });
}));

router.post('/', authorize('job.create'), validate({ body: jobBody.required({ title: true }) }), asyncHandler(async (req, res) => {
  const { requirementsConfirmed, ...fields } = req.body;
  const job = await Job.create({ ...fields, deadline: fields.deadline || undefined, companyId: req.user.companyId, status: 'Draft', recruiter: fields.recruiter || req.user.name });
  if (requirementsConfirmed) { job.set('requirements.confirmedAt', new Date()); await job.save(); }
  await audit(req, 'job.create', { targetType: 'job', targetId: job._id, target: job.title });
  const [dto] = await withCompanies([job]);
  res.status(201).json({ job: dto });
}));

router.patch('/:id', authorize('job.create'), validate({ body: jobBody }), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  if (job.status === 'Closed') throw badRequest('Closed jobs can’t be edited. Duplicate it to post again.');
  if (job.status === 'Open' && req.body.requirements?.mustHave && !req.body.requirements.mustHave.length) throw badRequest('An open job needs at least one must-have skill.');
  const { requirementsConfirmed, ...fields } = req.body;
  const reqKey = (r) => JSON.stringify(['mustHave', 'niceToHave', 'minYears', 'educationLevel', 'educationFields'].map((k) => r?.[k] ?? null));
  const before = reqKey(job.requirements);
  const confirmedAt = job.requirements?.confirmedAt;
  Object.assign(job, { ...fields, ...(fields.deadline !== undefined ? { deadline: fields.deadline || undefined } : {}) });
  const changed = !!fields.requirements && reqKey(fields.requirements) !== before;
  if (!changed && confirmedAt) job.set('requirements.confirmedAt', confirmedAt); // a PATCH replacing requirements as-is keeps the confirmation
  if (requirementsConfirmed) job.set('requirements.confirmedAt', new Date());
  else if (changed || requirementsConfirmed === false) job.set('requirements.confirmedAt', undefined); // changed requirements need confirming again
  job.version += 1;
  if (job.moderation?.status === 'removed') throw badRequest('This job was removed by HireMind and can’t be edited.');
  await job.save();
  await enqueueRescore({ jobId: String(job._id) });
  // Live jobs (and ones an admin hid for an edit) are risk-checked again after every change.
  if (job.status !== 'Draft') await moderateNowOrLater(job, 'edit');
  const [dto] = await withCompanies([job]);
  res.json({ job: dto });
}));

// Publish / pause / close. Only verified companies can publish; a job needs must-have skills before it goes live.
router.post('/:id/status', authorize('job.publish'), validate({ body: z.object({ status: z.enum(['Open', 'Paused', 'Closed']) }) }), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  const { status } = req.body;
  if (job.status === 'Closed') throw badRequest('This job is closed. Duplicate it to post again.');
  if (status === 'Paused' && job.status !== 'Open') throw badRequest('Only open jobs can be paused.');
  if (status === 'Open') {
    const company = await Company.findById(job.companyId);
    if (company?.status === 'suspended') throw forbidden('Your company is suspended, so it can’t publish jobs.');
    if (job.moderation?.status === 'removed') throw badRequest('This job was removed by HireMind and can’t be published again.');
    if (company?.verification?.status !== 'verified') throw forbidden('Your company must be verified before you can publish jobs. Submit verification documents in Company settings.');
    if (!job.requirements?.mustHave?.length) throw badRequest('Add at least one must-have skill before publishing.');
    if (job.status !== 'Open') await assertCanPublish(job.companyId, job._id);
    if (!job.requirements.confirmedAt) throw badRequest('Review and confirm the requirements in the job editor before publishing.');
    // Discriminatory wording (gender, age, religion…) can't be published. If the AI service is down this check is skipped.
    try {
      const q = await aiClient.call('/v1/jd/check', { method: 'POST', body: { title: job.title, summary: job.summary || '', responsibilities: job.responsibilities || [] }, timeoutMs: 5000 });
      if (q.blocked) throw badRequest(`Remove discriminatory wording before publishing: ${q.bias.filter((b) => b.severity === 'block').map((b) => `“${b.word}”`).join(', ')}.`);
    } catch (err) {
      if (err.status === 400 || err.code === 'BAD_REQUEST') throw err;
      logger.warn({ err: err.message }, 'Bias check unavailable at publish');
    }
    if (job.deadline && job.deadline < new Date(new Date().toDateString())) throw badRequest('The application deadline has passed. Choose a new deadline first.');
    if (!job.postedAt) job.postedAt = new Date();
  }
  const from = job.status;
  job.status = status;
  await job.save();
  if (status === 'Open') {
    await moderateNowOrLater(job, from === 'Draft' ? 'publish' : 'reopen'); // high risk → held for review before students see it
    await enqueueRescore({ jobId: String(job._id) });
  }
  // Rediscovery: tell the team which talent-pool students already fit the newly published job.
  if (status === 'Open' && from === 'Draft' && isPublic(job)) await enqueueRediscovery(job);
  await audit(req, `job.${status === 'Open' ? (from === 'Draft' ? 'publish' : 'reopen') : status.toLowerCase()}`, { targetType: 'job', targetId: job._id, target: job.title, meta: { from, to: status } });
  const [dto] = await withCompanies([job]);
  res.json({ job: dto });
}));

router.delete('/:id', authorize('job.create'), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  if (job.status !== 'Draft') throw badRequest('Only drafts can be deleted. Close the job instead.');
  await job.deleteOne();
  await audit(req, 'job.delete', { targetType: 'job', targetId: job._id, target: job.title });
  res.status(204).end();
}));

// Applicants for one job, newest first (AI ranking arrives in Phase 6).
router.get('/:id/applicants', authorize('applicant.view'), validate({ query: z.object({ stage: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  const filter = { jobId: job._id };
  if (req.query.stage) filter.stage = { $in: csv(req.query.stage) };
  const apps = await Application.find(filter).sort({ appliedAt: -1 });
  const [{ items, candidates }, matches] = await Promise.all([toApplicationDto.many(apps, { withCandidates: true }), matchesForApplications(apps)]);
  res.json({ ...(await forViewer(req.user, { applications: items, candidates })), matches });
}));

export default router;
