// Normalizes skills through the AI service taxonomy (C3). If the AI service is down, skills are kept as typed
// (trimmed, de-duplicated) so profile edits never fail because of AI availability.
import { aiClient } from './aiClient.js';
import { UnmappedSkill } from '../models/UnmappedSkill.js';
import { logger } from './logger.js';

export async function normalizeSkills(raw, requestId) {
  const input = [...new Set(raw.map((s) => s.trim()).filter(Boolean))].slice(0, 200);
  if (!input.length) return { skills: [], results: [], available: true };
  try {
    const { results } = await aiClient.call('/v1/skills/normalize', { method: 'POST', body: { skills: input }, requestId, timeoutMs: 4000 });
    const unmapped = results.filter((r) => r.status === 'unmapped').map((r) => r.input.trim());
    await Promise.all(unmapped.map((rawSkill) => UnmappedSkill.updateOne({ raw: rawSkill }, { $inc: { count: 1 }, $set: { lastSeenAt: new Date() } }, { upsert: true })));
    const skills = [...new Set(results.filter((r) => r.status !== 'empty').map((r) => r.canonical || r.input.trim()))];
    return { skills, results, available: true };
  } catch (err) {
    logger.warn({ err: err.message }, 'Skill normalization unavailable; keeping skills as typed');
    return { skills: input, results: input.map((s) => ({ input: s, status: 'unavailable', canonical: null })), available: false };
  }
}
