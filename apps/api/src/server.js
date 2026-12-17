import { createApp } from './app.js';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { logger } from './lib/logger.js';
import { attachRealtime, closeRealtime } from './lib/realtime.js';
import { startResumeWorker } from './modules/resumes/resumes.service.js';
import { startRescoreWorker } from './modules/matching/matching.service.js';
import { startEvaluationWorker } from './modules/recruiting/evaluations.service.js';
import { startDigestScheduler } from './modules/student-ai/student-ai.service.js';
import { startRediscoveryWorker } from './modules/hiring/hiring.service.js';
import { startReminderScheduler } from './modules/hiring/hiring.routes.js';
import { startModerationWorker, startAnomalyScheduler } from './modules/trust/trust.service.js';
import { startReportScheduler } from './modules/analytics/analytics.routes.js';
import { closeQueues } from './lib/queue.js';
import { aiClient } from './lib/aiClient.js';
import { ensureBootstrapAdmin } from './lib/bootstrapAdmin.js';

const app = createApp();
const server = app.listen(config.PORT, () => logger.info(`API listening on http://localhost:${config.PORT}`));
attachRealtime(server);

// The API starts even if MongoDB is down, so /api/health can report it.
// Mongoose doesn't retry a failed first connection by itself, so keep trying until the database is reachable
// (e.g. Atlas Network Access was still being applied, or MONGODB_URI was fixed and the cluster woke up).
const DB_RETRY_MS = 15_000;
let stopping = false;
async function connectWithRetry() {
  for (let attempt = 1; !stopping; attempt += 1) {
    try { await connectDb(); return true; } catch (err) {
      logger.error({ err: err.message, attempt }, `MongoDB connection failed — check MONGODB_URI and Atlas Network Access. Retrying in ${DB_RETRY_MS / 1000} s`);
      await disconnectDb().catch(() => {});
      await new Promise((r) => { setTimeout(r, DB_RETRY_MS).unref(); });
    }
  }
  return false;
}
// Background jobs run here (once the database is reachable; some read it as they start) unless a separate worker
// process handles them (RUN_WORKER=false, see src/worker.js).
const startWorkers = () => Promise.all([startResumeWorker(), startRescoreWorker(), startEvaluationWorker(), startDigestScheduler(), startRediscoveryWorker(), startReminderScheduler(), startModerationWorker(), startAnomalyScheduler(), startReportScheduler()]).catch((err) => logger.error({ err: err.message }, 'Worker failed to start'));
connectWithRetry().then((ok) => {
  if (!ok) return;
  if (config.RUN_WORKER === 'true') startWorkers();
  ensureBootstrapAdmin().catch((err) => logger.error({ err: err.message }, 'Could not create the first super admin'));
});

// Free hosting plans put an idle AI service to sleep. A ping now (as the API itself wakes up) and every few minutes
// keeps it awake while the API is in use, so the first CV upload doesn't wait for it to start.
let keepAlive = null;
if (config.AI_KEEPALIVE_MINUTES > 0) {
  aiClient.health();
  keepAlive = setInterval(() => aiClient.health(), config.AI_KEEPALIVE_MINUTES * 60 * 1000);
  keepAlive.unref();
}

const shutdown = async (signal) => {
  logger.info({ signal }, 'Shutting down');
  stopping = true;
  clearInterval(keepAlive);
  closeRealtime();
  await closeQueues().catch(() => {});
  server.close();
  await disconnectDb().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
