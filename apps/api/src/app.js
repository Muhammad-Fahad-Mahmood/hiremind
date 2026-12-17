// Builds the Express app. Kept separate from server.js so tests can use it without opening a port.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { config, isProd } from './config.js';
import { logger } from './lib/logger.js';
import { requestId } from './middleware/requestId.js';
import { notFoundHandler, errorHandler } from './middleware/errors.js';
import systemRoutes from './modules/system/system.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import profileRoutes from './modules/profiles/profiles.routes.js';
import companyRoutes from './modules/companies/companies.routes.js';
import fileRoutes from './modules/files/files.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import skillRoutes from './modules/skills/skills.routes.js';
import jobRoutes from './modules/jobs/jobs.routes.js';
import companyJobRoutes from './modules/jobs/company-jobs.routes.js';
import applicationRoutes from './modules/applications/applications.routes.js';
import studentListRoutes from './modules/applications/me.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';
import resumeRoutes from './modules/resumes/resumes.routes.js';
import { meMatches, aiRoutes } from './modules/matching/matching.routes.js';
import { jobRanking, applicationExtras, companyPipeline, recruiterPrefs } from './modules/recruiting/recruiting.routes.js';
import studentAiRoutes from './modules/student-ai/student-ai.routes.js';
import { searchRoutes, studentInvitations, interviewRoutes, kitRoutes, messageRoutes, templateRoutes, recruiterDashboard } from './modules/hiring/hiring.routes.js';
import devRoutes from './modules/dev/dev.routes.js';
import { adminTrust, support } from './modules/trust/trust.routes.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { rejectOperators } from './middleware/sanitize.js';
import { settingsMiddleware } from './lib/settings.js';
import { timing } from './lib/ops.js';
import opsRoutes from './modules/admin/ops.routes.js';
import { analyticsRoutes, reportRoutes } from './modules/analytics/analytics.routes.js';

// The built React app (single-service hosting, e.g. Render). Hashed files under /assets are cached for a year;
// index.html is never cached, so a new deploy shows up on the next page load. The app uses hash routes, so every
// other non-API path also gets index.html (like nginx's try_files).
function serveWeb(app, dir) {
  const root = path.resolve(dir);
  const index = path.join(root, 'index.html');
  if (!existsSync(index)) { logger.warn({ dir: root }, 'WEB_DIST has no index.html; the web app is not served'); return; }
  const webHeaders = helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false });
  app.use(webHeaders, express.static(root, {
    index: false,
    setHeaders: (res, file) => res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'),
  }));
  app.get(/^(?!\/api(\/|$)).*/, webHeaders, (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(index); });
}

const openapi = JSON.parse(readFileSync(new URL('../../../packages/contracts/openapi.json', import.meta.url)));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'simple'); // ?a[b]=1 stays the string key "a[b]", never an object (operator injection)
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => req.id, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use('/api', helmet()); // the web app (WEB_DIST) gets its own headers below
  app.use(cors({ origin: config.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', rejectOperators);
  app.use('/api', timing, settingsMiddleware);

  app.get('/api/openapi.json', (_req, res) => res.json(openapi));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  app.use('/api', apiLimiter, systemRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/me', profileRoutes, studentListRoutes, meMatches, recruiterPrefs, studentInvitations, studentAiRoutes);
  app.use('/api/talent', searchRoutes);
  app.use('/api/interviews', interviewRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/recruiter', recruiterDashboard);
  app.use('/api/companies', companyJobRoutes, companyPipeline, templateRoutes, companyRoutes);
  app.use('/api/jobs', jobRanking, jobRoutes);
  app.use('/api/applications', applicationExtras, kitRoutes, applicationRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/resumes', resumeRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/files', fileRoutes);
  app.use('/api/skills', skillRoutes);
  app.use('/api/admin', adminTrust, opsRoutes, adminRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/support', support);
  if (config.ENABLE_DEV_ROUTES === 'true' && !isProd) app.use('/api/dev', devRoutes);
  if (config.WEB_DIST) serveWeb(app, config.WEB_DIST);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
