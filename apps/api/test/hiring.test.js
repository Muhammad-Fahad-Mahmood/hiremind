import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS, outbox } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { Application, AuditLog, Interview, Invitation, Job, Notification, StudentProfile, Thread, User } from '../src/models/index.js';
import { sendInterviewReminders } from '../src/modules/hiring/hiring.routes.js';
import { enqueueRediscovery, startRediscoveryWorker } from '../src/modules/hiring/hiring.service.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const calls = [];
const mockAI = () => vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body }) => {
  calls.push([path, body]);
  if (path === '/v1/search/interpret') {
    const m = body.q.match(/\b(young|male|female|married)\b/i);
    return m ? { blocked: true, term: m[1], category: /young/i.test(m[1]) ? 'age' : 'gender', message: 'blocked' } : { blocked: false, filters: { skills: ['Node.js'], roles: [], city: null, minYears: 0, relocate: false, remote: false, educationLevel: null }, method: 'rules' };
  }
  if (path === '/v1/search/rank') return { results: body.candidates.filter((c) => c.skills.includes('Node.js')).map((c, i) => ({ candidateId: c.id, score: 90 - i, matched: ['Node.js'], missing: [], years: 1, evidence: [] })), total: body.candidates.length };
  if (path === '/v1/search/rediscover') return { results: body.candidates.slice(0, 2).map((c) => ({ candidateId: c.id, total: 80, tier: 'Strong', missingMust: [] })) };
  if (path === '/v1/generate/interview-kit') return { technical: [{ q: 'Q1', why: 'Verify depth: Node.js', rubric: 'Strong: a. Weak: b.' }], behavioral: [{ q: 'B1', why: 'Ownership', rubric: 'Strong: c. Weak: d.' }], criteria: ['Node.js', 'Communication'], tips: ['T1'] };
  if (path === '/v1/generate/message') return { subject: 'S', body: `Hi ${body.context.firstName}, about ${body.context.jobTitle}${body.context.interview ? ` on ${body.context.interview.date} at ${body.context.interview.time}` : ''}.`, meta: { method: 'template' } };
  if (path === '/v1/match/batch') return { engineVersion: '2.0.0', results: [] };
  throw Object.assign(new Error(`unexpected ${path}`), { code: 'AI_UNREACHABLE' });
});
const tomorrow = (h = '11:00', days = 2) => ({ date: new Date(Date.now() + days * 864e5).toISOString().slice(0, 10), time: h });

describe.skipIf(!dbUri)('hiring (Phase 8)', () => {
  useDatabase();
  afterEach(() => { vi.restoreAllMocks(); calls.length = 0; });
  let owner; let recruiter; let hm; let interviewer; let other; let student; let bilal; let talha; let ayesha;
  beforeAll(async () => {
    await Job.updateMany({}, { deadline: new Date('2099-01-01') });
    [owner, recruiter, hm, interviewer, other, student] = await Promise.all([ACCOUNTS.owner, ACCOUNTS.recruiter, ACCOUNTS.hiringManager, ACCOUNTS.interviewer, ACCOUNTS.otherOwner, ACCOUNTS.student].map((e) => login(e).then((r) => r.token)));
    [bilal, talha, ayesha] = await Promise.all([ACCOUNTS.owner, ACCOUNTS.interviewer, ACCOUNTS.student].map((e) => User.findOne({ email: e })));
  });

  // ---------------- search ----------------
  it('done when: “young male developers” is blocked, nothing is searched, and the block is audited', async () => {
    mockAI();
    const r = await api().post('/api/talent/candidates').set(auth(owner)).send({ q: 'young male developers' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ blocked: true, results: [] });
    expect(calls.map(([p]) => p)).toEqual(['/v1/search/interpret']); // never ranked
    expect(await AuditLog.exists({ action: 'search.blocked' })).toBeTruthy();
  });

  it('edited filters can only be the allowed ones, and the query is still checked', async () => {
    mockAI();
    expect((await api().post('/api/talent/candidates').set(auth(owner)).send({ q: '', filters: { skills: ['Node.js'], gender: 'male' } })).status).toBe(400);
    const r = await api().post('/api/talent/candidates').set(auth(owner)).send({ q: 'married developers', filters: { skills: ['Node.js'] } });
    expect(r.body.blocked).toBe(true);
  });

  it('searches only applicants and opted-in talent-pool students, and marks which is which', async () => {
    mockAI();
    const hidden = await User.findOne({ role: 'student', 'consent.talentPool': { $ne: true }, email: { $ne: ACCOUNTS.student } });
    const nexoraJobs = await Job.find({ companyId: bilal.companyId }).select('_id');
    const appliedHidden = await Application.exists({ candidateId: hidden._id, jobId: { $in: nexoraJobs.map((j) => j._id) } });
    const r = await api().post('/api/talent/candidates').set(auth(recruiter)).send({ q: 'Node.js developers' });
    expect(r.status).toBe(200);
    const sent = calls.find(([p]) => p === '/v1/search/rank')[1].candidates.map((c) => c.id);
    const hiddenProfile = await StudentProfile.findOne({ userId: hidden._id });
    if (!appliedHidden) expect(sent).not.toContain(hiddenProfile.seedKey || String(hiddenProfile._id));
    expect(r.body.results.every((x) => x.applicationId || x.talentPool)).toBe(true);
  });

  it('roles without talent search can’t use it', async () => {
    expect((await api().post('/api/talent/candidates').set(auth(hm)).send({ q: 'x' })).status).toBe(403);
    expect((await api().post('/api/talent/candidates').set(auth(interviewer)).send({ q: 'x' })).status).toBe(403);
    expect((await api().post('/api/talent/candidates').set(auth(student)).send({ q: 'x' })).status).toBe(403);
  });

  it('blind review hides names in search results', async () => {
    mockAI();
    await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: true });
    const r = await api().post('/api/talent/candidates').set(auth(recruiter)).send({ q: 'Node.js developers' });
    expect(r.body.results.every((x) => /^Candidate /.test(x.candidate.name))).toBe(true);
    await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: null });
  });

  // ---------------- invitations + rediscovery ----------------
  it('invites a talent-pool student; once only; applying marks the invitation applied', async () => {
    mockAI();
    const poolUser = await User.findOne({ role: 'student', 'consent.talentPool': true, email: { $ne: ACCOUNTS.student } });
    const prof = await StudentProfile.findOne({ userId: poolUser._id });
    const job = await Job.findOne({ companyId: bilal.companyId, status: 'Open', _id: { $nin: (await Application.find({ candidateId: poolUser._id })).map((a) => a.jobId) } });
    const candidateId = prof.seedKey || String(prof._id);
    const jobId = job.seedKey || String(job._id);
    const r = await api().post('/api/talent/invitations').set(auth(recruiter)).send({ candidateId, jobId, message: 'Your Node.js work stood out. Would you like to apply?' });
    expect(r.status).toBe(201);
    expect(await Notification.exists({ userId: poolUser._id, type: 'invitation' })).toBeTruthy();
    expect((await api().post('/api/talent/invitations').set(auth(recruiter)).send({ candidateId, jobId, message: 'again' })).status).toBe(400);
    const list = await api().get('/api/talent/invitations').set(auth(owner));
    expect(list.body.invitations[0]).toMatchObject({ status: 'sent', source: 'search' });
    const t = (await login(poolUser.email)).token;
    const mine = await api().get('/api/me/invitations').set(auth(t));
    expect(mine.body.invitations[0].job.title).toBe(job.title);
    // apply → invitation applied
    await StudentProfile.updateOne({ userId: poolUser._id }, {});
    const applied = await api().post('/api/applications').set(auth(t)).send({ jobId, answers: (job.screening || []).map((s) => ({ q: s.q, a: 'Yes' })) });
    if (applied.status === 201) expect((await Invitation.findOne({ jobId: job._id, candidateId: poolUser._id })).status).toBe('applied');
  });

  it('rediscovery lists talent-pool fits for a job; publishing notifies the team', async () => {
    mockAI();
    const r = await api().get('/api/talent/rediscovery/job-101').set(auth(owner));
    expect(r.status).toBe(200);
    expect(r.body.results.length).toBeLessThanOrEqual(2);
    expect((await api().get('/api/talent/rediscovery/job-101').set(auth(other))).status).toBe(404);
    await startRediscoveryWorker();
    const job = await Job.findOne({ seedKey: 'job-101' });
    await enqueueRediscovery(job);
    await new Promise((ok) => setTimeout(ok, 300));
    expect(await Notification.exists({ userId: bilal._id, title: /already fit/ })).toBeTruthy();
  });

  // ---------------- interviews ----------------
  let ivId;
  it('schedules an interview: moves the application to Interview, sends the student an .ics invite', async () => {
    mockAI();
    const before = outbox.length;
    const { date, time } = tomorrow('11:00');
    const r = await api().post('/api/interviews').set(auth(owner)).send({ applicationId: 'app-1004', date, time, duration: 60, type: 'Technical', mode: 'Google Meet', link: 'https://meet.example.com/abc', interviewerIds: [String(talha._id)] });
    expect(r.status).toBe(201);
    expect(r.body.applicationStage).toBe('Interview');
    expect(r.body.interview).toMatchObject({ date, time, status: 'Scheduled', interviewers: [talha.name] });
    ivId = r.body.interview.id;
    const mail = outbox.slice(before).find((m) => m.to === ACCOUNTS.student);
    expect(mail.attachments[0].content).toMatch(/BEGIN:VCALENDAR[\s\S]*DTSTART:\d{8}T060000Z/); // 11:00 in Karachi = 06:00 UTC
    expect(await Notification.exists({ userId: talha._id, title: /interview panel/ })).toBeTruthy();
    expect((await Application.findOne({ seedKey: 'app-1004' })).stage).toBe('Interview');
  });

  it('refuses past times, outsiders on the panel and other companies', async () => {
    expect((await api().post('/api/interviews').set(auth(owner)).send({ applicationId: 'app-1004', date: '2020-01-01', time: '10:00' })).status).toBe(400);
    const outsider = await User.findOne({ email: ACCOUNTS.otherOwner });
    expect((await api().post('/api/interviews').set(auth(owner)).send({ applicationId: 'app-1004', ...tomorrow(), interviewerIds: [String(outsider._id)] })).status).toBe(400);
    expect((await api().post('/api/interviews').set(auth(other)).send({ applicationId: 'app-1004', ...tomorrow() })).status).toBe(404);
    expect((await api().get(`/api/interviews/${ivId}`).set(auth(other))).status).toBe(404);
    expect((await api().post('/api/interviews').set(auth(interviewer)).send({ applicationId: 'app-1004', ...tomorrow() })).status).toBe(403);
  });

  it('the student sees it (without scorecards), downloads the .ics, confirms and asks for another time', async () => {
    const team = await api().get('/api/interviews').set(auth(recruiter));
    expect(team.body.interviews.find((x) => x.id === ivId).interviewers).toEqual([talha.name]);
    const panel = await api().get('/api/interviews').set(auth(interviewer)); // interviewers see only their panels
    expect(panel.body.interviews.every((x) => x.interviewerIds.includes(String(talha._id)))).toBe(true);
    const list = await api().get('/api/interviews').set(auth(student));
    const iv = list.body.interviews.find((x) => x.id === ivId);
    expect(iv).toBeTruthy();
    expect(iv.scorecards).toBeUndefined();
    const ics = await api().get(`/api/interviews/${ivId}/ics`).set(auth(student));
    expect(ics.headers['content-type']).toMatch(/text\/calendar/);
    expect(ics.text).toMatch(/SUMMARY:Technical interview/);
    const c = await api().post(`/api/interviews/${ivId}/confirm`).set(auth(student));
    expect(c.body.interview.status).toBe('Confirmed');
    expect(await Notification.exists({ userId: bilal._id, title: /confirmed their interview/ })).toBeTruthy();
    const rr = await api().post(`/api/interviews/${ivId}/reschedule-request`).set(auth(student)).send({ ...tomorrow('15:00', 3), reason: 'University exam that morning' });
    expect(rr.body.interview).toMatchObject({ status: 'Reschedule requested' });
    expect(rr.body.interview.rescheduleRequest.reason).toMatch(/exam/);
  });

  it('the recruiter reschedules; the student gets an updated invite', async () => {
    const before = outbox.length;
    await Interview.updateOne({ _id: ivId }, { duration: 90 });
    const panel = (await Interview.findById(ivId)).interviewerIds.map(String);
    const r = await api().patch(`/api/interviews/${ivId}`).set(auth(owner)).send(tomorrow('15:00', 3));
    expect(r.body.interview).toMatchObject({ status: 'Scheduled', time: '15:00', rescheduleRequest: null, duration: 90 });
    // fields the reschedule didn't mention stay as they were (zod 4 would otherwise fill in defaults)
    expect((await Interview.findById(ivId)).interviewerIds.map(String)).toEqual(panel);
    expect(outbox.slice(before).find((m) => m.to === ACCOUNTS.student).attachments[0].content).toMatch(/SEQUENCE:1/);
  });

  it('scorecards: only after the start, only the panel; criteria with dots work; students never see them', async () => {
    expect((await api().post(`/api/interviews/${ivId}/scorecards`).set(auth(interviewer)).send({ ratings: { 'Node.js depth': 4 }, recommendation: 'Yes' })).status).toBe(400);
    await Interview.updateOne({ _id: ivId }, { startsAt: new Date(Date.now() - 3600e3) });
    const r = await api().post(`/api/interviews/${ivId}/scorecards`).set(auth(interviewer)).send({ ratings: { 'Node.js depth': 4, Communication: 5 }, recommendation: 'Yes', notes: 'Explained the aggregation pipeline clearly.' });
    expect(r.status).toBe(200);
    expect(r.body.interview.status).toBe('Completed');
    expect(r.body.interview.scorecards[0]).toMatchObject({ by: talha.name, ratings: { 'Node.js depth': 4, Communication: 5 } });
    // updating replaces the reviewer's own scorecard
    await api().post(`/api/interviews/${ivId}/scorecards`).set(auth(interviewer)).send({ ratings: { 'Node.js depth': 5 }, recommendation: 'Strong yes' });
    expect((await Interview.findById(ivId)).scorecards).toHaveLength(1);
    expect((await api().post(`/api/interviews/${ivId}/scorecards`).set(auth(student)).send({ ratings: { a: 1 }, recommendation: 'No' })).status).toBe(403);
    const s = await api().get(`/api/interviews/${ivId}`).set(auth(student));
    expect(s.body.interview.scorecards).toBeUndefined();
  });

  it('interview kit for the recruiter and prep for the student', async () => {
    mockAI();
    const k = await api().get('/api/applications/app-1004/interview-kit').set(auth(interviewer));
    expect(k.body.kit.criteria).toEqual(['Node.js', 'Communication']);
    const p = await api().get(`/api/interviews/${ivId}/prep`).set(auth(student));
    expect(p.body.prep.technical[0]).toMatchObject({ q: 'Q1', strong: 'a.' });
    expect((await api().get('/api/applications/app-1004/interview-kit').set(auth(other))).status).toBe(404);
  });

  it('reminders go out once, 24 hours ahead', async () => {
    const app = await Application.findOne({ seedKey: 'app-1004' });
    const iv = await Interview.create({ applicationId: app._id, jobId: app.jobId, companyId: bilal.companyId, candidateId: app.candidateId, startsAt: new Date(Date.now() + 5 * 3600e3), interviewerIds: [talha._id], createdBy: bilal._id });
    const a = await sendInterviewReminders();
    expect(a.sent).toBeGreaterThanOrEqual(1);
    expect(await Notification.exists({ userId: app.candidateId, title: 'Interview tomorrow' })).toBeTruthy();
    expect((await sendInterviewReminders()).sent).toBe(0);
    expect((await Interview.findById(iv._id)).reminderSentAt).toBeTruthy();
  });

  // ---------------- messages ----------------
  let threadId;
  it('recruiter messages an applicant; the student is notified, reads and replies; unread flips each way', async () => {
    const before = outbox.length;
    const r = await api().post('/api/messages/threads').set(auth(owner)).send({ applicationId: 'app-1004', text: 'Hi Ayesha, could we do a short call this week?' });
    expect(r.status).toBe(201);
    threadId = r.body.thread.id;
    expect(outbox.slice(before).some((m) => m.to === ACCOUNTS.student)).toBe(true);
    expect((await api().get('/api/messages/unread').set(auth(student))).body.unread).toBeGreaterThan(0);
    const t = await api().get(`/api/messages/threads/${threadId}`).set(auth(student));
    expect(t.body.messages.at(-1)).toMatchObject({ text: 'Hi Ayesha, could we do a short call this week?', mine: false });
    expect((await Thread.findById(threadId)).unreadFor).toHaveLength(0);
    const reply = await api().post(`/api/messages/threads/${threadId}/messages`).set(auth(student)).send({ text: 'Yes, Thursday works.' });
    expect(reply.status).toBe(201);
    expect((await Thread.findById(threadId)).unreadByCompany).toBe(true);
    expect(await Notification.exists({ userId: bilal._id, title: `New message from ${ayesha.name}` })).toBeTruthy();
    const threads = await api().get('/api/messages/threads').set(auth(recruiter));
    expect(threads.body.threads.find((x) => x.id === threadId)).toMatchObject({ unread: true, lastText: 'Yes, Thursday works.' });
  });

  it('only the two sides can read a conversation; students can’t start one', async () => {
    const otherStudent = await User.findOne({ role: 'student', email: { $ne: ACCOUNTS.student } });
    const t = (await login(otherStudent.email)).token;
    expect((await api().get(`/api/messages/threads/${threadId}`).set(auth(t))).status).toBe(404);
    expect((await api().get(`/api/messages/threads/${threadId}`).set(auth(other))).status).toBe(404);
    expect((await api().post('/api/messages/threads').set(auth(student)).send({ applicationId: 'app-1004', text: 'hi' })).status).toBe(403);
  });

  it('AI drafts use the stage and the next interview; templates start with three defaults and are editable', async () => {
    mockAI();
    const d = await api().post('/api/messages/draft').set(auth(owner)).send({ applicationId: 'app-1004' });
    expect(d.body.kind).toBe('interview');
    expect(d.body.draft.body).toMatch(/^Hi Ayesha, about Software Engineer/);
    const t = await api().get('/api/companies/me/email-templates').set(auth(recruiter));
    expect(t.body.templates.map((x) => x.name)).toEqual(['Interview invitation', 'Application received', 'Not selected']);
    const c = await api().post('/api/companies/me/email-templates').set(auth(recruiter)).send({ name: 'Offer call', subject: 'Offer', body: 'Hi {{first_name}}, let’s talk about the offer.' });
    expect(c.status).toBe(201);
    const u = await api().put(`/api/companies/me/email-templates/${c.body.template.id}`).set(auth(recruiter)).send({ name: 'Offer call', subject: 'Offer', body: 'Hi {{first_name}}, call tomorrow?' });
    expect(u.body.template.body).toMatch(/call tomorrow/);
    expect((await api().put(`/api/companies/me/email-templates/${c.body.template.id}`).set(auth(other)).send({ name: 'x x', body: 'hello' })).status).toBe(404);
    expect((await api().delete(`/api/companies/me/email-templates/${c.body.template.id}`).set(auth(recruiter))).status).toBe(200);
  });

  // ---------------- overview ----------------
  it('recruiter overview: numbers and priorities from the company’s own pipeline', async () => {
    mockAI();
    const r = await api().get('/api/recruiter/dashboard').set(auth(owner));
    expect(r.status).toBe(200);
    expect(r.body.openJobs).toBeGreaterThan(0);
    expect(r.body.weekly).toHaveLength(8);
    expect(r.body.priorities).toHaveProperty('review');
    expect((await api().get('/api/recruiter/dashboard').set(auth(student))).status).toBe(403);
  });
});
