// Separate background worker (Docker "worker" service). Needs REDIS_URL so jobs are shared with the API through
// BullMQ; progress events reach the browser via Redis pub/sub and the API's socket server.
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { logger } from './lib/logger.js';
import { startResumeWorker } from './modules/resumes/resumes.service.js';
import { startRescoreWorker } from './modules/matching/matching.service.js';
import { startEvaluationWorker } from './modules/recruiting/evaluations.service.js';
import { startDigestScheduler } from './modules/student-ai/student-ai.service.js';
import { startRediscoveryWorker } from './modules/hiring/hiring.service.js';
import { startReminderScheduler } from './modules/hiring/hiring.routes.js';
import { closeQueues } from './lib/queue.js';
import { startModerationWorker, startAnomalyScheduler } from './modules/trust/trust.service.js';
import { startReportScheduler } from './modules/analytics/analytics.routes.js';

if (!config.REDIS_URL) {
  logger.error('The separate worker needs REDIS_URL. Without Redis, the API runs jobs itself (RUN_WORKER=true).');
  process.exit(1);
}
await connectDb();
await startResumeWorker();
await startRescoreWorker();
await startEvaluationWorker();
startDigestScheduler();
await startRediscoveryWorker();
startReminderScheduler();
await startModerationWorker();
startAnomalyScheduler();
startReportScheduler();
logger.info('Worker running: parse-resume, rescore, evaluate');

const shutdown = async () => { await closeQueues().catch(() => {}); await disconnectDb().catch(() => {}); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
