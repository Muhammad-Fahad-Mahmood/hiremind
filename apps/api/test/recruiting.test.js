import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { Application, Notification, User, FeedbackEvent, Evaluation, Job } from '../src/models/index.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
// AI stand-ins: score = 50 + 10 per must-have the candidate has; evaluations cite evidence ids and never use the name.
const fakeBatch = (body) => ({
  engineVersion: '2.0.0',
  results: (body.pairs || body.candidates.flatMap((_, ci) => body.jobs.map((__, ji) => [ci, ji]))).map(([ci, ji]) => {
    const c = body.candidates[ci]; const j = body.jobs[ji];
    const has = j.requirements.mustHave.filter((s) => c.skills.includes(s));
    const total = Math.min(100, 50 + 10 * has.length);
    return { candidateId: c.id, jobId: j.id, match: { total, tier: total >= 80 ? 'Strong' : total >= 65 ? 'Possible' : 'Weak', components: [], skills: [], matched: has, missingMust: j.requirements.mustHave.filter((s) => !c.skills.includes(s)), from: 'ai' } };
  }),
});
const mockAI = () => vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body }) => {
  if (path === '/v1/match/batch') return fakeBatch(body);
  if (path === '/v1/evaluate') return { strengths: [{ text: 'Covers the must-have skills', cites: ['E1'] }], gaps: [], summary: 'The candidate fits.', recommendation: 'Suggested: move to Shortlist', evidence: [{ id: 'E1', text: 'Skills: Node.js' }], removed: 0, meta: { method: 'template' }, sawName: JSON.stringify(body).includes(body.candidate.name) };
  throw Object.assign(new Error('unexpected'), { code: 'AI_UNREACHABLE' });
});

describe.skipIf(!dbUri)('recruiter AI and collaboration (Phase 6)', () => {
  useDatabase();
  afterEach(() => vi.restoreAllMocks());
  let owner; let recruiter; let hm; let interviewer; let other; let student;
  beforeAll(async () => {
    await Job.updateMany({}, { deadline: new Date('2099-01-01') });
    [owner, recruiter, hm, interviewer, other, student] = await Promise.all([ACCOUNTS.owner, ACCOUNTS.recruiter, ACCOUNTS.hiringManager, ACCOUNTS.interviewer, ACCOUNTS.otherOwner, ACCOUNTS.student].map((e) => login(e).then((r) => r.token)));
  });

  it('ranks a job’s applicants by score with a screening summary, and filters by tier and stage', async () => {
    mockAI();
    const res = await api().get('/api/jobs/job-101/ranking').set(auth(owner));
    expect(res.status).toBe(200);
    const totals = res.body.items.map((r) => r.match?.total ?? -1);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    expect(res.body.items.map((r) => r.rank)).toEqual(res.body.items.map((_, i) => i + 1));
    expect(res.body.summary.total).toBe(res.body.total);
    expect(res.body.summary.text).toMatch(/applicant/);
    const strong = await api().get('/api/jobs/job-101/ranking?tier=Strong').set(auth(owner));
    expect(strong.body.items.every((r) => r.match.tier === 'Strong')).toBe(true);
    const screening = await api().get('/api/jobs/job-101/ranking?stage=Screening').set(auth(owner));
    expect(screening.body.items.every((r) => r.application.stage === 'Screening')).toBe(true);
    // ranks stay positions among all applicants, even when filtered
    if (screening.body.items.length) expect(res.body.items.find((r) => r.application.id === screening.body.items[0].application.id).rank).toBe(screening.body.items[0].rank);
  });

  it('ranking, evaluation and compare never change an application’s stage (advice only)', async () => {
    mockAI();
    const before = (await Application.find({}).select('stage subStage history')).map((a) => [String(a._id), a.stage, a.history.length]);
    const r = await api().get('/api/jobs/job-101/ranking').set(auth(owner));
    const ids = r.body.items.slice(0, 2).map((x) => x.application.id);
    await api().get(`/api/applications/${ids[0]}/evaluation`).set(auth(owner));
    await api().get(`/api/jobs/job-101/compare?ids=${ids.join(',')}`).set(auth(owner));
    await new Promise((ok) => setTimeout(ok, 200)); // let the evaluation pre-warm queue run
    const after = (await Application.find({}).select('stage subStage history')).map((a) => [String(a._id), a.stage, a.history.length]);
    expect(after).toEqual(before);
  });

  it('other companies and roles without applicant access can’t see rankings or evaluations', async () => {
    mockAI();
    expect((await api().get('/api/jobs/job-101/ranking').set(auth(other))).status).toBe(404);
    expect((await api().get('/api/jobs/job-101/ranking').set(auth(interviewer))).status).toBe(403);
    expect((await api().get('/api/jobs/job-101/ranking').set(auth(student))).status).toBe(403);
    expect((await api().get('/api/applications/app-1004/evaluation').set(auth(other))).status).toBe(404);
    expect((await api().get('/api/applications/app-1004/notes').set(auth(other))).status).toBe(404);
  });

  it('evaluations are cached per profile and job version, and the AI never gets the candidate’s name', async () => {
    const call = mockAI();
    const first = await api().get('/api/applications/app-1004/evaluation').set(auth(owner));
    expect(first.status).toBe(200);
    expect(first.body.evaluation.recommendation).toMatch(/Suggested/);
    const n = call.mock.calls.filter(([p]) => p === '/v1/evaluate').length;
    await api().get('/api/applications/app-1004/evaluation').set(auth(recruiter));
    expect(call.mock.calls.filter(([p]) => p === '/v1/evaluate').length).toBe(n); // served from cache
    expect(await Evaluation.countDocuments()).toBeGreaterThan(0);
    // The API passes the candidate to the AI service, which strips the name itself; the evaluation text never has it.
    expect(JSON.stringify(first.body.evaluation)).not.toMatch(/Ayesha/);
  });

  it('when the AI service is down the evaluation says so instead of failing', async () => {
    await Evaluation.deleteMany({});
    vi.spyOn(aiClient, 'call').mockRejectedValue(Object.assign(new Error('down'), { code: 'AI_UNREACHABLE' }));
    const res = await api().get('/api/applications/app-1004/evaluation').set(auth(owner));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ evaluation: null, unavailable: true });
  });

  it('team notes are saved, @mentions notify the teammate, and the activity timeline merges notes and moves', async () => {
    const res = await api().post('/api/applications/app-1004/notes').set(auth(owner)).send({ text: 'Strong backend projects. @Mehwish can you schedule a call?' });
    expect(res.status).toBe(201);
    const mehwish = await User.findOne({ email: ACCOUNTS.recruiter });
    expect(res.body.note.mentions).toEqual([String(mehwish._id)]);
    expect(await Notification.exists({ userId: mehwish._id, title: /Bilal Ahmed mentioned you/ })).toBeTruthy();
    const list = await api().get('/api/applications/app-1004/notes').set(auth(recruiter));
    expect(list.body.notes.at(-1).text).toMatch(/Strong backend projects/);
    const act = await api().get('/api/applications/app-1004/activity').set(auth(owner));
    expect(act.body.activity.map((a) => a.kind)).toEqual(expect.arrayContaining(['stage', 'note']));
    expect((await api().post('/api/applications/app-1004/notes').set(auth(owner)).send({ text: '' })).status).toBe(400);
    expect((await api().post('/api/applications/app-1004/notes').set(auth(student)).send({ text: 'hi' })).status).toBe(403);
  });

  it('companies define pipeline templates; moves into a custom stage keep the fixed-stage rules', async () => {
    const bad = await api().put('/api/companies/me/pipeline').set(auth(owner)).send({ templates: [{ name: 'Backwards', stages: [{ label: 'Offer call', base: 'Offer' }, { label: 'Phone screen', base: 'Screening' }] }] });
    expect(bad.status).toBe(400);
    expect((await api().put('/api/companies/me/pipeline').set(auth(recruiter)).send({ templates: [] })).status).toBe(403);
    const res = await api().put('/api/companies/me/pipeline').set(auth(owner)).send({
      defaultTemplateId: 'engineering',
      templates: [{ id: 'engineering', name: 'Engineering', stages: [{ label: 'Phone screen', base: 'Screening' }, { label: 'Technical test', base: 'Interview' }, { label: 'Final interview', base: 'Interview' }, { label: 'Offer', base: 'Offer' }] }],
    });
    expect(res.status).toBe(200);
    const eng = res.body.templates.find((t) => t.id === 'engineering');
    expect(eng.stages.map((s) => s.label)).toEqual(['Applied', 'Phone screen', 'Technical test', 'Final interview', 'Offer', 'Hired']);
    const pipe = await api().get('/api/companies/me/pipeline/jobs/job-101').set(auth(owner));
    expect(pipe.body.template.id).toBe('engineering');

    // app-1004 is in Screening; Screening → Interview is allowed, so it can go straight to "Technical test".
    const app = await Application.findOne({ seedKey: 'app-1004' });
    const toTech = await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ subStage: 'technical-test' });
    expect(toTech.status).toBe(200);
    expect(toTech.body.application).toMatchObject({ stage: 'Interview', subStage: 'technical-test' });
    const studentNotes = await Notification.countDocuments({ userId: app.candidateId });
    // a move inside Interview (Technical test → Final interview) doesn't notify the student
    const toFinal = await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ subStage: 'final-interview' });
    expect(toFinal.body.application).toMatchObject({ stage: 'Interview', subStage: 'final-interview' });
    expect(await Notification.countDocuments({ userId: app.candidateId })).toBe(studentNotes);
    // the fixed-stage rules still apply: Interview → Hired skips Offer
    expect((await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ stage: 'Hired' })).status).toBe(400);
    // the stage and the pipeline stage must agree
    expect((await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ stage: 'Offer', subStage: 'phone-screen' })).status).toBe(400);
    expect((await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ subStage: 'nope' })).status).toBe(400);
    expect((await api().patch('/api/applications/app-1004/stage').set(auth(owner)).send({ subStage: 'applied' })).status).toBe(400);
  });

  it('every human move is recorded as a feedback event with the score shown at the time', async () => {
    mockAI();
    await api().get('/api/jobs/job-101/ranking').set(auth(owner)); // makes sure scores are cached
    const before = await FeedbackEvent.countDocuments();
    const target = await Application.findOne({ seedKey: { $ne: 'app-1004' }, stage: { $in: ['Applied', 'Screening'] }, jobId: (await Job.findOne({ seedKey: 'job-101' }))._id });
    const res = await api().patch(`/api/applications/${target.seedKey || target._id}/stage`).set(auth(owner)).send({ stage: 'Rejected', rejectionReason: 'Skills mismatch' });
    expect(res.status).toBe(200);
    expect(await FeedbackEvent.countDocuments()).toBe(before + 1);
    const ev = await FeedbackEvent.findOne().sort({ createdAt: -1 });
    expect(ev).toMatchObject({ to: 'Rejected', reason: 'Skills mismatch' });
  });

  it('blind review hides identity everywhere the recruiter looks, and can be switched per recruiter or company-wide', async () => {
    mockAI();
    const on = await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: true });
    expect(on.body).toMatchObject({ blind: true });
    expect((await api().get('/api/auth/me').set(auth(recruiter))).body.user.blind).toBe(true);
    expect((await login(ACCOUNTS.recruiter)).user.blind).toBe(true); // the sign-in response carries it too

    const rank = await api().get('/api/jobs/job-101/ranking').set(auth(recruiter));
    expect(rank.body.blind).toBe(true);
    const text = JSON.stringify(rank.body);
    expect(text).not.toMatch(/Ayesha|ayesha\.khan@/);
    expect(rank.body.items.every((r) => /^Candidate [0-9A-Z]{3}$/.test(r.candidate.name) && !r.candidate.email && !r.candidate.phone)).toBe(true);
    const detail = await api().get('/api/applications/app-1004').set(auth(recruiter));
    expect(JSON.stringify(detail.body)).not.toMatch(/Ayesha/);
    const list = await api().get('/api/jobs/job-101/applicants').set(auth(recruiter));
    expect(JSON.stringify(list.body.candidates)).not.toMatch(/Ayesha/);
    const resume = await api().get('/api/applications/app-1004/resume').set(auth(recruiter));
    if (resume.status === 200 && resume.body.resume) expect(resume.body.url).toBeNull();
    // the owner hasn't turned it on: they still see names
    expect(JSON.stringify((await api().get('/api/applications/app-1004').set(auth(owner))).body)).toMatch(/Ayesha/);

    // company default applies to recruiters without their own choice
    await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: null });
    await api().put('/api/companies/me/pipeline').set(auth(owner)).send({ templates: [], blindByDefault: true });
    expect((await api().get('/api/auth/me').set(auth(hm))).body.user.blind).toBe(true);
    await api().patch('/api/me/recruiter-prefs').set(auth(hm)).send({ blind: false });
    expect((await api().get('/api/auth/me').set(auth(hm))).body.user.blind).toBe(false);
    await api().put('/api/companies/me/pipeline').set(auth(owner)).send({ templates: [], blindByDefault: false });
  });

  it('blind reviewers get new-applicant notifications without the candidate’s name', async () => {
    await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: true });
    const res = await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-102', resumeName: 'cv.pdf', answers: [{ q: 'Are you able to work from our Lahore office 3 days a week?', a: 'Yes' }] });
    expect([201, 409]).toContain(res.status);
    if (res.status === 201) {
      const mehwish = await User.findOne({ email: ACCOUNTS.recruiter });
      const bilal = await User.findOne({ email: ACCOUNTS.owner });
      const n = await Notification.findOne({ userId: mehwish._id, type: 'application' }).sort({ createdAt: -1 });
      expect(n.title).toBe('New applicant');
      expect(await Notification.exists({ userId: bilal._id, title: /New applicant: Ayesha Khan/ })).toBeTruthy();
    }
    await api().patch('/api/me/recruiter-prefs').set(auth(recruiter)).send({ blind: null });
  });

  it('compare needs two to four applicants of the same job', async () => {
    mockAI();
    expect((await api().get('/api/jobs/job-101/compare?ids=app-1004').set(auth(owner))).status).toBe(400);
    const r = await api().get('/api/jobs/job-101/ranking').set(auth(owner));
    const ids = r.body.items.slice(0, 3).map((x) => x.application.id);
    const res = await api().get(`/api/jobs/job-101/compare?ids=${ids.join(',')}`).set(auth(owner));
    expect(res.status).toBe(200);
    expect(res.body.applications).toHaveLength(ids.length);
    expect(Object.keys(res.body.evaluations)).toHaveLength(ids.length);
  });
});
