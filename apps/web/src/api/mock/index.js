// Mock adapter: serves the prototype data set. Used for every module that is not live yet.
import { candidates } from '../../data/candidates';
import { jobs } from '../../data/jobs';
import { companies } from '../../data/companies';
import { applications, interviews, notes, notifications, messageThreads } from '../../data/activity';
import { resumes } from '../../data/studentAI';
import { tickets, studentsTable, recruitersTable, verificationRequests, moderationQueue, riskFlags, complaints } from '../../data/admin';

const clone = (x) => structuredClone(x);
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export const mock = {
  async bootstrap() {
    await delay();
    return clone({
      candidates, jobs, companies, applications, interviews, notes, notifications, threads: messageThreads, resumes,
      tickets, students: studentsTable, recruiters: recruitersTable, verifications: verificationRequests,
      moderation: moderationQueue, riskFlags, complaints,
    });
  },
};
