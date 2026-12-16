// Regenerates the matching reference fixture from the web app's JS engine (all seeded candidate × job pairs,
// clock pinned to 2026-11-30). Run from the repo root: node services/ai/scripts/gen_match_fixtures.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RealDate = Date;
const fixed = new RealDate('2026-11-30T12:00:00+05:00').getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };

const root = new URL('../../../', import.meta.url);
const { computeMatch } = await import(new URL('apps/web/src/lib/matching.js', root));
const { candidates } = await import(new URL('apps/api/src/scripts/seed-data/candidates.js', root));
const { jobs } = await import(new URL('apps/api/src/scripts/seed-data/jobs.js', root));
const out = {};
for (const c of candidates) for (const j of jobs) {
  const m = computeMatch(c, j);
  out[`${c.id}|${j.id}`] = { total: m.total, tier: m.tier, cap: m.cap, years: m.years, overqualified: m.overqualified, locationOk: m.locationOk,
    components: Object.fromEntries(m.components.map((x) => [x.key, x.score])), skills: m.skills.map((s) => [s.skill, s.status, s.via, s.evidence?.where ?? null, s.credit]), missingMust: m.missingMust };
}
const file = fileURLToPath(new URL('services/ai/tests/fixtures/matching/js_engine_scores.json', root));
writeFileSync(file, `${JSON.stringify({ candidates, jobs, scores: out })}\n`);
console.log(`${Object.keys(out).length} pairs → ${file}`);
