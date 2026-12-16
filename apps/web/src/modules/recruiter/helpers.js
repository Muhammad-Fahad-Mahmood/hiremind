import { useMemo } from 'react';
import { useApp } from '../../store/AppStore';
import { evaluate } from '../../lib/aiText';

export const RECRUITER = { name: 'Bilal Ahmed', title: 'Talent Acquisition Lead', companyId: 'comp-001' };

// Applicants for the recruiter's company (optionally one job), each with AI evaluation attached.
export function useApplicants(jobId) {
  const { applications, jobs, candidates, myCompanyId, matchesRev } = useApp();
  return useMemo(() => applications
    .filter((a) => (jobId ? a.jobId === jobId : jobs.find((j) => j.id === a.jobId)?.companyId === myCompanyId))
    .filter((a) => candidates.some((c) => c.id === a.candidateId))
    .map((a) => {
      const job = jobs.find((j) => j.id === a.jobId);
      const cand = candidates.find((c) => c.id === a.candidateId);
      return { app: a, job, cand, ev: evaluate(cand, job) };
    })
     
    .sort((x, y) => y.ev.match.total - x.ev.match.total), [applications, jobs, candidates, jobId, myCompanyId, matchesRev]);
}

export const useMyJobs = () => {
  const { jobs, myCompanyId } = useApp();
  return jobs.filter((j) => j.companyId === myCompanyId);
};
