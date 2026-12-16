import { describe, it, expect, beforeAll } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { Company, Job, AuditLog } from '../src/models/index.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const draft = { title: 'Platform Engineer (Go)', department: 'Platform', location: 'Lahore', workMode: 'Hybrid', type: 'Full-time', seniority: 'Mid-level',
  salary: { min: 250000, max: 350000 }, openings: 1, deadline: '2027-01-31', summary: 'Build the internal platform.', responsibilities: ['Build services'],
  requirements: { mustHave: ['Go', 'Kubernetes'], niceToHave: [], minYears: 2, educationLevel: 'Bachelor', educationFields: ['Computer Science'] }, requirementsConfirmed: true };

describe.skipIf(!dbUri)('jobs', () => {
  useDatabase();
  let student; let owner; let hm; let other;
  beforeAll(async () => {
    [student, owner, hm, other] = await Promise.all([ACCOUNTS.student, ACCOUNTS.owner, ACCOUNTS.hiringManager, ACCOUNTS.otherOwner].map((e) => login(e).then((r) => r.token)));
  });

  it('lists only open jobs to students, in the web app’s job shape, with company details', async () => {
    const res = await api().get('/api/jobs?pageSize=100').set(auth(student));
    expect(res.status).toBe(200);
    expect(res.body.items.every((j) => j.status === 'Open')).toBe(true);
    expect(res.body.items.map((j) => j.id)).not.toContain('job-104'); // draft
    const backend = res.body.items.find((j) => j.id === 'job-101');
    expect(backend).toMatchObject({ companyId: 'comp-001', company: { name: 'Nexora Technologies', verified: true }, posted: '2026-11-04' });
    expect(backend.requirements.mustHave).toContain('Node.js');
  });

  it('searches by keyword (title, skill or company), filters and paginates', async () => {
    const byCompany = await api().get('/api/jobs?q=nexora').set(auth(student));
    expect(byCompany.body.items.length).toBeGreaterThan(0);
    expect(byCompany.body.items.every((j) => j.companyId === 'comp-001')).toBe(true);
    const bySkill = await api().get('/api/jobs?q=kubernetes').set(auth(student));
    expect(bySkill.body.items.map((j) => j.id)).toContain('job-103');
    const remote = await api().get('/api/jobs?workMode=Remote').set(auth(student));
    expect(remote.body.items.every((j) => j.workMode === 'Remote')).toBe(true);
    const rich = await api().get('/api/jobs?minSalary=400000&sort=salary').set(auth(student));
    expect(rich.body.items.every((j) => j.salary.max >= 400000)).toBe(true);
    const page = await api().get('/api/jobs?pageSize=2&page=2').set(auth(student));
    expect(page.body).toMatchObject({ page: 2, pageSize: 2 });
    expect(page.body.items).toHaveLength(2);
    const regex = await api().get('/api/jobs?q=(.*').set(auth(student));
    expect(regex.status).toBe(200); // user input is escaped, never run as a pattern
  });

  it('hides drafts from students but shows them to the owning company', async () => {
    expect((await api().get('/api/jobs/job-104').set(auth(student))).status).toBe(404);
    expect((await api().get('/api/jobs/job-104').set(auth(owner))).status).toBe(200);
    expect((await api().get('/api/jobs/job-104').set(auth(other))).status).toBe(404);
  });

  it('recruiters create drafts, edit them, then publish; every step is permission-checked and audited', async () => {
    const created = await api().post('/api/jobs').set(auth(owner)).send(draft);
    expect(created.status).toBe(201);
    expect(created.body.job).toMatchObject({ status: 'Draft', companyId: 'comp-001', posted: null });
    const id = created.body.job.id;

    const edited = await api().patch(`/api/jobs/${id}`).set(auth(owner)).send({ openings: 3 });
    expect(edited.body.job.openings).toBe(3);
    expect((await api().patch(`/api/jobs/${id}`).set(auth(other)).send({ openings: 9 })).status).toBe(404); // other company
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(hm)).send({ status: 'Open' })).status).toBe(403); // HM can't publish

    const published = await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Open' });
    expect(published.status).toBe(200);
    expect(published.body.job.status).toBe('Open');
    expect(published.body.job.posted).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date()));
    expect(await AuditLog.exists({ action: 'job.publish', targetId: (await Job.findById(id))._id.toString() })).toBeTruthy();
    const search = await api().get('/api/jobs?q=Platform Engineer').set(auth(student));
    expect(search.body.items.map((j) => j.id)).toContain(id);
  });

  it('validates job input', async () => {
    const bad = await api().post('/api/jobs').set(auth(owner)).send({ ...draft, salary: { min: 500000, max: 100000 } });
    expect(bad.status).toBe(400);
    const noTitle = await api().post('/api/jobs').set(auth(owner)).send({ department: 'x' });
    expect(noTitle.status).toBe(400);
    expect((await api().post('/api/jobs').set(auth(student)).send(draft)).status).toBe(403);
  });

  it('only verified companies can publish', async () => {
    await Company.updateOne({ seedKey: 'comp-001' }, { 'verification.status': 'pending' });
    const created = await api().post('/api/jobs').set(auth(owner)).send(draft);
    const res = await api().post(`/api/jobs/${created.body.job.id}/status`).set(auth(owner)).send({ status: 'Open' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/verified/);
    await Company.updateOne({ seedKey: 'comp-001' }, { 'verification.status': 'verified' });
  });

  it('a job needs must-have skills to publish; pause and close follow the lifecycle', async () => {
    const created = await api().post('/api/jobs').set(auth(owner)).send({ ...draft, requirements: { ...draft.requirements, mustHave: [] }, requirementsConfirmed: false });
    const id = created.body.job.id;
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Open' })).status).toBe(400);
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Paused' })).status).toBe(400); // drafts can't pause
    await api().patch(`/api/jobs/${id}`).set(auth(owner)).send({ requirements: draft.requirements });
    const unconfirmed = await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Open' });
    expect(unconfirmed.status).toBe(400);
    expect(unconfirmed.body.error.message).toMatch(/confirm the requirements/);
    await api().patch(`/api/jobs/${id}`).set(auth(owner)).send({ requirementsConfirmed: true });
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Open' })).status).toBe(200);
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Paused' })).body.job.status).toBe('Paused');
    expect((await api().get(`/api/jobs/${id}`).set(auth(student))).status).toBe(404); // paused jobs leave search
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Closed' })).body.job.status).toBe('Closed');
    expect((await api().patch(`/api/jobs/${id}`).set(auth(owner)).send({ openings: 2 })).status).toBe(400);
    expect((await api().post(`/api/jobs/${id}/status`).set(auth(owner)).send({ status: 'Open' })).status).toBe(400);
    expect((await api().delete(`/api/jobs/${id}`).set(auth(owner))).status).toBe(400); // only drafts delete
  });

  it('lists every company job with applicant counts for recruiters', async () => {
    const res = await api().get('/api/companies/me/jobs').set(auth(owner));
    expect(res.status).toBe(200);
    expect(res.body.jobs.every((j) => j.companyId === 'comp-001')).toBe(true);
    expect(res.body.jobs.find((j) => j.id === 'job-101').applicants).toBeGreaterThan(0);
    expect(res.body.jobs.map((j) => j.status)).toContain('Draft');
  });
});
