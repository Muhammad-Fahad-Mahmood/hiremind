// RBAC matrix: every role × every protected route. "allow" means the permission check passed
// (any status except 401/403); "deny" means 403 (or 401 for anonymous).
import { describe, it, expect, beforeAll } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';

const ROLES = ['anonymous', 'student', 'interviewer', 'hiringManager', 'recruiter', 'owner', 'admin'];
const A = 'allow', D = 'deny';
// [method, path, body, expected per role in ROLES order]
const MATRIX = [
  ['get', '/api/auth/me', null, [D, A, A, A, A, A, A]],
  ['get', '/api/me/profile', null, [D, A, D, D, D, D, D]],
  ['patch', '/api/me/profile', { headline: 'Backend engineer' }, [D, A, D, D, D, D, D]],
  ['patch', '/api/me/settings', { phone: '+92 300 0000000' }, [D, A, A, A, A, A, A]],
  ['get', '/api/companies/me', null, [D, D, A, A, A, A, D]],
  ['patch', '/api/companies/me', { about: 'Updated' }, [D, D, D, D, D, A, D]],
  ['get', '/api/companies/me/members', null, [D, D, A, A, A, A, D]],
  ['post', '/api/companies/me/invitations', { email: 'rbac-invite@nexora.example.com', companyRole: 'interviewer' }, [D, D, D, D, D, A, D]],
  ['get', '/api/admin/users', null, [D, D, D, D, D, D, A]],
  ['patch', '/api/admin/users/000000000000000000000000/status', { status: 'active' }, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/audit', null, [D, D, D, D, D, A, A]],
  ['post', '/api/skills/normalize', { skills: ['react'] }, [D, A, A, A, A, A, A]],
  // Phase 11: routes added in Phases 6–10. Bodies are deliberately incomplete: an allowed role gets 400 (validation),
  // a denied role 403, so nothing is changed. Order: anonymous, student, interviewer, hiringManager, recruiter, owner, admin.
  ['post', '/api/me/matches', {}, [D, A, D, D, D, D, D]],
  ['get', '/api/me/applications', null, [D, A, D, D, D, D, D]],
  ['get', '/api/me/saved-jobs', null, [D, A, D, D, D, D, D]],
  ['post', '/api/applications', {}, [D, A, D, D, D, D, D]],
  ['get', '/api/recruiter/dashboard', null, [D, D, D, A, A, A, D]],
  ['get', '/api/jobs/job-101/ranking', null, [D, D, D, A, A, A, D]],
  ['get', '/api/jobs/job-101/applicants', null, [D, D, D, A, A, A, D]],
  ['get', '/api/applications/app-1004/evaluation', null, [D, D, D, A, A, A, D]],
  ['get', '/api/applications/app-1004/notes', null, [D, D, D, A, A, A, D]],
  ['patch', '/api/applications/app-1004/stage', {}, [D, D, D, A, A, A, D]],
  ['post', '/api/interviews', {}, [D, D, D, A, A, A, D]],
  ['post', '/api/interviews/000000000000000000000000/scorecards', {}, [D, D, A, A, A, A, D]],
  ['post', '/api/talent/candidates', { q: 'react developers' }, [D, D, D, D, A, A, D]],
  ['post', '/api/messages/threads', {}, [D, D, D, A, A, A, D]],
  ['get', '/api/analytics/recruiter', null, [D, D, D, A, A, A, D]],
  ['get', '/api/companies/me/plan', null, [D, D, A, A, A, A, D]],
  ['post', '/api/companies/me/verification', {}, [D, D, D, D, D, A, D]],
  ['put', '/api/reports/weekly/schedule', {}, [D, D, D, D, D, A, D]],
  ['get', '/api/admin/moderation', null, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/tickets', null, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/config', null, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/subscriptions', null, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/roles', null, [D, D, D, D, D, D, A]],
  ['get', '/api/admin/briefing', null, [D, D, D, D, D, D, A]],
];

describe.skipIf(!dbUri)('RBAC matrix', () => {
  useDatabase();
  const tokens = {};
  beforeAll(async () => {
    for (const r of ROLES.slice(1)) tokens[r] = (await login(ACCOUNTS[r])).token;
  });

  for (const [method, path, body, expected] of MATRIX) {
    ROLES.forEach((role, i) => {
      it(`${role} → ${method.toUpperCase()} ${path}: ${expected[i]}`, async () => {
        let req = api()[method](path);
        if (role !== 'anonymous') req = req.set('Authorization', `Bearer ${tokens[role]}`);
        const res = body ? await req.send(body) : await req;
        if (expected[i] === A) expect([401, 403]).not.toContain(res.status);
        else expect(res.status).toBe(role === 'anonymous' ? 401 : 403);
      });
    });
  }
});
