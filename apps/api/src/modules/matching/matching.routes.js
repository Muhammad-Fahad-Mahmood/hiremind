import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { StudentProfile, User } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { AppError } from '../../lib/errors.js';
import { Company } from '../../models/index.js';
import { matchesForStudent } from './matching.service.js';
import { toCandidate } from '../profiles/profiles.routes.js';

// Student match scores: POST /api/me/matches
export const meMatches = Router();
meMatches.post('/matches', authenticate, authorize('job.apply'), validate({ body: z.object({ jobIds: z.array(z.string().max(40)).max(500).optional() }).strict() }), asyncHandler(async (req, res) => {
  const { profile, matches } = await matchesForStudent(req.user, req.body.jobIds);
  res.json({ profileId: profile ? req.user.seedKey || String(profile._id) : null, profileVersion: profile?.profileVersion ?? null, matches });
}));

// Job description AI for recruiters: /api/ai/jd/*
export const aiRoutes = Router();
aiRoutes.use(authenticate, authorize('job.create'));

const proxy = (path, timeoutMs = 60000) => asyncHandler(async (req, res) => {
  try {
    res.json(await aiClient.call(path, { method: 'POST', body: req.body, timeoutMs, requestId: req.id }));
  } catch (err) {
    if (err.status === 422) throw new AppError(400, 'BAD_REQUEST', 'Check the text you entered and try again.');
    throw new AppError(503, 'AI_UNAVAILABLE', 'The AI service isn’t available right now. You can still write and publish the job by hand.');
  }
});

const str = (max) => z.string().max(max);
aiRoutes.post('/jd/parse', validate({ body: z.object({ text: str(20000).min(20, 'Paste the full job description (at least a few lines).'), title: str(160).optional() }).strict() }), proxy('/v1/jd/parse'));
aiRoutes.post('/jd/generate', validate({ body: z.object({ title: str(160).min(3), seniority: str(40).optional(), notes: str(3000).optional() }).strict() }), asyncHandler(async (req, res, next) => {
  const company = await Company.findById(req.user.companyId).select('name');
  req.body = { ...req.body, company: company?.name || 'Our company' };
  return proxy('/v1/jd/generate')(req, res, next);
}));
aiRoutes.post('/jd/check', validate({ body: z.object({ title: str(160).optional(), summary: str(6000).optional(), responsibilities: z.array(str(400)).max(30).optional(), mustHave: z.array(str(60)).max(30).optional(), salaryMin: z.number().optional() }).strict() }), proxy('/v1/jd/check', 8000));

// Talent pool preview: how many consenting students on HireMind would match these requirements (counts only).
aiRoutes.post('/jd/pool', validate({ body: z.object({
  requirements: z.object({ mustHave: z.array(str(60)).max(30), niceToHave: z.array(str(60)).max(30), minYears: z.number().min(0).max(40), educationLevel: str(40).optional(), educationFields: z.array(str(80)).max(20).optional() }),
  weights: z.record(z.string(), z.number()).optional(), focus: z.array(str(40)).max(10).optional(), type: str(40).optional(), seniority: str(40).optional(), workMode: str(20).optional(), location: str(80).optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const users = await User.find({ role: 'student', status: 'active', 'consent.talentPool': true }).select('_id name email consent seedKey phone').limit(2000);
  const profiles = await StudentProfile.find({ userId: { $in: users.map((u) => u._id) } });
  const U = new Map(users.map((u) => [String(u._id), u]));
  const candidates = profiles.map((p) => toCandidate(p, U.get(String(p.userId))));
  const job = { id: 'draft', title: '', ...req.body, requirements: { educationFields: [], educationLevel: 'Bachelor', ...req.body.requirements } };
  let results;
  try {
    ({ results } = await aiClient.call('/v1/match/batch', { method: 'POST', body: { candidates, jobs: [job] }, timeoutMs: 15000 }));
  } catch {
    throw new AppError(503, 'AI_UNAVAILABLE', 'The AI service isn’t available right now.');
  }
  const totals = results.map((r) => r.match.total);
  res.json({ strong: totals.filter((t) => t >= 80).length, possible: totals.filter((t) => t >= 65 && t < 80).length, total: totals.length });
}));
