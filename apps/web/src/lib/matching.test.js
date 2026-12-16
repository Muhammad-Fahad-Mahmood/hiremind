import { describe, it, expect, vi } from 'vitest';

// Experience counts up to today, so pin the clock to the date the reference numbers were written for.
vi.hoisted(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-30T12:00:00')); });
import { matchCandidateToJob, yearsOfExperience, skillStatus } from './matching.js';
import { candidates } from '../../../api/src/scripts/seed-data/candidates.js';
import { jobs } from '../../../api/src/scripts/seed-data/jobs.js';

const cand = (id) => candidates.find((c) => c.id === id);
const job = (id) => jobs.find((j) => j.id === id);

// The formula here is the reference the AI service's /match/score must reproduce (Phase 5).
describe('explainable matching (reference implementation)', () => {
  it('is a weighted sum of five named components with evidence', () => {
    const m = matchCandidateToJob(cand('cand-001'), job('job-101'));
    expect(m.components.map((c) => c.key)).toEqual(['skills', 'semantic', 'experience', 'education', 'constraints']);
    expect(m.total).toBe(81);
    expect(m.skills.filter((s) => s.status !== 'missing').every((s) => s.evidence)).toBe(true);
  });
  it('ranks the strongest backend candidate above a candidate missing a must-have', () => {
    expect(matchCandidateToJob(cand('cand-002'), job('job-101')).total).toBeGreaterThan(matchCandidateToJob(cand('cand-001'), job('job-101')).total);
  });
  it('caps scores when must-have skills are missing', () => {
    for (const c of candidates) {
      const m = matchCandidateToJob(c, job('job-101'));
      if (m.missingMust.length === 1) expect(m.total).toBeLessThanOrEqual(84);
      if (m.missingMust.length >= 2) expect(m.total).toBeLessThanOrEqual(69);
    }
  });
  it('gives half credit for related skills', () => {
    expect(skillStatus('TypeScript', ['JavaScript'])).toMatchObject({ status: 'related', credit: 0.5 });
    expect(skillStatus('Docker', ['JavaScript'])).toMatchObject({ status: 'missing', credit: 0 });
  });
  it('counts internships at half weight', () => {
    expect(yearsOfExperience(cand('cand-001'))).toBe(1.5);
  });
  it('flags overqualification for internships', () => {
    expect(matchCandidateToJob(cand('cand-001'), job('job-207')).overqualified).toBe(true);
  });
  // The two weaknesses found in the prototype, fixed in Phase 5 (same rules in the AI service):
  it('a candidate missing half or more of the must-have skills never reaches the Possible tier', () => {
    for (const c of candidates) for (const j of jobs) {
      const m = matchCandidateToJob(c, j);
      if (j.requirements.mustHave.length && m.missingMust.length * 2 >= j.requirements.mustHave.length) expect(m.tier).toBe('Weak');
    }
  });
  it('an overqualified match never lands in the Strong tier', () => {
    const m = matchCandidateToJob(cand('cand-001'), job('job-207'));
    expect(m.overqualified).toBe(true);
    expect(m.total).toBe(79);
    expect(m.cap).toMatch(/overqualified/);
  });
  it('uses a score from the server when one is registered for the same profile and job versions', async () => {
    const { registerServerMatches, clearServerMatches } = await import('./matching.js');
    const c = { ...cand('cand-001'), profileVersion: 3 };
    const j = { ...job('job-101'), version: 2 };
    registerServerMatches([{ cand: c, job: j, match: { total: 42, tier: 'Weak', from: 'server' } }]);
    expect(matchCandidateToJob(c, j).from).toBe('server');
    expect(matchCandidateToJob({ ...c, profileVersion: 4 }, j).from).toBeUndefined(); // stale: profile changed
    clearServerMatches();
  });
});
