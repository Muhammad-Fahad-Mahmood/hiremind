// Student AI endpoints (Phase 7). Advice only: nothing here changes the profile unless the student applies a
// rewrite themselves (POST /me/rewrites/apply), and an applied rewrite must have its [placeholders] filled in.
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize, requireFeature } from '../../middleware/auth.js';
import { badRequest } from '../../lib/errors.js';
import { RewriteDecision } from '../../models/index.js';
import { applyProfilePatch } from '../profiles/profiles.routes.js';
import * as svc from './student-ai.service.js';

const router = Router();
router.use(authenticate, authorize('profile.manage'));

router.get('/resume-analysis', validate({ query: z.object({ resumeId: z.string().max(40).optional() }) }), asyncHandler(async (req, res) => {
  res.json(await svc.analysisFor(req.user, { resumeId: req.query.resumeId }));
}));
router.get('/resume-analysis/history', asyncHandler(async (req, res) => {
  res.json({ history: await svc.analysisHistory(req.user) });
}));

router.post('/rewrites', requireFeature('resumeRewrite'), validate({ body: z.object({ targetRole: z.string().trim().max(80).optional() }).strict() }), asyncHandler(async (req, res) => {
  res.json(await svc.rewritesFor(req.user, req.body.targetRole));
}));

const PLACEHOLDER = /\[[^\]]{1,80}\]/;
router.post('/rewrites/apply', requireFeature('resumeRewrite'), validate({ body: z.object({
  kind: z.enum(['summary', 'bullet']), decision: z.enum(['accepted', 'dismissed']).default('accepted'),
  before: z.string().max(1200).optional(), suggested: z.string().max(1200).optional(), text: z.string().trim().max(1200).optional(), method: z.string().max(20).optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const { kind, decision, before, suggested, text, method } = req.body;
  if (decision === 'dismissed') {
    await RewriteDecision.create({ userId: req.user._id, kind, decision, before, suggested, method });
    return res.json({ ok: true });
  }
  if (!text) throw badRequest('Nothing to apply.');
  // The AI leaves [placeholders] where a real figure would help; only the student can fill those in.
  if (PLACEHOLDER.test(text)) throw badRequest('Fill in or remove the [placeholders] first: only you know the real figures.');
  const { profile } = await svc.profileOf(req.user);
  let patch;
  if (kind === 'summary') patch = { summary: text };
  else {
    const experience = profile.experience.map((e) => e.toObject());
    const hit = experience.find((e) => (e.bullets || []).includes(before));
    if (!hit) throw badRequest('That line has changed since the suggestion was made. Reload the suggestions.');
    hit.bullets = hit.bullets.map((b) => (b === before ? text : b));
    patch = { experience: experience.map(({ _id, ...e }) => ({ ...e, location: e.location || '', end: e.end || null })) };
  }
  const out = await applyProfilePatch(req.user, patch, req.id);
  await RewriteDecision.create({ userId: req.user._id, kind, decision, before, suggested, applied: text, edited: !!suggested && suggested !== text, method });
  res.json(out);
}));

router.post('/tailor', validate({ body: z.object({ jobId: z.string().max(40) }).strict() }), asyncHandler(async (req, res) => {
  res.json(await svc.tailorFor(req.user, req.body.jobId));
}));

router.get('/recommendations', requireFeature('recommendations'), validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }) }), asyncHandler(async (req, res) => {
  res.json(await svc.recommendationsFor(req.user, { limit: req.query.limit }));
}));
router.put('/recommendations/:jobId/feedback', validate({ body: z.object({ value: z.enum(['up', 'down']).nullable() }).strict() }), asyncHandler(async (req, res) => {
  res.json({ feedback: await svc.setFeedback(req.user, req.params.jobId, req.body.value) });
}));

router.get('/career', validate({ query: z.object({ whatIf: z.string().max(400).optional() }) }), asyncHandler(async (req, res) => {
  const whatIf = (req.query.whatIf || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);
  res.json(await svc.careerFor(req.user, whatIf));
}));

router.post('/match-lab/external', validate({ body: z.object({ text: z.string().trim().min(40, 'Paste the whole job description (at least a few lines).').max(20000) }).strict() }), asyncHandler(async (req, res) => {
  res.json(await svc.matchExternal(req.user, req.body.text));
}));

router.get('/dashboard', asyncHandler(async (req, res) => {
  res.json(await svc.dashboardFor(req.user));
}));

export default router;
