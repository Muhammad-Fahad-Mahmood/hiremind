import { defineConfig } from '@playwright/test';

// The suite needs the whole stack: web (preview build), API with dev routes, AI service and MongoDB.
// E2E_BACKEND=start (CI) makes Playwright start the API and AI service itself, after seeding the database at
// E2E_MONGODB_URI. Otherwise it expects them to be running already (npm run dev:all + npm run seed).
// CHROME_PATH lets the tests use an installed Chrome when Playwright browsers can't be downloaded.
const startBackend = process.env.E2E_BACKEND === 'start';
const py = process.env.PYTHON || 'python';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {},
  },
  webServer: [
    ...(startBackend ? [
      { command: `${py} -m uvicorn app.main:app --port 8000`, cwd: '../../services/ai', url: 'http://localhost:8000/health', timeout: 60_000, reuseExistingServer: true },
      {
        command: 'node src/scripts/seed.js && node src/server.js', cwd: '../api', url: 'http://localhost:4000/api/health', timeout: 120_000, reuseExistingServer: true,
        env: { MONGODB_URI: process.env.E2E_MONGODB_URI || 'mongodb://localhost:27017/hiremind_e2e', ENABLE_DEV_ROUTES: 'true', MAIL_DRIVER: 'memory', AUTH_RATE_LIMIT: '1000', API_RATE_LIMIT: '100000', STORAGE_DIR: '/tmp/hiremind-e2e-uploads', LOG_LEVEL: 'warn' },
      },
    ] : []),
    { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: true, timeout: 180_000 },
  ],
});
