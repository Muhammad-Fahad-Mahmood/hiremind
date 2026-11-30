import { Router } from 'express';
import { readFileSync } from 'node:fs';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { dbStatus } from '../../db.js';
import { aiClient } from '../../lib/aiClient.js';

const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url)));
const router = Router();

/** GET /api/health — liveness plus dependency status (used by the web status bar and uptime checks). */
router.get('/health', asyncHandler(async (_req, res) => {
  const [ai] = await Promise.all([aiClient.health()]);
  res.json({ status: 'ok', version: pkg.version, uptimeSeconds: Math.round(process.uptime()), db: dbStatus(), ai });
}));

export default router;
