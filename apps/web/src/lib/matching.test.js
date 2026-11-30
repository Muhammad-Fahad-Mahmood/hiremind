import { describe, it, expect, vi } from 'vitest';

// Experience counts up to today, so pin the clock to the date the reference numbers were written for.
vi.hoisted(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-30T12:00:00')); });
import { matchCandidateToJob, yearsOfExperience, skillStatus } from './matching.js';
import { candidates } from '../data/candidates.js';
import { jobs } from '../data/jobs.js';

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
  // Known weaknesses, to fix when the engine moves to the AI service in Phase 5:
  it.todo('a candidate missing half the must-have skills should never reach the Possible tier (Sara Malik scores 65 today)');
  it.todo('an overqualified match should not land in the Strong tier (Ayesha vs the internship scores 85 today)');
});
