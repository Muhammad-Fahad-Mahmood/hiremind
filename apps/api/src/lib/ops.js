// In-process operational data for System activity and /api/metrics: request latency and status counts (rolling hour),
// and a ring buffer of notable events (warnings and errors from queues, the AI service, email, schedulers).
const WINDOW_MS = 60 * 60 * 1000;
const MAX = 20_000;
const requests = []; // { at, ms, status }
const events = []; // { at, level, service, text }
export const startedAt = Date.now();
export const counters = { requests: 0, s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0, aiCalls: 0, aiFailures: 0, emails: 0, emailFailures: 0 };

export function recordRequest(ms, status) {
  counters.requests += 1;
  counters[`s${Math.floor(status / 100)}xx`] = (counters[`s${Math.floor(status / 100)}xx`] || 0) + 1;
  requests.push({ at: Date.now(), ms, status });
  if (requests.length > MAX) requests.splice(0, requests.length - MAX);
}

export function recordEvent(level, service, text) {
  events.push({ at: new Date().toISOString(), level, service, text: String(text).slice(0, 300) });
  if (events.length > 500) events.shift();
}

const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.round((p / 100) * (s.length - 1)))]); };

export function requestStats() {
  const cutoff = Date.now() - WINDOW_MS;
  const recent = requests.filter((r) => r.at >= cutoff);
  const ms = recent.map((r) => r.ms);
  return { windowMinutes: 60, count: recent.length, errors: recent.filter((r) => r.status >= 500).length, p50Ms: pct(ms, 50), p95Ms: pct(ms, 95) };
}
export const recentEvents = (limit = 100) => events.slice(-limit).reverse();

// Express middleware: times every /api request.
export const timing = (req, res, next) => {
  const t = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.originalUrl.startsWith('/api/health')) return;
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    recordRequest(ms, res.statusCode);
    if (res.statusCode >= 500) recordEvent('error', 'api', `${req.method} ${req.originalUrl.split('?')[0]} → ${res.statusCode}`);
  });
  next();
};
