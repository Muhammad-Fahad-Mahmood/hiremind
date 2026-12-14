import { Router } from 'express';
import { readFileSync } from 'node:fs';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { dbStatus } from '../../db.js';
import { aiClient } from '../../lib/aiClient.js';
import { config } from '../../config.js';
import { counters, requestStats, startedAt } from '../../lib/ops.js';
import { queueStats } from '../../lib/queue.js';
import { settings } from '../../lib/settings.js';
import { authenticate } from '../../middleware/auth.js';
import { verifyAccessToken } from '../../lib/tokens.js';
import { can } from '../../lib/permissions.js';
import { User } from '../../models/index.js';
import { unauthorized, forbidden } from '../../lib/errors.js';

const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url)));
const router = Router();

/** GET /api/health — liveness plus dependency status (used by the web status bar and uptime checks). */
router.get('/health', asyncHandler(async (_req, res) => {
  const [ai] = await Promise.all([aiClient.health()]);
  res.json({ status: 'ok', version: pkg.version, uptimeSeconds: Math.round(process.uptime()), db: dbStatus(), ai });
}));

/** GET /api/config/public — feature flags the web app uses to hide turned-off features (signed-in users). */
router.get('/config/public', authenticate, (_req, res) => {
  res.json({ features: settings().features });
});

/**
 * GET /api/metrics — Prometheus text format. Allowed with `Authorization: Bearer <METRICS_TOKEN>` (for a scraper) or an
 * admin's access token. Counters are per API process since it started.
 */
router.get('/metrics', asyncHandler(async (req, res) => {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw unauthorized();
  if (!(config.METRICS_TOKEN && token === config.METRICS_TOKEN)) {
    let payload;
    try { payload = verifyAccessToken(token); } catch { throw unauthorized(); }
    const user = await User.findById(payload.sub);
    if (!user || !can(user, 'platform.config')) throw forbidden();
  }
  const r = requestStats();
  const q = await queueStats();
  const lines = [
    '# HELP hiremind_up 1 when the API process is running.', '# TYPE hiremind_up gauge', 'hiremind_up 1',
    '# TYPE hiremind_uptime_seconds gauge', `hiremind_uptime_seconds ${Math.round((Date.now() - startedAt) / 1000)}`,
    '# HELP hiremind_http_requests_total API requests by status class since start.', '# TYPE hiremind_http_requests_total counter',
    ...['2xx', '3xx', '4xx', '5xx'].map((c) => `hiremind_http_requests_total{status="${c}"} ${counters[`s${c}`] || 0}`),
    '# HELP hiremind_http_request_ms Request latency over the last hour.', '# TYPE hiremind_http_request_ms summary',
    `hiremind_http_request_ms{quantile="0.5"} ${r.p50Ms}`, `hiremind_http_request_ms{quantile="0.95"} ${r.p95Ms}`, `hiremind_http_request_ms_count ${r.count}`,
    '# TYPE hiremind_ai_calls_total counter', `hiremind_ai_calls_total ${counters.aiCalls}`, '# TYPE hiremind_ai_failures_total counter', `hiremind_ai_failures_total ${counters.aiFailures}`,
    '# TYPE hiremind_emails_total counter', `hiremind_emails_total ${counters.emails}`, '# TYPE hiremind_email_failures_total counter', `hiremind_email_failures_total ${counters.emailFailures}`,
    '# TYPE hiremind_db_up gauge', `hiremind_db_up ${dbStatus() === 'up' ? 1 : 0}`,
    '# TYPE hiremind_queue_waiting gauge', ...q.map((x) => `hiremind_queue_waiting{queue="${x.name}"} ${x.waiting ?? 0}`),
    '# TYPE hiremind_queue_failed gauge', ...q.map((x) => `hiremind_queue_failed{queue="${x.name}"} ${x.failed ?? 0}`),
  ];
  res.set('Content-Type', 'text/plain; version=0.0.4').send(`${lines.join('\n')}\n`);
}));

export default router;
