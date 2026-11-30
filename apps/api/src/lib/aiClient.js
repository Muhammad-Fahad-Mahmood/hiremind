// The only module that talks to the Python AI service. Every call has a timeout and the internal key.
import { config } from '../config.js';

// Turns low-level fetch failures ("fetch failed") into errors that say what happened and what to check.
function connectionError(e, timeoutMs) {
  const timedOut = e.name === 'AbortError' || e.name === 'TimeoutError';
  const err = new Error(timedOut
    ? `AI service at ${config.AI_SERVICE_URL} didn't answer within ${Math.round(timeoutMs / 1000)} s`
    : `AI service unreachable at ${config.AI_SERVICE_URL} (${e.cause?.code || e.message}). Is it running? Open ${config.AI_SERVICE_URL}/health to check.`);
  err.code = timedOut ? 'AI_TIMEOUT' : 'AI_UNREACHABLE';
  return err;
}

async function call(path, { method = 'GET', body, timeoutMs = 3000, requestId } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res;
    try {
      res = await fetch(`${config.AI_SERVICE_URL}${path}`, {
        method, signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'X-Internal-Key': config.AI_SERVICE_KEY, ...(requestId ? { 'X-Request-Id': requestId } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { throw connectionError(e, timeoutMs); }
    let data;
    try { data = await res.json(); } catch (e) {
      if (e.name === 'AbortError') throw connectionError(e, timeoutMs);
      data = null;
    }
    if (!res.ok) {
      const err = new Error(data?.detail?.message || `AI service responded ${res.status}`);
      err.status = res.status; err.code = data?.detail?.code;
      throw err;
    }
    return data;
  } finally { clearTimeout(t); }
}

export const aiClient = {
  async health() {
    try { const r = await call('/health', { timeoutMs: 1500 }); return r.status === 'ok' ? 'up' : 'down'; } catch { return 'down'; }
  },
  call,
};
