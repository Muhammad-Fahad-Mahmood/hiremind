// Company for a job. Seeded companies have rich prototype data; companies created in the app come with the job.
import { companyById } from '../data/companies';

export function companyOf(job) {
  if (!job) return null;
  const seeded = companyById(job.companyId);
  if (seeded) return seeded;
  const c = job.company || {};
  return { initials: c.initials || (c.name || '?').slice(0, 2).toUpperCase(), color: c.color || '#1c625c', benefits: [], techStack: [], ...c, id: job.companyId };
}
