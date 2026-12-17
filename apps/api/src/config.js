// Validated environment configuration. The process exits early with a clear message if anything is wrong.
import 'dotenv/config';
import { z } from 'zod';

// On Render, each web service gets its public address in RENDER_EXTERNAL_URL; the web app is served by this same
// service there, so it is also the app's URL and the only allowed origin unless they are set explicitly.
const env = { ...process.env };
if (env.RENDER_EXTERNAL_URL) {
  env.APP_URL ||= env.RENDER_EXTERNAL_URL;
  env.CORS_ORIGIN ||= env.RENDER_EXTERNAL_URL;
}
// MAIL_FROM may be just an address (you@gmail.com); it then gets the app's name: HireMind AI <you@gmail.com>.
if (env.MAIL_FROM && /^[^\s<>@]+@[^\s<>@]+$/.test(env.MAIL_FROM.trim())) env.MAIL_FROM = `HireMind AI <${env.MAIL_FROM.trim()}>`;

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default('mongodb://localhost:27017/hiremind'),
  // 127.0.0.1, not localhost: Node may resolve localhost to IPv6 (::1) while uvicorn listens on IPv4 only.
  AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  AI_SERVICE_KEY: z.string().default('dev-internal-key'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Time zone for calendar dates shown to users (job posted, applied on, uploaded)
  APP_TIMEZONE: z.string().default('Asia/Karachi'),
  // Public URL of the web app, used in email links
  APP_URL: z.string().url().default('http://localhost:5173'),
  // Auth — CHANGE BOTH SECRETS in production (32+ random characters)
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-me'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-me'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(7),
  // Email: "log" prints emails (with their links) to the API console; "smtp" sends them (Mailpit in Docker)
  MAIL_DRIVER: z.enum(['log', 'smtp', 'memory']).default('log'),
  MAIL_FROM: z.string().default('HireMind AI <no-reply@hiremind.local>'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  // File storage: "local" keeps files on disk (dev); "s3" uses S3 or MinIO; "db" keeps them in MongoDB (GridFS),
  // for hosts without a persistent disk (Render's free plan)
  STORAGE_DRIVER: z.enum(['local', 's3', 'db']).default('local'),
  STORAGE_DIR: z.string().default('./uploads'),
  FILE_URL_SECRET: z.string().min(16).default('dev-file-url-secret-change-me'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('hiremind'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  // Background jobs. With REDIS_URL, queues use BullMQ (Redis) and a separate worker process may run them;
  // without it, an in-process queue with the same retries is used (fine for local development).
  REDIS_URL: z.string().optional(),
  RUN_WORKER: z.enum(['true', 'false']).default('true'), // run queue workers inside the API process
  QUEUE_BACKOFF_MS: z.coerce.number().default(2000),
  PARSE_TIMEOUT_MS: z.coerce.number().default(120000),
  // Optional bearer token for scraping GET /api/metrics (Prometheus). Admin access tokens work too.
  METRICS_TOKEN: z.string().optional().transform((v) => v || undefined).refine((v) => !v || v.length >= 16, 'METRICS_TOKEN must be at least 16 characters'),
  // How many reverse proxies sit in front of the API (Express "trust proxy"): 1 behind Caddy/nginx; Render uses more.
  TRUST_PROXY: z.string().regex(/^(\d+|true|false)$/).default('1').transform((v) => (v === 'true' ? true : v === 'false' ? false : Number(v))),
  // Folder with the built web app (apps/web/dist). When set, the API serves it too, so one service is the whole site.
  WEB_DIST: z.string().optional(),
  // Ping the AI service every N minutes while the API runs (0 = off). Keeps a sleeping free-tier AI service awake
  // while people are using the site.
  AI_KEEPALIVE_MINUTES: z.coerce.number().min(0).default(0),
  // Creates the first super admin with this email on start-up if there is none (see src/lib/bootstrapAdmin.js)
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional().or(z.literal('').transform(() => undefined)),
  // Test-only helper routes (/api/dev/*): never enable in production
  ENABLE_DEV_ROUTES: z.enum(['true', 'false']).default('false'),
});

const parsed = schema.safeParse(env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const config = parsed.data;
export const isTest = config.NODE_ENV === 'test';
export const isProd = config.NODE_ENV === 'production';
if (isProd && [config.JWT_ACCESS_SECRET, config.JWT_REFRESH_SECRET, config.FILE_URL_SECRET].some((v) => v.startsWith('dev-'))) {
  console.error('Refusing to start: set JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and FILE_URL_SECRET for production.');
  process.exit(1);
}
