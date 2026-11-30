import { createApp } from './app.js';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { logger } from './lib/logger.js';
import { attachRealtime, closeRealtime } from './lib/realtime.js';

const app = createApp();
const server = app.listen(config.PORT, () => logger.info(`API listening on http://localhost:${config.PORT}`));
attachRealtime(server);

// The API starts even if MongoDB is down, so /api/health can report it; it keeps retrying in the background.
connectDb().catch((err) => logger.error({ err: err.message }, 'MongoDB connection failed — check MONGODB_URI'));

const shutdown = async (signal) => {
  logger.info({ signal }, 'Shutting down');
  closeRealtime();
  server.close();
  await disconnectDb().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
