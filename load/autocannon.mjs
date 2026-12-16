// The same scenario as load/k6-smoke.js, with autocannon (npm), for machines without k6.
//   node load/autocannon.mjs [--base http://localhost:4000] [--seconds 30] [--connections 20] [--out file.json]
// Start the API with API_RATE_LIMIT=100000 first: every connection comes from one IP.
import autocannon from 'autocannon';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://localhost:4000');
const SECONDS = Number(arg('seconds', 30));
const CONNECTIONS = Number(arg('connections', 20));

async function login(email) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Demo@12345' }) });
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return (await r.json()).accessToken;
}

const student = await login('ayesha.khan@mail.example.com');
const recruiter = await login('bilal.ahmed@nexora.example.com');
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const SCENARIOS = [
  ['Student mix (dashboard, job search, applications, notifications)', 'read', [
    ['/api/me/dashboard', student], ['/api/jobs?q=developer&page=1', student], ['/api/me/applications', student], ['/api/notifications', student]]],
  ['Student job matches (AI-scored)', 'ai', [['/api/me/matches', student, 'POST', '{}']]],
  ['Recruiter mix (dashboard, jobs, applications)', 'read', [
    ['/api/recruiter/dashboard', recruiter], ['/api/companies/me/jobs', recruiter], ['/api/companies/me/applications', recruiter]]],
  ['Recruiter ranked applicants (AI-scored)', 'ai', [['/api/jobs/job-101/ranking', recruiter]]],
  ['Health check (baseline)', 'read', [['/api/health', null]]],
];

const results = [];
for (const [name, kind, reqs] of SCENARIOS) {
  const r = await autocannon({ url: BASE, connections: CONNECTIONS, duration: SECONDS,
    requests: reqs.map(([path, t, method = 'GET', body]) => ({ method, path, body, headers: { ...(t ? auth(t) : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) } })) });
  const row = { name, kind, requests: r.requests.total, rps: Math.round(r.requests.average), p50: r.latency.p50, p90: r.latency.p90,
    p97_5: r.latency.p97_5, p99: r.latency.p99, max: r.latency.max, errors: r.errors + r.timeouts, non2xx: r.non2xx };
  results.push(row);
  console.error(`${name}: ${row.rps} req/s, p50 ${row.p50} ms, p99 ${row.p99} ms, errors ${row.errors}, non-2xx ${row.non2xx}`);
}
const out = { at: new Date().toISOString(), base: BASE, seconds: SECONDS, connections: CONNECTIONS, node: process.version, results };
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out, null, 1));
console.log('| Scenario | Requests | Req/s | p50 ms | p90 ms | p97.5 ms | p99 ms | Errors | Non-2xx |\n|---|---|---|---|---|---|---|---|---|');
for (const r of results) console.log(`| ${r.name} | ${r.requests} | ${r.rps} | ${r.p50} | ${r.p90} | ${r.p97_5} | ${r.p99} | ${r.errors} | ${r.non2xx} |`);
// --check: fail if more than 1% of any scenario's requests errored or weren't 2xx (a broken scenario must not pass quietly)
const bad = results.filter((r) => (r.errors + r.non2xx) > 0.01 * Math.max(1, r.requests + r.errors));
if (process.argv.includes('--check') && bad.length) { console.error(`Failed: ${bad.map((r) => r.name).join('; ')}`); process.exit(1); }
