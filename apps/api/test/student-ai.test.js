import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS, outbox } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { Job, Resume, ResumeReport, RecoFeedback, RewriteDecision, StudentProfile, User, Notification } from '../src/models/index.js';
import { runWeeklyDigest } from '../src/modules/student-ai/student-ai.service.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const calls = [];
// AI stand-ins with the AI service's shapes; recommend ranks by the cached match total it is given.
const mockAI = () => vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body }) => {
  calls.push([path, body]);
  if (path === '/v1/analyze/resume') return { overall: body.candidate.summary.length > 100 ? 85 : 70, ats: body.layout ? 90 : null, sections: [], checks: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}` })), recommendations: [], summaryLine: 'ok', version: '1.0.0' };
  if (path === '/v1/generate/rewrite') return { summaries: [{ tone: 'Concise', text: 'Backend engineer · [number] APIs' }], bullets: [], meta: { method: 'template' } };
  if (path === '/v1/match/batch') return { engineVersion: '2.0.0', results: (body.pairs || body.candidates.flatMap((_, ci) => body.jobs.map((__, ji) => [ci, ji]))).map(([ci, ji]) => ({ candidateId: body.candidates[ci].id, jobId: body.jobs[ji].id, match: { total: 60 + (body.jobs[ji].id.charCodeAt(body.jobs[ji].id.length - 1) % 30), tier: 'Strong', components: [] } })) };
  if (path === '/v1/recommend') {
    const down = new Set(body.feedback.down); const skip = new Set([...down, ...body.applied]);
    return { items: body.jobs.filter((j) => !skip.has(j.id)).map((j) => ({ jobId: j.id, score: body.matches[j.id]?.total ?? 0, match: { total: body.matches[j.id]?.total ?? 0, tier: (body.matches[j.id]?.total ?? 0) >= 80 ? 'Strong' : 'Possible' }, reasons: ['r'] })).sort((a, b) => b.score - a.score).slice(0, body.limit), version: '1.0.0' };
  }
  if (path === '/v1/career') return { readiness: [], direction: null, gaps: [{ skill: 'Docker', jobs: [body.jobs[0].id], must: 1, unlocks: 1 }], whatIf: body.whatIf.length ? { skills: body.whatIf, rows: [{ jobId: body.jobs[0].id, before: 60, after: 70 }] } : null, plan: [] };
  if (path === '/v1/match/external') return { job: { id: 'external', title: 'Pasted', requirements: { mustHave: ['Node.js'] } }, match: { total: 77 } };
  if (path === '/v1/generate/tailor') return { summary: `For ${body.company}`, emphasize: [], missing: [] };
  throw Object.assign(new Error('unexpected'), { code: 'AI_UNREACHABLE' });
});

describe.skipIf(!dbUri)('student AI (Phase 7)', () => {
  useDatabase();
  afterEach(() => { vi.restoreAllMocks(); calls.length = 0; });
  let student; let recruiter; let ayesha;
  beforeAll(async () => {
    await Job.updateMany({}, { deadline: new Date('2099-01-01') });
    [student, recruiter] = await Promise.all([ACCOUNTS.student, ACCOUNTS.owner].map((e) => login(e).then((r) => r.token)));
    ayesha = await User.findOne({ email: ACCOUNTS.student });
  });

  it('analyses the default resume, caches the report per profile version, and stores the scores on the resume', async () => {
    mockAI();
    const a = await api().get('/api/me/resume-analysis').set(auth(student));
    expect(a.status).toBe(200);
    expect(a.body.report.cached).toBe(false);
    expect(a.body.basis).toBe('profile'); // seeded demo resumes have no uploaded file → no layout facts
    const b = await api().get('/api/me/resume-analysis').set(auth(student));
    expect(b.body.report.cached).toBe(true);
    expect(calls.filter(([p]) => p === '/v1/analyze/resume')).toHaveLength(1);
    const def = await Resume.findOne({ userId: ayesha._id, isDefault: true });
    expect(def.scores.overall).toBe(a.body.report.overall);
    // a profile edit = new profile version = a fresh report
    await api().patch('/api/me/profile').set(auth(student)).send({ summary: 'Backend engineer with 1.5 years building REST APIs in Node.js and MongoDB for a logistics platform used by 40+ fleet operators. Looking for a Backend Engineer role.' });
    const c = await api().get('/api/me/resume-analysis').set(auth(student));
    expect(c.body.report.cached).toBe(false);
    expect(await ResumeReport.countDocuments({ userId: ayesha._id })).toBe(2);
    const h = await api().get('/api/me/resume-analysis/history').set(auth(student));
    expect(h.body.history.length).toBeGreaterThan(0);
  });

  it('uses the layout facts of an uploaded file for the ATS checks', async () => {
    mockAI();
    const r = await Resume.findOne({ userId: ayesha._id, isDefault: true });
    await Resume.updateOne({ _id: r._id }, { parsedAt: new Date(), parsed: { ...(r.parsed || {}), layout: { method: 'pdf', columns: 1, pages: 1, words: 400, headings: ['summary'], bulletSymbols: ['•'], unreadableGlyphs: 0 } } });
    const a = await api().get('/api/me/resume-analysis').set(auth(student));
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.basis).toBe('file');
    expect(calls.find(([p]) => p === '/v1/analyze/resume')[1].layout.columns).toBe(1);
  });

  it('only students can use it; AI down gives a clear 503', async () => {
    expect((await api().get('/api/me/resume-analysis').set(auth(recruiter))).status).toBe(403);
    await ResumeReport.deleteMany({});
    vi.spyOn(aiClient, 'call').mockRejectedValue(Object.assign(new Error('down'), { code: 'AI_UNREACHABLE' }));
    const res = await api().get('/api/me/resume-analysis').set(auth(student));
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/AI service isn’t available/);
  });

  it('a rewrite with [placeholders] can’t be applied; a filled one updates the profile and is recorded', async () => {
    mockAI();
    const r = await api().post('/api/me/rewrites').set(auth(student)).send({});
    expect(r.body.summaries[0].text).toMatch(/\[number\]/);
    const refused = await api().post('/api/me/rewrites/apply').set(auth(student)).send({ kind: 'summary', text: r.body.summaries[0].text, suggested: r.body.summaries[0].text });
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/placeholders/);
    const ok = await api().post('/api/me/rewrites/apply').set(auth(student)).send({ kind: 'summary', text: 'Backend engineer · 14 APIs', suggested: r.body.summaries[0].text, method: 'template' });
    expect(ok.status).toBe(200);
    expect(ok.body.profile.summary).toBe('Backend engineer · 14 APIs');
    expect(await RewriteDecision.findOne({ userId: ayesha._id, kind: 'summary' })).toMatchObject({ decision: 'accepted', edited: true });
  });

  it('applies a bullet rewrite to the exact line, and refuses when the line has changed', async () => {
    const profile = await StudentProfile.findOne({ userId: ayesha._id });
    const before = profile.experience[0].bullets[0];
    const ok = await api().post('/api/me/rewrites/apply').set(auth(student)).send({ kind: 'bullet', before, text: `${before} (rewritten)` });
    expect(ok.status).toBe(200);
    expect(ok.body.profile.experience[0].bullets[0]).toBe(`${before} (rewritten)`);
    expect(ok.body.profile.experience[0].bullets.length).toBe(profile.experience[0].bullets.length);
    expect((await api().post('/api/me/rewrites/apply').set(auth(student)).send({ kind: 'bullet', before, text: 'x' })).status).toBe(400);
    expect((await api().post('/api/me/rewrites/apply').set(auth(student)).send({ kind: 'bullet', decision: 'dismissed', before: 'y', suggested: 'z' })).status).toBe(200);
  });

  it('recommendations use cached match scores, leave out applied jobs, and remember thumbs up/down', async () => {
    mockAI();
    const a = await api().get('/api/me/recommendations').set(auth(student));
    expect(a.status).toBe(200);
    expect(a.body.items.length).toBeGreaterThan(0);
    expect(a.body.items[0].job.title).toBeTruthy();
    const sent = calls.find(([p]) => p === '/v1/recommend')[1];
    expect(Object.keys(sent.matches).length).toBeGreaterThan(0);
    expect(sent.applied).toContain('job-101'); // Ayesha applied to job-101 in the seed
    const top = a.body.items[0].jobId;
    const fb = await api().put(`/api/me/recommendations/${top}/feedback`).set(auth(student)).send({ value: 'down' });
    expect(fb.body.feedback.down).toContain(top);
    const b = await api().get('/api/me/recommendations').set(auth(student));
    expect(b.body.items.map((x) => x.jobId)).not.toContain(top);
    await api().put(`/api/me/recommendations/${top}/feedback`).set(auth(student)).send({ value: null });
    expect(await RecoFeedback.countDocuments({ userId: ayesha._id })).toBe(0);
    expect((await api().put('/api/me/recommendations/job-999/feedback').set(auth(student)).send({ value: 'up' })).status).toBe(404);
  });

  it('career assistant passes what-if skills; Match Lab scores a pasted job; tailor names the company', async () => {
    mockAI();
    const c = await api().get('/api/me/career?whatIf=Docker,AWS').set(auth(student));
    expect(c.status).toBe(200);
    expect(calls.find(([p]) => p === '/v1/career')[1].whatIf).toEqual(['Docker', 'AWS']);
    expect(c.body.gaps[0].jobs[0].title).toBeTruthy();
    expect(c.body.whatIf.rows[0].job.title).toBeTruthy();
    expect((await api().post('/api/me/match-lab/external').set(auth(student)).send({ text: 'short' })).status).toBe(400);
    const m = await api().post('/api/me/match-lab/external').set(auth(student)).send({ text: 'Backend Engineer. We need Node.js, Express.js and MongoDB. Docker is a plus. 2 years.' });
    expect(m.body.match.total).toBe(77);
    const t = await api().post('/api/me/tailor').set(auth(student)).send({ jobId: 'job-101' });
    expect(t.body.summary).toBe('For Nexora Technologies');
  });

  it('dashboard summarises profile completeness, applications, matches, resume score and top picks', async () => {
    mockAI();
    const d = await api().get('/api/me/dashboard').set(auth(student));
    expect(d.status).toBe(200);
    expect(d.body.completeness.pct).toBeGreaterThan(0);
    expect(d.body.applications.total).toBeGreaterThan(0);
    expect(d.body.recommendations.length).toBeLessThanOrEqual(3);
  });

  it('weekly digest: once a week, only to students who allow it, with their top picks', async () => {
    mockAI();
    await User.updateMany({ role: 'student' }, { lastDigestAt: null });
    const other = await User.findOne({ role: 'student', email: { $ne: ACCOUNTS.student } });
    await User.updateOne({ _id: other._id }, { 'notificationPrefs.digest': false });
    const before = outbox.length;
    const r = await runWeeklyDigest(new Date());
    expect(r.sent).toBeGreaterThan(0);
    expect(await Notification.exists({ userId: ayesha._id, title: /Your weekly job picks/ })).toBeTruthy();
    expect(await Notification.exists({ userId: other._id, title: /Your weekly job picks/ })).toBeFalsy();
    expect(outbox.slice(before).some((m) => m.to === ACCOUNTS.student && /weekly HireMind job picks/.test(m.subject))).toBe(true);
    const again = await runWeeklyDigest(new Date());
    expect(again.considered).toBe(0); // not again within the week
  });
});
