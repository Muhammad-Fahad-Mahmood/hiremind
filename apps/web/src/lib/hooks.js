import { useMemo } from 'react';
import { useApp } from '../store/AppStore';
import { matchCandidateToJob } from './matching';
import { companyOf } from './lookup';

// All open jobs scored for the logged-in student (recommendation retrieval + re-rank, C7).
export function useStudentMatches() {
  const { me, jobs, matchesRev } = useApp();
  // matchesRev: re-score when server scores arrive (matchCandidateToJob returns the server's score when it has one)
   
  return useMemo(() => jobs.filter((j) => j.status === 'Open').map((job) => ({ job, company: companyOf(job), match: matchCandidateToJob(me, job) })).sort((a, b) => b.match.total - a.match.total), [me, jobs, matchesRev]);
}

// Skill gap analysis: which missing skills would unlock the most near-miss jobs.
export function useSkillGaps() {
  const list = useStudentMatches();
  return useMemo(() => {
    const counts = {};
    list.filter((x) => x.match.total >= 45 && x.match.total < 85).forEach(({ job, match }) => {
      match.skills.filter((s) => s.status === 'missing').forEach((s) => {
        counts[s.skill] = counts[s.skill] || { skill: s.skill, jobs: [], must: 0 };
        counts[s.skill].jobs.push(job);
        if (s.must) counts[s.skill].must += 1;
      });
    });
    return Object.values(counts).sort((a, b) => b.must * 2 + b.jobs.length - (a.must * 2 + a.jobs.length));
  }, [list]);
}
