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
// Background jobs run here unless a separate worker process handles them (RUN_WORKER=false, see src/worker.js).
if (config.RUN_WORKER === 'true') Promise.all([startResumeWorker(), startRescoreWorker(), startEvaluationWorker(), startDigestScheduler(), startRediscoveryWorker(), startReminderScheduler(), startModerationWorker(), startAnomalyScheduler(), startReportScheduler()]).catch((err) => logger.error({ err: err.message }, 'Worker failed to start'));

// The API starts even if MongoDB is down, so /api/health can report it; it keeps retrying in the background.
connectDb()
  .then(() => ensureBootstrapAdmin().catch((err) => logger.error({ err: err.message }, 'Could not create the first super admin')))
  .catch((err) => logger.error({ err: err.message }, 'MongoDB connection failed — check MONGODB_URI'));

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
  clearInterval(keepAlive);
  closeRealtime();
  await closeQueues().catch(() => {});
  server.close();
  await disconnectDb().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
