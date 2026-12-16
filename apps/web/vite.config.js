import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// /api is proxied to the API (including the Socket.IO websocket). Closed sockets are normal when a tab closes; don't log them.
const apiProxy = { '/api': { target: process.env.API_URL || 'http://localhost:4000', changeOrigin: true, ws: true, configure: (proxy) => proxy.on('error', () => {}) } };

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  server: {
    port: 5173,
    // In development the API runs on :4000; the browser only ever talks to /api on the web origin.
    proxy: apiProxy,
  },
  preview: { proxy: apiProxy },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 600,
    // Panels are lazy-loaded (src/App.jsx), so Rollup splits shared code itself. Hand-written manualChunks broke React's
    // load order ("Cannot read properties of undefined (reading 'useState')"), so there are none.
  },
  // Default to Node; component tests opt into a browser DOM with a `// @vitest-environment jsdom` comment.
  test: { environment: 'node', include: ['src/**/*.test.{js,jsx}'] },
}));
