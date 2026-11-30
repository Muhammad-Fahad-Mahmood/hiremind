import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { UnmappedSkill, AuditLog, StudentProfile, User } from '../src/models/index.js';

describe.skipIf(!dbUri)('student profile and settings', () => {
  useDatabase();
  afterEach(() => vi.restoreAllMocks());

  it('returns the profile in the shape the web app uses, keeping the prototype id for seeded students', async () => {
    const { token } = await login(ACCOUNTS.student);
    const res = await api().get('/api/me/profile').set('Authorization', `Bearer ${token}`);
    expect(res.body.profile).toMatchObject({ id: 'cand-001', name: 'Ayesha Khan', location: 'Lahore' });
    expect(res.body.profile.skills).toContain('Node.js');
    expect(res.body.profile.experience[0].company).toBe('Softbridge Solutions');
  });

  it('normalizes skills through the AI taxonomy, queues unmapped ones and bumps the profile version', async () => {
    vi.spyOn(aiClient, 'call').mockResolvedValue({ results: [
      { input: 'reactjs', status: 'alias', canonical: 'React' }, { input: 'docker', status: 'exact', canonical: 'Docker' },
      { input: 'Quantum knitting', status: 'unmapped', canonical: null },
    ] });
    const { token } = await login(ACCOUNTS.student);
    const before = (await StudentProfile.findOne({ seedKey: 'cand-001' })).profileVersion;
    const res = await api().patch('/api/me/profile').set('Authorization', `Bearer ${token}`).send({ skills: ['reactjs', 'docker', 'Quantum knitting'], headline: 'Backend Engineer' });
    expect(res.status).toBe(200);
    expect(res.body.profile.skills).toEqual(['React', 'Docker', 'Quantum knitting']);
    expect(res.body.profile.profileVersion).toBe(before + 1);
    expect(await UnmappedSkill.exists({ raw: 'Quantum knitting' })).toBeTruthy();
  });

  it('keeps skills as typed when the AI service is down', async () => {
    const { token } = await login(ACCOUNTS.student);
    const res = await api().patch('/api/me/profile').set('Authorization', `Bearer ${token}`).send({ skills: ['Node.js', ' MongoDB ', 'Node.js'] });
    expect(res.body.profile.skills).toEqual(['Node.js', 'MongoDB']);
    expect(res.body.normalization.available).toBe(false);
  });

  it('validates profile edits and rejects unknown fields', async () => {
    const { token } = await login(ACCOUNTS.student);
    const auth = (r) => r.set('Authorization', `Bearer ${token}`);
    expect((await auth(api().patch('/api/me/profile')).send({ experience: [{ title: 'Dev', company: 'X', start: 'June 2024' }] })).status).toBe(400);
    expect((await auth(api().patch('/api/me/profile')).send({ role: 'admin' })).status).toBe(400);
    const ok = await auth(api().patch('/api/me/profile')).send({ experience: [{ title: 'Dev', company: 'X', start: '2024-06', bullets: ['Built things'] }] });
    expect(ok.body.profile.experience[0]).toMatchObject({ title: 'Dev', end: null });
  });

  it('saves consent changes with an audit entry, and exports the user’s data', async () => {
    const { token } = await login(ACCOUNTS.student);
    const s = await api().patch('/api/me/settings').set('Authorization', `Bearer ${token}`).send({ consent: { talentPool: false }, notificationPrefs: { marketing: true } });
    expect(s.body.user.consent).toMatchObject({ talentPool: false, aiProcessing: true });
    expect(s.body.user.notificationPrefs.marketing).toBe(true);
    expect(await AuditLog.exists({ action: 'privacy.consent_change' })).toBeTruthy();
    const ex = await api().get('/api/me/export').set('Authorization', `Bearer ${token}`);
    expect(ex.headers['content-disposition']).toMatch(/attachment/);
    expect(ex.body.applications.length).toBe(4);
  });

  it('closes the account on deletion request and blocks sign-in', async () => {
    const email = 'omar.farooq@mail.example.com';
    const { token } = await login(email);
    expect((await api().delete('/api/me').set('Authorization', `Bearer ${token}`).send({ confirm: 'nope' })).status).toBe(400);
    expect((await api().delete('/api/me').set('Authorization', `Bearer ${token}`).send({ confirm: 'DELETE' })).status).toBe(202);
    expect((await User.findOne({ email })).deletionRequestedAt).toBeTruthy();
    expect((await api().post('/api/auth/login').send({ email, password: 'Demo@12345' })).status).toBe(401);
    expect((await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });
});
