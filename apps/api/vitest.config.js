import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', env: { NODE_ENV: 'test', MAIL_DRIVER: 'memory', STORAGE_DIR: '/tmp/hiremind-test-uploads', AI_SERVICE_URL: 'http://127.0.0.1:59999', QUEUE_BACKOFF_MS: '5' }, testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: false },
});
