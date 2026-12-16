// Company for a job. Jobs from the API carry their company; this fills in display defaults.
export function companyOf(job) {
  if (!job) return null;
  const c = job.company || {};
  return { initials: c.initials || (c.name || '?').slice(0, 2).toUpperCase(), color: c.color || '#1c625c', benefits: [], techStack: [], ...c, id: job.companyId };
}
