// Background worker entry point. BullMQ queues (resume parsing, ranking, digests) are added from Phase 4.
import { logger } from './lib/logger.js';
logger.info('Worker started — no queues registered yet (Phase 4 adds parse-resume).');
setInterval(() => {}, 1 << 30);
