// Small load test (Phase 11): 20 virtual users for about 2 minutes, mixing what students and recruiters do most.
//   k6 run load/k6-smoke.js                       (API on http://localhost:4000)
//   BASE=https://staging.example.com k6 run load/k6-smoke.js
// All virtual users share one IP, so start the API with API_RATE_LIMIT=100000 for this test; in production users
// arrive from many addresses and the default per-IP limit applies to each.
// Install k6: https://grafana.com/docs/k6/latest/set-up/install-k6/
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE = (__ENV.BASE || 'http://localhost:4000') + '/api';
const PASSWORD = 'Demo@12345';

export const options = {
  stages: [{ duration: '20s', target: 20 }, { duration: '80s', target: 20 }, { duration: '20s', target: 0 }],
  thresholds: {
    http_req_failed: ['rate<0.01'], // under 1% errors
    'http_req_duration{kind:read}': ['p(95)<500'], // reads: 95% under 0.5 s
    'http_req_duration{kind:ai}': ['p(95)<2000'], // AI-backed (matching, ranking): 95% under 2 s
  },
};

const login = (email) => {
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email, password: PASSWORD }), { headers: { 'Content-Type': 'application/json' } });
  check(r, { 'signed in': (x) => x.status === 200 });
  return { headers: { Authorization: `Bearer ${r.json('accessToken')}` } };
};

export function setup() {
  return { student: login('ayesha.khan@mail.example.com'), recruiter: login('bilal.ahmed@nexora.example.com') };
}

const get = (url, auth, kind) => {
  const r = http.get(url, { ...auth, tags: { kind } });
  check(r, { 'status 200': (x) => x.status === 200 });
};

export default function (s) {
  if (__VU % 3) {
    group('student', () => {
      get(`${BASE}/me/dashboard`, s.student, 'read');
      get(`${BASE}/jobs?q=developer&page=1`, s.student, 'read');
      const m = http.post(`${BASE}/me/matches`, '{}', { headers: { ...s.student.headers, 'Content-Type': 'application/json' }, tags: { kind: 'ai' } });
      check(m, { 'status 200': (x) => x.status === 200 });
      get(`${BASE}/me/applications`, s.student, 'read');
      get(`${BASE}/notifications`, s.student, 'read');
    });
  } else {
    group('recruiter', () => {
      get(`${BASE}/recruiter/dashboard`, s.recruiter, 'read');
      get(`${BASE}/companies/me/jobs`, s.recruiter, 'read');
      get(`${BASE}/jobs/job-101/ranking`, s.recruiter, 'ai');
      get(`${BASE}/companies/me/applications`, s.recruiter, 'read');
    });
  }
  sleep(1);
}
