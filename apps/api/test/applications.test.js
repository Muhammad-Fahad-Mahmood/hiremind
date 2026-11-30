import { describe, it, expect, beforeAll } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS, lastEmailTo } from './helpers.js';
import { Job, Application, Notification, User } from '../src/models/index.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

describe.skipIf(!dbUri)('applications, saved jobs and notifications', () => {
  useDatabase();
  let student; let owner; let recruiter; let interviewer; let other; let appId;
  beforeAll(async () => {
    await Job.updateMany({}, { deadline: new Date('2099-01-01') }); // seeded deadlines are real dates; keep tests date-proof
    [student, owner, recruiter, interviewer, other] = await Promise.all([ACCOUNTS.student, ACCOUNTS.owner, ACCOUNTS.recruiter, ACCOUNTS.interviewer, ACCOUNTS.otherOwner].map((e) => login(e).then((r) => r.token)));
  });

  it('lists the student’s applications with their jobs, using the prototype ids', async () => {
    const res = await api().get('/api/me/applications').set(auth(student));
    expect(res.status).toBe(200);
    const backend = res.body.applications.find((a) => a.id === 'app-1004');
    expect(backend).toMatchObject({ jobId: 'job-101', candidateId: 'cand-001', stage: 'Screening' });
    expect(res.body.jobs.map((j) => j.id)).toContain('job-101');
  });

  it('a student applies; reviewers at the company get a notification; duplicates are refused', async () => {
    const res = await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-102', resumeName: 'Ayesha_Khan_Backend_2026.pdf', answers: [{ q: 'Are you able to work from our Lahore office 3 days a week?', a: 'Yes' }] });
    expect(res.status).toBe(201);
    expect(res.body.application).toMatchObject({ jobId: 'job-102', candidateId: 'cand-001', stage: 'Applied' });
    appId = res.body.application.id;
    const bilal = await User.findOne({ email: ACCOUNTS.owner });
    const talha = await User.findOne({ email: ACCOUNTS.interviewer });
    expect(await Notification.exists({ userId: bilal._id, title: /New applicant: Ayesha Khan/ })).toBeTruthy();
    expect(await Notification.exists({ userId: talha._id, title: /New applicant/ })).toBeFalsy(); // interviewers aren't reviewers
    expect((await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-102' })).status).toBe(409);
  });

  it('refuses applications to drafts, closed jobs, past deadlines and failed knockout questions', async () => {
    expect((await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-104' })).status).toBe(400);
    expect((await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-105' })).status).toBe(400);
    await Job.updateOne({ seedKey: 'job-103' }, { deadline: new Date('2020-01-01') });
    const late = await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-103' });
    expect(late.status).toBe(400);
    expect(late.body.error.message).toMatch(/deadline/);
    await Job.updateOne({ seedKey: 'job-103' }, { deadline: new Date('2099-01-01') });
    const knockout = await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-101', answers: [{ q: 'Are you able to work from our Lahore office 3 days a week?', a: 'No' }] });
    expect(knockout.status).toBe(400); // job-101 has this as a knockout question (checked before the duplicate check)
    expect((await api().post('/api/applications').set(auth(owner)).send({ jobId: 'job-102' })).status).toBe(403); // recruiters can't apply
  });

  it('recruiters see the applicant with their profile; other companies and interviewers can’t', async () => {
    const list = await api().get('/api/jobs/job-102/applicants').set(auth(recruiter));
    expect(list.status).toBe(200);
    expect(list.body.applications[0].id).toBe(appId); // newest first
    expect(list.body.candidates.find((c) => c.id === 'cand-001').skills).toContain('Node.js');
    expect((await api().get('/api/jobs/job-102/applicants').set(auth(other))).status).toBe(404);
    expect((await api().get('/api/jobs/job-102/applicants').set(auth(interviewer))).status).toBe(403);
    const all = await api().get('/api/companies/me/applications').set(auth(owner));
    expect(all.body.applications.map((a) => a.id)).toContain(appId);
  });

  it('moving a stage records history, notifies the student in-app and by email', async () => {
    const res = await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Shortlisted' });
    expect(res.status).toBe(200);
    expect(res.body.application.stage).toBe('Shortlisted');
    expect(res.body.application.history.map((h) => h.stage)).toEqual(['Applied', 'Shortlisted']);
    expect(res.body.application.history[1].by).toBe('Mehwish Anwar');
    const notes = await api().get('/api/notifications').set(auth(student));
    expect(notes.body.notifications[0]).toMatchObject({ title: 'Application moved to Shortlisted', read: false, to: '/student/applications' });
    expect(lastEmailTo(ACCOUNTS.student).subject).toMatch(/moved to Shortlisted/);
  });

  it('enforces the stage rules: valid moves only, rejection needs a reason code, students see a neutral message', async () => {
    expect((await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Hired' })).status).toBe(400); // must pass Offer
    expect((await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Rejected' })).status).toBe(400);
    expect((await api().patch(`/api/applications/${appId}/stage`).set(auth(other)).send({ stage: 'Interview' })).status).toBe(404);
    expect((await api().patch(`/api/applications/${appId}/stage`).set(auth(interviewer)).send({ stage: 'Interview' })).status).toBe(403);
    const rej = await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Rejected', rejectionReason: 'Skills mismatch' });
    expect(rej.body.application).toMatchObject({ stage: 'Rejected', rejectionReason: 'Skills mismatch' });
    const notes = await api().get('/api/notifications').set(auth(student));
    expect(notes.body.notifications[0].body).not.toMatch(/Skills mismatch/);
    const back = await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Shortlisted' }); // reconsider
    expect(back.body.application.rejectionReason).toBeUndefined();
  });

  it('students can withdraw their own active application only', async () => {
    const res = await api().post(`/api/applications/${appId}/withdraw`).set(auth(student));
    expect(res.body.application.stage).toBe('Withdrawn');
    expect((await api().post(`/api/applications/${appId}/withdraw`).set(auth(student))).status).toBe(400);
    expect((await api().patch(`/api/applications/${appId}/stage`).set(auth(recruiter)).send({ stage: 'Interview' })).status).toBe(400);
    const theirs = (await Application.findOne({ seedKey: { $exists: true }, stage: 'Applied', candidateId: { $ne: (await User.findOne({ email: ACCOUNTS.student }))._id } })).seedKey;
    expect((await api().post(`/api/applications/${theirs}/withdraw`).set(auth(student))).status).toBe(404);
  });

  it('respects email preferences for status updates', async () => {
    await User.updateOne({ email: ACCOUNTS.student }, { 'notificationPrefs.status': false });
    const before = lastEmailTo(ACCOUNTS.student);
    const res = await api().patch('/api/applications/app-1004/stage').set(auth(recruiter)).send({ stage: 'Shortlisted' });
    expect(res.status).toBe(200);
    expect(lastEmailTo(ACCOUNTS.student)).toBe(before); // no email…
    const notes = await api().get('/api/notifications').set(auth(student));
    expect(notes.body.notifications[0].title).toBe('Application moved to Shortlisted'); // …but still notified in-app
    await User.updateOne({ email: ACCOUNTS.student }, { 'notificationPrefs.status': true });
  });

  it('saves and unsaves jobs', async () => {
    const start = await api().get('/api/me/saved-jobs').set(auth(student));
    expect(start.body.ids).toEqual(expect.arrayContaining(['job-208', 'job-206', 'job-102']));
    await api().put('/api/me/saved-jobs/job-101').set(auth(student)).expect(200);
    await api().put('/api/me/saved-jobs/job-101').set(auth(student)).expect(200); // idempotent
    const mid = await api().get('/api/me/saved-jobs').set(auth(student));
    expect(mid.body.ids.filter((x) => x === 'job-101')).toHaveLength(1);
    await api().delete('/api/me/saved-jobs/job-101').set(auth(student)).expect(200);
    expect((await api().put('/api/me/saved-jobs/job-104').set(auth(student))).status).toBe(400); // drafts can't be saved
  });

  it('marks notifications read, one or all; users only see their own', async () => {
    const list = await api().get('/api/notifications').set(auth(student));
    expect(list.body.unread).toBeGreaterThan(0);
    const first = list.body.notifications.find((n) => !n.read);
    expect((await api().post(`/api/notifications/${first.id}/read`).set(auth(owner))).status).toBe(404);
    expect((await api().post(`/api/notifications/${first.id}/read`).set(auth(student))).body.notification.read).toBe(true);
    await api().post('/api/notifications/read-all').set(auth(student)).expect(200);
    expect((await api().get('/api/notifications?unread=true').set(auth(student))).body.notifications).toHaveLength(0);
  });

  it('impersonation is read-only', async () => {
    const admin = (await login(ACCOUNTS.admin)).token;
    const bilal = await User.findOne({ email: ACCOUNTS.owner });
    const imp = await api().post(`/api/admin/users/${bilal._id}/impersonate`).set(auth(admin)).send({ reason: 'Support ticket #4471' });
    expect((await api().get('/api/companies/me/jobs').set(auth(imp.body.accessToken))).status).toBe(200);
    const write = await api().post('/api/jobs/job-104/status').set(auth(imp.body.accessToken)).send({ status: 'Open' });
    expect(write.status).toBe(403);
    expect(write.body.error.message).toMatch(/read-only/);
  });
});
