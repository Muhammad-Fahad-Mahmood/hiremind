import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { User, AuditLog } from '../src/models/index.js';

describe.skipIf(!dbUri)('admin user management and audit log', () => {
  useDatabase();

  it('lists students and recruiters with filters, search and pagination', async () => {
    const { token } = await login(ACCOUNTS.admin);
    const get = (q) => api().get(`/api/admin/users?${q}`).set('Authorization', `Bearer ${token}`);
    const students = await get('role=student&pageSize=50');
    expect(students.body.total).toBe(17); // + the two students behind the seeded risk alerts
    expect(students.body.items.find((u) => u.email === ACCOUNTS.student)).toMatchObject({ city: 'Lahore', applications: 4, status: 'active' });
    const recruiters = await get('role=recruiter&pageSize=50');
    expect(recruiters.body.items.find((u) => u.email === ACCOUNTS.owner)).toMatchObject({ company: 'Nexora Technologies', companyRole: 'Company Owner', jobs: 5 });
    expect((await get('role=recruiter&status=flagged')).body.items.map((u) => u.name)).toEqual(['Kevin Marsh']);
    expect((await get('q=zainab')).body.items).toHaveLength(1);
    const p = await get('role=student&pageSize=5&page=2');
    expect(p.body).toMatchObject({ page: 2, pages: 4 });
  });

  it('suspends with a reason, which blocks sign-in and live tokens, then reactivates', async () => {
    const admin = (await login(ACCOUNTS.admin)).token;
    const victim = await login('fatima.noor@mail.example.com');
    const url = `/api/admin/users/${victim.user.id}/status`;
    expect((await api().patch(url).set('Authorization', `Bearer ${admin}`).send({ status: 'suspended' })).status).toBe(400);
    expect((await api().patch(url).set('Authorization', `Bearer ${admin}`).send({ status: 'suspended', reason: 'Harassment report' })).status).toBe(200);
    expect((await api().get('/api/auth/me').set('Authorization', `Bearer ${victim.token}`)).status).toBe(401);
    const l = await api().post('/api/auth/login').send({ email: 'fatima.noor@mail.example.com', password: 'Demo@12345' });
    expect(l.status).toBe(403);
    expect(l.body.error.message).toMatch(/Harassment report/);
    expect(await AuditLog.exists({ action: 'user.suspended', targetId: victim.user.id })).toBeTruthy();
    await api().patch(url).set('Authorization', `Bearer ${admin}`).send({ status: 'active' });
    await login('fatima.noor@mail.example.com');
  });

  it('never changes or impersonates admin accounts', async () => {
    const admin = await login(ACCOUNTS.admin);
    expect((await api().patch(`/api/admin/users/${admin.user.id}/status`).set('Authorization', `Bearer ${admin.token}`).send({ status: 'suspended', reason: 'test' })).status).toBe(403);
    expect((await api().post(`/api/admin/users/${admin.user.id}/impersonate`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'testing' })).status).toBe(403);
  });

  it('issues an audited, short-lived impersonation token', async () => {
    const admin = await login(ACCOUNTS.admin);
    const target = await User.findOne({ email: ACCOUNTS.student });
    const r = await api().post(`/api/admin/users/${target._id}/impersonate`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Ticket TCK-4821: parsing issue' });
    expect(r.status).toBe(200);
    const claims = jwt.decode(r.body.accessToken);
    expect(claims.imp).toBe(admin.user.id);
    expect(claims.exp - claims.iat).toBe(900);
    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${r.body.accessToken}`);
    expect(me.body).toMatchObject({ user: { email: ACCOUNTS.student }, impersonatedBy: admin.user.id });
    expect(await AuditLog.exists({ action: 'user.impersonate.start', targetId: String(target._id) })).toBeTruthy();
  });

  it('shows the full audit log to admins and only their company’s entries to owners', async () => {
    const admin = (await login(ACCOUNTS.admin)).token;
    const all = await api().get('/api/admin/audit?pageSize=100').set('Authorization', `Bearer ${admin}`);
    expect(all.body.total).toBeGreaterThanOrEqual(10);
    expect(all.body.items[0].action).toBe('user.impersonate.start');
    const owner = (await login(ACCOUNTS.owner)).token;
    await api().patch('/api/companies/me').set('Authorization', `Bearer ${owner}`).send({ about: 'Owner edit' });
    const mine = await api().get('/api/admin/audit').set('Authorization', `Bearer ${owner}`);
    expect(mine.body.items.length).toBeGreaterThan(0);
    expect(mine.body.items.every((i) => i.action.startsWith('company.') || i.action.startsWith('team.') || i.action.startsWith('auth.'))).toBe(true);
    const found = (await api().get('/api/admin/audit?q=impersonate').set('Authorization', `Bearer ${admin}`)).body.items;
    expect(found.length).toBe(3); // 2 seeded from the prototype history + 1 from this test
    expect(found.every((i) => i.action.includes('impersonate'))).toBe(true);
  });
});
