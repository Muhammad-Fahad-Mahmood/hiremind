// Every page in the product. The crawl must stay green in every phase.
export const routes = {
  public: ['/', '/login'],
  student: ['', '/profile', '/resumes', '/resume-analysis', '/resume-improve', '/career', '/jobs', '/jobs/job-101', '/match-lab', '/companies/comp-001', '/saved', '/applications', '/interviews', '/notifications', '/settings'],
  recruiter: ['', '/jobs', '/jobs/new', '/jobs/job-101', '/jobs/job-101/edit', '/candidates', '/candidates/app-1004', '/pipeline', '/compare', '/interviews', '/messages', '/analytics', '/company', '/team', '/reports', '/notifications', '/settings'],
  admin: ['', '/analytics', '/ai-ops', '/users', '/companies', '/moderation', '/subscriptions', '/risk', '/support', '/complaints', '/config', '/roles', '/notifications', '/audit', '/activity', '/security'],
};
export const allRoutes = [...routes.public, ...['student', 'recruiter', 'admin'].flatMap((p) => routes[p].map((r) => `/${p}${r}`))];
