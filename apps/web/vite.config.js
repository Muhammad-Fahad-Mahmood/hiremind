import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  server: {
    port: 5173,
    // In development the API runs on :4000; the browser only ever talks to /api on the web origin.
    proxy: { '/api': { target: process.env.API_URL || 'http://localhost:4000', changeOrigin: true } },
  },
  preview: { proxy: { '/api': { target: process.env.API_URL || 'http://localhost:4000', changeOrigin: true } } },
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 },
  // Default to Node; component tests opt into a browser DOM with a `// @vitest-environment jsdom` comment.
  test: { environment: 'node', include: ['src/**/*.test.{js,jsx}'] },
}));
