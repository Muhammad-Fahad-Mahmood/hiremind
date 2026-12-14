// Single entry point for data access. Components and the store call `api.*`, never fetch directly.
import { http } from './http';
import * as live from './modules';

export const api = {
  system: { health: () => http('/health') },
  ...live,
  // Initial data for the in-memory store, by role. Everything else is fetched by the page that needs it.
  async bootstrap(user) {
    const data = { candidates: [], jobs: [], applications: [], resumes: [], notifications: { student: [], recruiter: [], admin: [] }, savedJobIds: [] };
    if (!user) return data;
    const role = user.role;
    const tasks = [];
    let applicationJobs = [];
    if (role === 'student') {
      tasks.push(live.profiles.get().then(({ profile }) => { data.candidates = [profile]; data.meId = profile.id; }));
      tasks.push(live.jobs.allOpen().then((jobs) => { data.jobs = jobs; }));
      tasks.push(live.savedJobs.list().then(({ ids }) => { data.savedJobIds = ids; }));
      tasks.push(live.applications.mine().then((r) => { data.applications = r.applications; applicationJobs = r.jobs || []; }));
      tasks.push(live.resumes.list().then(({ resumes }) => { data.resumes = resumes; }));
    }
    if (role === 'recruiter') {
      tasks.push(live.jobs.mine().then(({ jobs }) => { data.jobs = jobs; }));
      if (user.permissions?.includes('applicant.view')) {
        tasks.push(live.applications.company().then((r) => { data.applications = r.applications; data.candidates = r.candidates; data.applicantMatches = r.matches || {}; }));
      }
    }
    tasks.push(live.notifications.list().then(({ notifications }) => { data.notifications = { ...data.notifications, [role]: notifications }; }));
    await Promise.all(tasks);
    // Students: jobs they applied to that are no longer open still need their details.
    if (applicationJobs.length) data.jobs = [...data.jobs, ...applicationJobs.filter((j) => !data.jobs.some((x) => x.id === j.id))];
    return data;
  },
};

export { ApiError, setAccessToken } from './http';
