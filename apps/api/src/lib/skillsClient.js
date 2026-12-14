// Normalizes skills through the AI service taxonomy (C3). If the AI service is down, skills are kept as typed
// (trimmed, de-duplicated) so profile edits never fail because of AI availability.
import { aiClient } from './aiClient.js';
import { UnmappedSkill } from '../models/UnmappedSkill.js';
import { logger } from './logger.js';
import { SkillAlias } from '../models/Ops.js';

// Admin decisions from the taxonomy review queue (AI operations), applied before the AI service is asked.
let aliasCache = null;
export const clearAliasCache = () => { aliasCache = null; };
async function aliases() {
  if (!aliasCache || Date.now() - aliasCache.at > 60_000) aliasCache = { at: Date.now(), map: new Map((await SkillAlias.find({}).lean()).map((a) => [a.raw, a])) };
  return aliasCache.map;
}

export async function normalizeSkills(raw, requestId) {
  const input = [...new Set(raw.map((s) => s.trim()).filter(Boolean))].slice(0, 200);
  if (!input.length) return { skills: [], results: [], available: true };
  try {
    const map = await aliases().catch(() => new Map());
    const decided = input.map((s) => map.get(s.toLowerCase()));
    const ask = input.filter((_, i) => !decided[i] || decided[i].kind === 'alias').map((s) => { const d = map.get(s.toLowerCase()); return d ? d.canonical : s; });
    const { results: asked } = ask.length ? await aiClient.call('/v1/skills/normalize', { method: 'POST', body: { skills: ask }, requestId, timeoutMs: 4000 }) : { results: [] };
    let k = 0;
    const results = input.map((s, i) => {
      const d = decided[i];
      if (d?.kind === 'new') return { input: s, status: 'custom', canonical: d.canonical };
      const r = asked[k++];
      return d ? { ...r, input: s, status: r.status === 'unmapped' ? 'custom' : 'alias', canonical: r.canonical || d.canonical } : r;
    });
    const unmapped = results.filter((r) => r.status === 'unmapped').map((r) => r.input.trim());
    await Promise.all(unmapped.map((rawSkill) => UnmappedSkill.updateOne({ raw: rawSkill }, { $inc: { count: 1 }, $set: { lastSeenAt: new Date() } }, { upsert: true })));
    const skills = [...new Set(results.filter((r) => r.status !== 'empty').map((r) => r.canonical || r.input.trim()))];
    return { skills, results, available: true };
  } catch (err) {
    logger.warn({ err: err.message }, 'Skill normalization unavailable; keeping skills as typed');
    return { skills: input, results: input.map((s) => ({ input: s, status: 'unavailable', canonical: null })), available: false };
  }
}
