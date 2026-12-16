// The only module that talks to the Python AI service. Every call has a timeout and the internal key.
import { config } from '../config.js';
import { AiCall } from '../models/Ops.js';
import { counters, recordEvent } from './ops.js';

// Which product feature a path belongs to, for AI operations.
const SERVICES = [
  [/^\/v1\/parse/, 'Resume parsing'], [/^\/v1\/skills/, 'Skill normalizer'], [/^\/v1\/(match|embed)/, 'Matching'],
  [/^\/v1\/jd/, 'Job description AI'], [/^\/v1\/evaluate/, 'Candidate summaries'], [/^\/v1\/search/, 'Talent search'],
  [/^\/v1\/generate\/(interview-kit|message)/, 'Interview kits & drafts'],
  [/^\/v1\/(analyze|career|recommend|generate\/(rewrite|tailor))/, 'Student AI'],
  [/^\/v1\/risk/, 'Fraud & risk'], [/^\/v1\/tickets/, 'Ticket triage'], [/^\/v1\/(fairness|insights)/, 'Analytics AI'],
];
export const serviceFor = (path) => SERVICES.find(([rx]) => rx.test(path))?.[1] || 'Other';

// Never let logging slow a request down or fail it.
function logCall(path, started, res, err) {
  if (path === '/health' || path.startsWith('/v1/metrics') || path === '/v1/ping') return;
  const h = (k) => Number(res?.headers?.get?.(k) || 0);
  const ok = !err;
  counters.aiCalls += 1;
  if (!ok) { counters.aiFailures += 1; recordEvent('warn', 'ai', `${serviceFor(path)}: ${err.message}`); }
  AiCall.create({ service: serviceFor(path), path: path.split('?')[0], ms: Math.round(performance.now() - started), ok, status: res?.status || err?.status, code: err?.code,
    llmCalls: h('x-llm-calls'), tokensIn: h('x-llm-tokens-in'), tokensOut: h('x-llm-tokens-out'), costUsd: h('x-llm-cost-usd') }).catch(() => {});
}

// Turns low-level fetch failures ("fetch failed") into errors that say what happened and what to check.
function connectionError(e, timeoutMs) {
  const timedOut = e.name === 'AbortError' || e.name === 'TimeoutError';
  const err = new Error(timedOut
    ? `AI service at ${config.AI_SERVICE_URL} didn't answer within ${Math.round(timeoutMs / 1000)} s`
    : `AI service unreachable at ${config.AI_SERVICE_URL} (${e.cause?.code || e.message}). Is it running? Open ${config.AI_SERVICE_URL}/health to check.`);
  err.code = timedOut ? 'AI_TIMEOUT' : 'AI_UNREACHABLE';
  return err;
}

async function call(path, opts = {}) {
  const started = performance.now();
  let res;
  try {
    const out = await rawCall(path, opts, (r) => { res = r; });
    logCall(path, started, res, null);
    return out;
  } catch (err) {
    logCall(path, started, res, err);
    throw err;
  }
}

async function rawCall(path, { method = 'GET', body, timeoutMs = 3000, requestId } = {}, onResponse = () => {}) {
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
    onResponse(res);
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
