import { describe, it, expect } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS, lastEmailTo, tokenFromLink, DEMO_PASSWORD } from './helpers.js';
import { User, StudentProfile, Company, Session } from '../src/models/index.js';

const cookieValue = (setCookie) => setCookie.find((c) => c.startsWith('hm_rt=')).split(';')[0];

describe.skipIf(!dbUri)('auth', () => {
  useDatabase();

  it('registers a student with a profile, a session and a verification email', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'Nida Saleem', email: 'nida@mail.example.com', password: 'Strong-pass-123', role: 'student' });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user).toMatchObject({ role: 'student', emailVerified: false, permissions: ['profile.manage', 'job.apply'] });
    expect(res.headers['set-cookie'].join(';')).toMatch(/hm_rt=.*HttpOnly/);
    expect(await StudentProfile.exists({ userId: res.body.user.id })).toBeTruthy();
    const mail = lastEmailTo('nida@mail.example.com');
    expect(mail.subject).toMatch(/Verify/);
    const verify = await api().post('/api/auth/verify-email').send({ token: tokenFromLink(mail.link) });
    expect(verify.body.user.emailVerified).toBe(true);
    expect((await api().post('/api/auth/verify-email').send({ token: tokenFromLink(mail.link) })).body.error.code).toBe('TOKEN_INVALID');
  });

  it('registers a recruiter as owner of a new, unverified company', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'Usman Ghani', email: 'usman@acme.example.com', password: 'Strong-pass-123', role: 'recruiter', companyName: 'Acme Software House' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'recruiter', companyRole: 'owner' });
    const c = await Company.findById(res.body.user.companyId);
    expect(c.name).toBe('Acme Software House');
    expect(c.verification.status).toBe('unverified');
  });

  it('rejects weak passwords, duplicate emails and recruiters without a company', async () => {
    expect((await api().post('/api/auth/register').send({ name: 'A B', email: 'weak@x.example.com', password: 'short', role: 'student' })).status).toBe(400);
    expect((await api().post('/api/auth/register').send({ name: 'A B', email: ACCOUNTS.student, password: 'Strong-pass-123' })).status).toBe(409);
    const r = await api().post('/api/auth/register').send({ name: 'A B', email: 'nocompany@x.example.com', password: 'Strong-pass-123', role: 'recruiter' });
    expect(r.status).toBe(400);
  });

  it('logs in seeded accounts and rejects wrong passwords without saying which part was wrong', async () => {
    const ok = await api().post('/api/auth/login').send({ email: ACCOUNTS.owner, password: DEMO_PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.user.permissions).toContain('team.manage');
    const bad = await api().post('/api/auth/login').send({ email: ACCOUNTS.owner, password: 'wrong-password-1' });
    const none = await api().post('/api/auth/login').send({ email: 'nobody@x.example.com', password: 'wrong-password-1' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.message).toBe(none.body.error.message);
  });

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const { cookie } = await login(ACCOUNTS.recruiter);
    const first = cookieValue(cookie);
    const r1 = await api().post('/api/auth/refresh').set('Cookie', first);
    expect(r1.status).toBe(200);
    const second = cookieValue(r1.headers['set-cookie']);
    expect(second).not.toBe(first);
    const reuse = await api().post('/api/auth/refresh').set('Cookie', first);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('SESSION_REUSED');
    expect((await api().post('/api/auth/refresh').set('Cookie', second)).status).toBe(401);
  });

  it('logs out by revoking the refresh token', async () => {
    const { cookie } = await login(ACCOUNTS.hiringManager);
    expect((await api().post('/api/auth/logout').set('Cookie', cookieValue(cookie))).status).toBe(204);
    expect((await api().post('/api/auth/refresh').set('Cookie', cookieValue(cookie))).status).toBe(401);
  });

  it('resets a forgotten password and ends all existing sessions', async () => {
    const { cookie } = await login(ACCOUNTS.interviewer);
    const f = await api().post('/api/auth/forgot-password').send({ email: ACCOUNTS.interviewer });
    expect(f.status).toBe(202);
    expect((await api().post('/api/auth/forgot-password').send({ email: 'unknown@x.example.com' })).status).toBe(202);
    const token = tokenFromLink(lastEmailTo(ACCOUNTS.interviewer).link);
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'New-password-2026' })).status).toBe(200);
    expect((await api().post('/api/auth/refresh').set('Cookie', cookieValue(cookie))).status).toBe(401);
    await login(ACCOUNTS.interviewer, 'New-password-2026');
    expect((await api().post('/api/auth/login').send({ email: ACCOUNTS.interviewer, password: DEMO_PASSWORD })).status).toBe(401);
  });

  it('changes password only with the current one', async () => {
    const { token } = await login(ACCOUNTS.otherOwner);
    expect((await api().post('/api/auth/change-password').set('Authorization', `Bearer ${token}`).send({ currentPassword: 'nope', newPassword: 'Another-pass-99' })).status).toBe(400);
    expect((await api().post('/api/auth/change-password').set('Authorization', `Bearer ${token}`).send({ currentPassword: DEMO_PASSWORD, newPassword: 'Another-pass-99' })).status).toBe(200);
  });

  it('returns the current user and company from /me, and rejects missing or bad tokens', async () => {
    const { token } = await login(ACCOUNTS.owner);
    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.legacyId).toBe('u-r1');
    expect(me.body.company.name).toBe('Nexora Technologies');
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api().get('/api/auth/me').set('Authorization', 'Bearer not-a-token')).status).toBe(401);
  });

  it('stores only hashes of refresh tokens', async () => {
    const { cookie } = await login(ACCOUNTS.student);
    const raw = cookieValue(cookie).split('=')[1];
    expect(await Session.exists({ tokenHash: raw })).toBeNull();
    expect((await User.findOne({ email: ACCOUNTS.student }).select('+passwordHash')).passwordHash).toMatch(/^\$argon2id\$/);
  });
});
