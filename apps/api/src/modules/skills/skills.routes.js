import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import { normalizeSkills } from '../../lib/skillsClient.js';
import { aiClient } from '../../lib/aiClient.js';

const router = Router();
router.use(authenticate);

router.post('/normalize', validate({ body: z.object({ skills: z.array(z.string().max(60)).min(1).max(50) }) }), asyncHandler(async (req, res) => {
  const r = await normalizeSkills(req.body.skills, req.id);
  res.json({ available: r.available, results: r.results });
}));

router.get('/search', validate({ query: z.object({ q: z.string().trim().min(1).max(60) }) }), asyncHandler(async (req, res) => {
  try {
    res.json(await aiClient.call(`/v1/skills/search?q=${encodeURIComponent(req.query.q)}&limit=10`, { requestId: req.id }));
  } catch { res.json({ results: [] }); }
}));

export default router;
