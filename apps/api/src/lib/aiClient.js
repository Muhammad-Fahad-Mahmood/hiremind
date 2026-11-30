// The only module that talks to the Python AI service. Every call has a timeout and the internal key.
import { config } from '../config.js';

async function call(path, { method = 'GET', body, timeoutMs = 3000, requestId } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.AI_SERVICE_URL}${path}`, {
      method, signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Internal-Key': config.AI_SERVICE_KEY, ...(requestId ? { 'X-Request-Id': requestId } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const err = new Error(body?.detail?.message || `AI service responded ${res.status}`);
      err.status = res.status; err.code = body?.detail?.code;
      throw err;
    }
    return await res.json();
  } finally { clearTimeout(t); }
}

export const aiClient = {
  async health() {
    try { const r = await call('/health', { timeoutMs: 1500 }); return r.status === 'ok' ? 'up' : 'down'; } catch { return 'down'; }
  },
  call,
};
