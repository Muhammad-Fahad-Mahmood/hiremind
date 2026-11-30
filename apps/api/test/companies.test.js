import { describe, it, expect } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS, lastEmailTo, tokenFromLink } from './helpers.js';
import { AuditLog, User } from '../src/models/index.js';

describe.skipIf(!dbUri)('company and team', () => {
  useDatabase();
  const as = (token) => (r) => r.set('Authorization', `Bearer ${token}`);

  it('lets the owner read and edit the company; other roles can read only', async () => {
    const owner = as((await login(ACCOUNTS.owner)).token);
    const me = await owner(api().get('/api/companies/me'));
    expect(me.body.company).toMatchObject({ name: 'Nexora Technologies', verified: true, legacyId: 'comp-001' });
    const upd = await owner(api().patch('/api/companies/me')).send({ about: 'Fleet software for Pakistan and the Gulf.', benefits: ['Health insurance'] });
    expect(upd.body.company.about).toMatch(/Fleet software/);
    const iv = as((await login(ACCOUNTS.recruiter)).token);
    expect((await iv(api().get('/api/companies/me'))).status).toBe(200);
    expect((await iv(api().patch('/api/companies/me')).send({ about: 'x' })).status).toBe(403);
  });

  it('lists members with roles, invites a teammate who registers through the link', async () => {
    const owner = as((await login(ACCOUNTS.owner)).token);
    const members = await owner(api().get('/api/companies/me/members'));
    expect(members.body.members).toHaveLength(6);
    expect(members.body.members.find((m) => m.isYou).name).toBe('Bilal Ahmed');

    expect((await owner(api().post('/api/companies/me/invitations')).send({ email: ACCOUNTS.student, companyRole: 'recruiter' })).status).toBe(409);
    expect((await owner(api().post('/api/companies/me/invitations')).send({ email: 'x@nexora.example.com', companyRole: 'owner' })).status).toBe(400);
    const inv = await owner(api().post('/api/companies/me/invitations')).send({ email: 'sara.qadir@nexora.example.com', companyRole: 'interviewer' });
    expect(inv.status).toBe(201);
    const token = tokenFromLink(lastEmailTo('sara.qadir@nexora.example.com').link);
    const info = await api().get(`/api/companies/invitations/${token}`);
    expect(info.body).toMatchObject({ company: 'Nexora Technologies', companyRole: 'Interviewer', invitedBy: 'Bilal Ahmed' });
    expect((await api().post('/api/auth/register').send({ name: 'Wrong Email', email: 'other@x.example.com', password: 'Strong-pass-123', inviteToken: token })).status).toBe(400);
    const reg = await api().post('/api/auth/register').send({ name: 'Sara Qadir', email: 'sara.qadir@nexora.example.com', password: 'Strong-pass-123', inviteToken: token });
    expect(reg.status).toBe(201);
    expect(reg.body.user).toMatchObject({ role: 'recruiter', companyRole: 'interviewer', emailVerified: true });
    expect((await api().get(`/api/companies/invitations/${token}`)).status).toBe(404);
  });

  it('changes roles and removes members with audit entries; owners can’t change themselves', async () => {
    const ownerLogin = await login(ACCOUNTS.owner);
    const owner = as(ownerLogin.token);
    const mehwish = await User.findOne({ email: ACCOUNTS.recruiter });
    const r = await owner(api().patch(`/api/companies/me/members/${mehwish._id}`)).send({ companyRole: 'hiringManager' });
    expect(r.body.member.role).toBe('Hiring Manager');
    expect(await AuditLog.exists({ action: 'team.role_change', targetId: String(mehwish._id) })).toBeTruthy();
    expect((await owner(api().patch(`/api/companies/me/members/${ownerLogin.user.id}`)).send({ companyRole: 'interviewer' })).status).toBe(403);

    const talha = await login(ACCOUNTS.interviewer);
    expect((await owner(api().delete(`/api/companies/me/members/${talha.user.id}`))).status).toBe(204);
    expect((await api().get('/api/auth/me').set('Authorization', `Bearer ${talha.token}`)).status).toBe(401);
  });

  it('isolates companies: another company’s owner can’t touch Nexora members', async () => {
    const other = as((await login(ACCOUNTS.otherOwner)).token);
    const mehwish = await User.findOne({ email: ACCOUNTS.recruiter });
    expect((await other(api().patch(`/api/companies/me/members/${mehwish._id}`)).send({ companyRole: 'interviewer' })).status).toBe(404);
    const list = await other(api().get('/api/companies/me/members'));
    expect(list.body.members.map((m) => m.email)).not.toContain(ACCOUNTS.recruiter);
  });
});
