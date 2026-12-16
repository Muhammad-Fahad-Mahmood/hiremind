// Recruiter AI and collaboration (Phase 6): ranked applicants, cited evaluations, compare, notes with @mentions,
// the activity timeline, pipeline templates and blind review. Advice only: nothing here changes an application's stage.
import { settings } from '../../lib/settings.js';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Application, StudentProfile, User, Company, Note, Job } from '../../models/index.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { publicId, escapeRegex } from '../../lib/ids.js';
import { pageResult } from '../../lib/paginate.js';
import { isBlind, forViewer, blindLabel } from '../../lib/blind.js';
import { templatesFor, templateForJob, stageOf, normalizeTemplate } from '../../lib/pipeline.js';
import { findJob, sameCompany } from '../jobs/jobs.service.js';
import { findApplication, toApplicationDto } from '../applications/applications.service.js';
import { matchesForApplications } from '../matching/matching.service.js';
import { evaluationFor, enqueueEvaluations } from './evaluations.service.js';

const csv = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);

// The application, if it belongs to one of the signed-in recruiter's company jobs (permissions are checked by authorize()).
async function companyApp(req) {
  const app = await findApplication(req.params.id);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  return { app, job };
}

// ---------- ranking ----------
export const jobRanking = Router();
jobRanking.use(authenticate);

jobRanking.get('/:id/ranking', authorize('applicant.view'), validate({ query: z.object({
  tier: z.string().optional(), stage: z.string().optional(), q: z.string().max(100).optional(),
  sort: z.enum(['score', 'newest']).default('score'), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
}) }), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  const apps = await Application.find({ jobId: job._id, stage: { $ne: 'Withdrawn' } });
  const [{ items, candidates }, matches] = await Promise.all([toApplicationDto.many(apps, { withCandidates: true }), matchesForApplications(apps)]);
  const C = new Map(candidates.map((c) => [c.id, c]));
  // Rank everyone first (rank = position among all applicants), then filter what the recruiter asked to see.
  let rows = items.map((a) => ({ application: a, candidate: C.get(a.candidateId), match: matches[a.id] || null }))
    .sort((x, y) => (y.match?.total ?? -1) - (x.match?.total ?? -1) || String(x.application.appliedAt).localeCompare(String(y.application.appliedAt)));
  rows.forEach((r, i) => { r.rank = i + 1; });
  const all = rows;
  const tiers = csv(req.query.tier); const stages = csv(req.query.stage);
  if (tiers.length) rows = rows.filter((r) => tiers.includes(r.match?.tier));
  if (stages.length) rows = rows.filter((r) => stages.includes(r.application.stage));
  const blind = await isBlind(req.user);
  if (req.query.q && !blind) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); rows = rows.filter((r) => rx.test(r.candidate?.name) || rx.test(r.candidate?.headline) || (r.candidate?.skills || []).some((s) => rx.test(s))); }
  if (req.query.q && blind) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); rows = rows.filter((r) => rx.test(r.candidate?.headline) || (r.candidate?.skills || []).some((s) => rx.test(s))); }
  if (req.query.sort === 'newest') rows = [...rows].sort((x, y) => String(y.application.appliedAt).localeCompare(String(x.application.appliedAt)));

  // Screening summary over everyone who applied (not just the filtered page).
  const scored = all.filter((r) => r.match);
  const tierCounts = { Strong: 0, Possible: 0, Weak: 0 };
  scored.forEach((r) => { tierCounts[r.match.tier] += 1; });
  const gaps = job.requirements.mustHave.map((s) => ({ skill: s, missing: scored.filter((r) => r.match.missingMust.includes(s)).length })).filter((g) => g.missing).sort((a, b) => b.missing - a.missing).slice(0, 3);
  const n = all.length;
  const summary = { total: n, scored: scored.length, tiers: tierCounts, topGaps: gaps,
    text: n ? `${n} applicant${n === 1 ? '' : 's'}: ${tierCounts.Strong} strong, ${tierCounts.Possible} possible, ${tierCounts.Weak} weaker fits.${gaps.length ? ` Most common gap: ${gaps[0].skill} (${gaps[0].missing} of ${scored.length}).` : ' Every scored applicant covers all must-have skills.'}${scored.length < n ? ` ${n - scored.length} not scored yet (AI service unavailable).` : ''}` : 'No applicants yet.' };

  const page = rows.slice((req.query.page - 1) * req.query.pageSize, req.query.page * req.query.pageSize);
  const v = await forViewer(req.user, { applications: page.map((r) => r.application), candidates: page.map((r) => r.candidate).filter(Boolean) });
  const VC = new Map(v.candidates.map((c) => [c.id, c]));
  const out = page.map((r, i) => ({ application: v.applications[i], candidate: VC.get(r.application.candidateId) || null, rank: r.rank,
    match: r.match && { total: r.match.total, tier: r.match.tier, cap: r.match.cap, missingMust: r.match.missingMust, matched: r.match.matched } }));
  // Pre-warm cited evaluations for the strong and possible applicants on this page.
  const warm = page.filter((r) => ['Strong', 'Possible'].includes(r.match?.tier)).map((r) => apps.find((a) => publicId(a) === r.application.id)).filter(Boolean);
  enqueueEvaluations(warm.map((a) => ({ profileId: String(a.profileId), jobId: String(job._id) })));
  res.json({ ...pageResult(out, rows.length, req.query), summary, blind: v.blind, matches: Object.fromEntries(page.map((r) => [r.application.id, r.match])) });
}));

// Side by side for up to 4 applicants of one job: scores, evaluations and key facts.
jobRanking.get('/:id/compare', authorize('applicant.view'), validate({ query: z.object({ ids: z.string().min(1) }) }), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.id);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  const ids = csv(req.query.ids).slice(0, 4);
  const apps = (await Promise.all(ids.map((id) => findApplication(id).catch(() => null)))).filter((a) => a && String(a.jobId) === String(job._id));
  if (apps.length < 2) throw badRequest('Choose at least two applicants of this job to compare.');
  const [{ items, candidates }, matches] = await Promise.all([toApplicationDto.many(apps, { withCandidates: true }), matchesForApplications(apps)]);
  const evaluations = {};
  await Promise.all(apps.map(async (a) => {
    const [profile, user] = await Promise.all([StudentProfile.findById(a.profileId), User.findById(a.candidateId)]);
    evaluations[publicId(a)] = await evaluationFor(profile, user, job).catch(() => null);
  }));
  res.json({ ...(await forViewer(req.user, { applications: items, candidates })), matches, evaluations });
}));

// ---------- per application ----------
export const applicationExtras = Router();
applicationExtras.use(authenticate);

applicationExtras.get('/:id/evaluation', authorize('applicant.view'), asyncHandler(async (req, res) => {
  const { app, job } = await companyApp(req);
  const [profile, user] = await Promise.all([StudentProfile.findById(app.profileId), User.findById(app.candidateId)]);
  try {
    res.json({ evaluation: await evaluationFor(profile, user, job) });
  } catch (err) {
    res.json({ evaluation: null, unavailable: true, message: 'The AI evaluation isn’t available right now. The match breakdown still shows the scores.', code: err.code || null });
  }
}));

const mentionRx = /@([A-Z][\w'-]+(?:\s[A-Z][\w'-]+)?)/g;
const toNoteDto = (n) => ({ id: String(n._id), by: n.authorName, authorId: String(n.authorId), text: n.text, at: n.createdAt, mentions: (n.mentions || []).map(String) });

applicationExtras.get('/:id/notes', authorize('applicant.view'), asyncHandler(async (req, res) => {
  const { app } = await companyApp(req);
  res.json({ notes: (await Note.find({ applicationId: app._id }).sort({ createdAt: 1 })).map(toNoteDto) });
}));

// Notes are private to the company's team. "@Name" mentions a teammate, who gets a notification.
applicationExtras.post('/:id/notes', authorize('applicant.view'), validate({ body: z.object({ text: z.string().trim().min(1).max(2000) }).strict() }), asyncHandler(async (req, res) => {
  const { app, job } = await companyApp(req);
  const team = await User.find({ companyId: job.companyId, role: 'recruiter', status: 'active' }).select('name');
  const named = [...req.body.text.matchAll(mentionRx)].map((m) => m[1].toLowerCase());
  const mentioned = team.filter((u) => String(u._id) !== String(req.user._id) && named.some((n) => u.name.toLowerCase() === n || u.name.toLowerCase().split(' ')[0] === n.split(' ')[0] && n.split(' ').length === 1));
  const note = await Note.create({ applicationId: app._id, companyId: job.companyId, authorId: req.user._id, authorName: req.user.name, text: req.body.text, mentions: mentioned.map((u) => u._id) });
  if (mentioned.length) {
    const blindFlags = await Promise.all(mentioned.map((u) => isBlind(u)));
    const cand = await User.findById(app.candidateId).select('name');
    await Promise.all(mentioned.map((u, i) => notify(u._id, { type: 'application', title: `${req.user.name} mentioned you`,
      body: `${blindFlags[i] ? blindLabel(publicId(app)) : cand?.name} · ${job.title}`, to: `/recruiter/candidates/${publicId(app)}` })));
  }
  res.status(201).json({ note: toNoteDto(note) });
}));

// One timeline: stage changes (with who and why) and notes.
applicationExtras.get('/:id/activity', authorize('applicant.view'), asyncHandler(async (req, res) => {
  const { app, job } = await companyApp(req);
  const [notes, cand, settings] = await Promise.all([Note.find({ applicationId: app._id }), User.findById(app.candidateId).select('name'), Company.findById(job.companyId).select('settings')]);
  const blind = await isBlind(req.user);
  const template = templateForJob(job, settings);
  const label = (h) => template.stages.find((s) => s.key === h.subStage)?.label || h.stage;
  const items = [
    ...app.history.map((h) => ({ kind: 'stage', at: h.at, by: blind && h.by === cand?.name ? 'Candidate' : h.by, text: h.stage === 'Applied' ? 'Applied' : h.stage === 'Withdrawn' ? 'Withdrew the application' : `Moved to ${label(h)}${h.reason ? ` · ${h.reason}` : ''}` })),
    ...notes.map((n) => ({ kind: 'note', at: n.createdAt, by: n.authorName, text: n.text })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));
  res.json({ activity: items });
}));

// ---------- pipeline templates, blind review ----------
export const companyPipeline = Router();

companyPipeline.get('/me/pipeline', authenticate, authorize('company.view'), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId).select('settings');
  res.json({ templates: templatesFor(c), defaultTemplateId: c?.settings?.defaultTemplateId || 'standard', blindByDefault: c?.settings?.blindByDefault ?? settings().features.blindDefault });
}));

const stageIn = z.object({ key: z.string().max(40).optional(), label: z.string().max(40), base: z.string().max(20) });
companyPipeline.put('/me/pipeline', authenticate, authorize('company.manage'), validate({ body: z.object({
  templates: z.array(z.object({ id: z.string().max(40).optional(), name: z.string().max(60), stages: z.array(stageIn).max(14) })).max(10),
  defaultTemplateId: z.string().max(40).optional(), blindByDefault: z.boolean().optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId);
  const custom = [];
  for (const t of req.body.templates.filter((x) => x.id !== 'standard')) custom.push(normalizeTemplate(t, custom.map((x) => x.id)));
  const ids = ['standard', ...custom.map((t) => t.id)];
  // Applications already sitting in a stage that was removed fall back to that stage's fixed stage (nothing is lost).
  const defaultTemplateId = ids.includes(req.body.defaultTemplateId) ? req.body.defaultTemplateId : 'standard';
  c.settings = { ...(c.settings?.toObject?.() || {}), pipelineTemplates: custom, defaultTemplateId, ...(req.body.blindByDefault !== undefined ? { blindByDefault: req.body.blindByDefault } : {}) };
  await c.save();
  await Job.updateMany({ companyId: c._id, pipelineTemplateId: { $nin: [...ids, null] } }, { pipelineTemplateId: null });
  await audit(req, 'company.pipeline_update', { targetType: 'company', targetId: c._id, target: c.name, meta: { templates: ids, defaultTemplateId } });
  res.json({ templates: templatesFor(c), defaultTemplateId, blindByDefault: c.settings.blindByDefault ?? settings().features.blindDefault });
}));

// The pipeline a job uses, with each column's applications.
companyPipeline.get('/me/pipeline/jobs/:jobId', authenticate, authorize('applicant.view'), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  if (!sameCompany(req.user, job)) throw notFound('Job not found');
  const c = await Company.findById(job.companyId).select('settings');
  const template = templateForJob(job, c);
  const apps = await Application.find({ jobId: job._id, stage: { $nin: ['Withdrawn'] } });
  res.json({ template, placement: Object.fromEntries(apps.map((a) => [publicId(a), a.stage === 'Rejected' ? 'rejected' : stageOf(template, a)?.key || null])) });
}));

export const recruiterPrefs = Router();
recruiterPrefs.patch('/recruiter-prefs', authenticate, authorize('applicant.view'), validate({ body: z.object({ blind: z.boolean().nullable() }).strict() }), asyncHandler(async (req, res) => {
  req.user.recruiterPrefs = { ...(req.user.recruiterPrefs?.toObject?.() || {}), blind: req.body.blind };
  await req.user.save();
  res.json({ blind: await isBlind(req.user), preference: req.body.blind });
}));

