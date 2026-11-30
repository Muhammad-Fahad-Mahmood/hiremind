// Builds the Express app. Kept separate from server.js so tests can use it without opening a port.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { readFileSync } from 'node:fs';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { requestId } from './middleware/requestId.js';
import { notFoundHandler, errorHandler } from './middleware/errors.js';
import systemRoutes from './modules/system/system.routes.js';

const openapi = JSON.parse(readFileSync(new URL('../../../packages/contracts/openapi.json', import.meta.url)));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => req.id, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/openapi.json', (_req, res) => res.json(openapi));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  app.use('/api', systemRoutes);
  // Phase 2+: app.use('/api/auth', authRoutes); app.use('/api/jobs', jobRoutes); ...

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
