// Fails if any demo/seed record made it into the web build (Phase 10 "no mock data left in the build").
// Run after `vite build`: node scripts/check-no-mock.mjs
//
// 1. No source file imports the seed data (it lives in apps/api/src/scripts/seed-data, for the database only).
// 2. The built bundle contains none of the seed records' identifying strings: candidate e-mails and names, company
//    names and website domains, recruiter names, and the prototype's record ids (cand-001, job-101, comp-001, app-1001).
// The sign-in page's three demo-account shortcuts (shown only with VITE_SHOW_DEMO_ACCOUNTS) are the one allowed use.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const seedDir = join(web, '..', 'api', 'src', 'scripts', 'seed-data');
const { candidates } = await import(join(seedDir, 'candidates.js'));
const { companies } = await import(join(seedDir, 'companies.js'));
const { jobs } = await import(join(seedDir, 'jobs.js'));
const { applications, team } = await import(join(seedDir, 'activity.js'));

const ALLOWED = new Set(['ayesha.khan@mail.example.com', 'bilal.ahmed@nexora.example.com', 'sana.mirza@hiremind.example.com', 'Ayesha Khan', 'Bilal Ahmed', 'Sana Mirza']);
const markers = [...new Set([
  ...candidates.flatMap((c) => [c.email, c.name, c.id]),
  ...companies.flatMap((c) => [c.name, c.website, c.id]),
  ...jobs.map((j) => j.id),
  ...applications.map((a) => a.id),
  ...team.flatMap((m) => [m.email, m.name]),
].filter((m) => m && m.length >= 6 && !ALLOWED.has(m)))];

const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const problems = [];

for (const file of walk(join(web, 'src')).filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f))) {
  if (/seed-data|\/data\/(candidates|companies|jobs|activity|admin|analytics|studentAI)/.test(readFileSync(file, 'utf8'))) problems.push(`${file.replace(web, 'apps/web')} imports seed data`);
}

let bundle = '';
try { bundle = walk(join(web, 'dist')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8')).join('\n'); } catch {
  console.error('No dist/ folder: run `npm run build` first.'); process.exit(2);
}
for (const a of ALLOWED) bundle = bundle.split(a).join(''); // the allowed demo shortcuts don't count
for (const m of markers) if (bundle.includes(m)) problems.push(`bundle contains seed record "${m}"`);

if (problems.length) {
  console.error(`Mock/seed data found in the web build (${problems.length}):\n  ${problems.slice(0, 40).join('\n  ')}`);
  process.exit(1);
}
console.log(`OK: no seed data in the web build (${markers.length} identifying strings checked).`);
