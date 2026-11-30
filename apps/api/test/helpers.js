import request from 'supertest';
import { beforeAll, afterAll } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDb, disconnectDb } from '../src/db.js';
import { seed, DEMO_PASSWORD } from '../src/scripts/seed.js';
import { outbox } from '../src/lib/mailer.js';

export const dbUri = process.env.MONGODB_URI_TEST;
export const app = createApp();
export { DEMO_PASSWORD, outbox };

export const ACCOUNTS = {
  student: 'ayesha.khan@mail.example.com',
  owner: 'bilal.ahmed@nexora.example.com',
  recruiter: 'mehwish.anwar@nexora.example.com',
  hiringManager: 'faisal.rehman@nexora.example.com',
  interviewer: 'talha.butt@nexora.example.com',
  otherOwner: 'sobia.karim@datavine.example.com',
  admin: 'sana.mirza@hiremind.example.com',
};

// Connects, seeds once per test file, disconnects afterwards.
export function useDatabase() {
  beforeAll(async () => { await connectDb(dbUri); await seed({ reset: true }); });
  afterAll(async () => { await disconnectDb(); });
}

export async function login(email, password = DEMO_PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.accessToken, user: res.body.user, cookie: res.headers['set-cookie'] };
}

export const tokenFromLink = (link) => new URL(link.replace('/#/', '/')).searchParams.get('token');
export const lastEmailTo = (to) => [...outbox].reverse().find((m) => m.to === to);
export const api = () => request(app);
