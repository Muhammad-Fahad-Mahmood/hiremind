// Single entry point for data access. Components and the store call `api.*`, never fetch directly.
import { http } from './http';
import { isLive, MODULES } from './config';
import { mock } from './mock';
import * as live from './modules';

// Keeps the first entry for each id (a Map would keep the last one, letting demo data overwrite live records).
const byId = (list) => { const seen = new Set(); return list.filter((x) => !seen.has(x.id) && seen.add(x.id)); };
const merge = (base, extra) => byId([...extra, ...base]); // extra (live) wins over mock entries with the same id

export const api = {
  system: { health: () => http('/health') },
  ...live,
  // Initial data for the in-memory store. Live modules replace their slices; the rest come from mock data.
  async bootstrap(user) {
    const data = await mock.bootstrap();
    if (!user) return data;
    const role = user.role;
    const tasks = [];

    if (role === 'student' && isLive('profiles')) {
      tasks.push(live.profiles.get().then(({ profile }) => {
        data.candidates = merge(data.candidates, [profile]);
        data.meId = profile.id;
      }));
    }
    if (role === 'student' && isLive('jobs')) {
      tasks.push(live.jobs.allOpen().then((jobs) => { data.jobs = jobs; }));
      tasks.push(live.savedJobs.list().then(({ ids }) => { data.savedJobIds = ids; }));
    }
    if (role === 'student' && isLive('applications')) {
      tasks.push(live.applications.mine().then((r) => { data.liveApplications = r.applications; data.applicationJobs = r.jobs; }));
    }
    if (role === 'student' && isLive('resumes')) {
      tasks.push(live.resumes.list().then(({ resumes }) => { data.resumes = resumes; }));
    }
    if (role === 'recruiter' && isLive('jobs')) {
      tasks.push(live.jobs.mine().then(({ jobs }) => { data.liveJobs = jobs; }));
    }
    if (role === 'recruiter' && isLive('applications') && user.permissions?.includes('applicant.view')) {
      tasks.push(live.applications.company().then((r) => { data.liveApplications = r.applications; data.applicantProfiles = r.candidates; data.applicantMatches = r.matches || {}; }));
    }
    if (isLive('notifications')) {
      tasks.push(live.notifications.list().then(({ notifications }) => { data.notifications = { ...data.notifications, [role]: notifications }; }));
    }
    await Promise.all(tasks);

    // Live applications replace the signed-in user's slice: the student's own, or everything at the recruiter's company.
    // Other mock applications stay, so not-yet-live data that points at them (interviews, messages) keeps working.
    if (data.liveApplications) {
      const companyJobs = new Set((data.liveJobs || []).map((j) => j.id));
      const replaced = (a) => (role === 'student' ? a.candidateId === data.meId : companyJobs.has(a.jobId));
      data.applications = [...data.liveApplications, ...data.applications.filter((a) => !replaced(a) && !data.liveApplications.some((l) => l.id === a.id))];
      if (data.applicationJobs) data.jobs = merge(data.jobs, data.applicationJobs.filter((j) => !data.jobs.some((x) => x.id === j.id)));
      if (data.applicantProfiles) data.candidates = merge(data.candidates, data.applicantProfiles);
    }
    // Interviews and messages are live (Phase 8): pages fetch them from the API, so the demo copies are dropped.
    if (isLive('hiring')) { data.interviews = []; data.threads = []; }
    if (data.liveJobs) {
      // Recruiters: their company's jobs are live; other companies' jobs stay in the store for reference only.
      const mine = new Set(data.liveJobs.map((j) => j.companyId));
      data.jobs = [...data.liveJobs, ...data.jobs.filter((j) => !mine.has(j.companyId))];
    }
    return data;
  },
  liveModules: () => MODULES.filter(isLive),
};

export { isLive } from './config';
export { ApiError, setAccessToken } from './http';
