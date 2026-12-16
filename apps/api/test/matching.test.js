import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { getQueue } from '../src/lib/queue.js';
import { RESCORE, startRescoreWorker } from '../src/modules/matching/matching.service.js';
import { MatchResult, Job, StudentProfile, Application, User } from '../src/models/index.js';
import * as realtime from '../src/lib/realtime.js';
import { publicJobFilter } from '../src/modules/jobs/jobs.service.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
// Stand-in for the AI service's /v1/match/batch: score = number of the job's must-haves the candidate has.
const fakeBatch = (body) => ({
  engineVersion: '2.1.0',
  results: (body.pairs || body.candidates.flatMap((_, ci) => body.jobs.map((__, ji) => [ci, ji]))).map(([ci, ji]) => {
    const c = body.candidates[ci]; const j = body.jobs[ji];
    const total = Math.min(100, 50 + 10 * j.requirements.mustHave.filter((s) => c.skills.includes(s)).length);
    return { candidateId: c.id, jobId: j.id, match: { total, tier: total >= 80 ? 'Strong' : total >= 65 ? 'Possible' : 'Weak', components: [], skills: [], from: 'ai' } };
  }),
});
const mockAI = () => vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body }) => {
  if (path === '/v1/match/batch') return fakeBatch(body);
  if (path === '/v1/jd/check') return { blocked: /male candidates only/i.test(body.summary), bias: [{ word: 'Male candidates only', severity: 'block' }] };
  if (path === '/v1/jd/parse') return { requirements: { mustHave: ['SQL'] }, meta: { method: 'rules' } };
  throw Object.assign(new Error('unexpected'), { code: 'AI_UNREACHABLE' });
});

describe.skipIf(!dbUri)('matching (C4) and job-description AI', () => {
  useDatabase();
  afterEach(() => vi.restoreAllMocks());
  let student; let owner; let interviewer;
  beforeAll(async () => {
    await startRescoreWorker();
    [student, owner, interviewer] = await Promise.all([ACCOUNTS.student, ACCOUNTS.owner, ACCOUNTS.interviewer].map((e) => login(e).then((r) => r.token)));
  });

  it('concurrent requests for the same matches ask the AI service once (Phase 11 load test)', async () => {
    await MatchResult.deleteMany({});
    let release;
    const gate = new Promise((r) => { release = r; });
    const call = vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body }) => { await gate; return fakeBatch(body); });
    const requests = [0, 1, 2, 3, 4].map(() => api().post('/api/me/matches').set(auth(student)).send({}));
    const sent = Promise.all(requests.map((r) => r.then((x) => x)));
    await new Promise((r) => setTimeout(r, 300));
    release();
    const res = await sent;
    expect(res.every((r) => r.status === 200)).toBe(true);
    expect(new Set(res.map((r) => JSON.stringify(r.body.matches))).size).toBe(1);
    expect(call.mock.calls.filter(([p]) => p === '/v1/match/batch').length).toBe(1);
  });

  it('scores every open job for the student, keyed by the web app ids, and caches the results', async () => {
    const call = mockAI();
    const res = await api().post('/api/me/matches').set(auth(student)).send({});
    expect(res.status).toBe(200);
    expect(res.body.profileId).toBe('cand-001');
    const m101 = res.body.matches.find((m) => m.jobId === 'job-101');
    expect(m101.match).toMatchObject({ from: 'ai' });
    const applied = (await Application.find({ candidateId: (await User.findOne({ email: ACCOUNTS.student }))._id })).map((a) => String(a.jobId));
    const expected = new Set([...(await Job.find(publicJobFilter())).map((j) => String(j._id)), ...applied]);
    expect(res.body.matches.length).toBe(expected.size); // every open job + every job she applied to
    const calls = call.mock.calls.length;
    await api().post('/api/me/matches').set(auth(student)).send({});
    expect(call.mock.calls.length).toBe(calls); // served from cache
    expect(await MatchResult.countDocuments()).toBe(res.body.matches.length);
  });

  it('a profile edit invalidates the cache, re-scores in the background and tells open tabs', async () => {
    mockAI();
    const emit = vi.spyOn(realtime, 'emitToUser');
    const before = (await api().post('/api/me/matches').set(auth(student)).send({ jobIds: ['job-103'] })).body.matches[0].match.total;
    const { skills } = await StudentProfile.findOne({ seedKey: 'cand-001' });
    await api().patch('/api/me/profile').set(auth(student)).send({ skills: [...skills, 'Kubernetes', 'AWS', 'CI/CD', 'Linux'] }).expect(200);
    await (await getQueue(RESCORE)).drained();
    expect(emit).toHaveBeenCalledWith(expect.anything(), 'matches.updated', { scope: 'me' });
    const after = (await api().post('/api/me/matches').set(auth(student)).send({ jobIds: ['job-103'] })).body.matches[0].match.total;
    expect(after).toBeGreaterThan(before);
    const cached = await MatchResult.findOne({ jobId: (await Job.findOne({ seedKey: 'job-103' }))._id });
    expect(cached.profileVersion).toBe((await StudentProfile.findOne({ seedKey: 'cand-001' })).profileVersion);
  });

  it('returns null scores (not an error) when the AI service is down, so the browser falls back', async () => {
    vi.spyOn(aiClient, 'call').mockRejectedValue(Object.assign(new Error('down'), { code: 'AI_UNREACHABLE' }));
    await StudentProfile.updateOne({ seedKey: 'cand-001' }, { $inc: { profileVersion: 1 } }); // force a cache miss
    const res = await api().post('/api/me/matches').set(auth(student)).send({ jobIds: ['job-101'] });
    expect(res.status).toBe(200);
    expect(res.body.matches[0]).toMatchObject({ jobId: 'job-101', match: null });
  });

  it('recruiters get applicant scores with the applicants list', async () => {
    mockAI();
    const res = await api().get('/api/jobs/job-101/applicants').set(auth(owner));
    expect(Object.keys(res.body.matches)).toEqual(res.body.applications.map((a) => a.id));
    expect(res.body.matches['app-1004']).toMatchObject({ from: 'ai' });
    const all = await api().get('/api/companies/me/applications').set(auth(owner));
    expect(all.body.matches['app-1004']).toBeTruthy();
  });

  it('publishing is blocked for discriminatory wording, and the job must be confirmed first', async () => {
    mockAI();
    const draft = { title: 'Sales Engineer', summary: 'Male candidates only. Sell our SaaS product to logistics firms across Pakistan.', responsibilities: ['Demo the product'],
      requirements: { mustHave: ['Communication'], niceToHave: [], minYears: 1, educationLevel: 'Bachelor', educationFields: [] }, requirementsConfirmed: true };
    const created = await api().post('/api/jobs').set(auth(owner)).send(draft);
    expect(created.body.job.requirementsConfirmed).toBe(true);
    const res = await api().post(`/api/jobs/${created.body.job.id}/status`).set(auth(owner)).send({ status: 'Open' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/discriminatory wording.*Male candidates only/);
    await api().patch(`/api/jobs/${created.body.job.id}`).set(auth(owner)).send({ summary: 'Sell our SaaS product to logistics firms across Pakistan.' });
    expect((await api().post(`/api/jobs/${created.body.job.id}/status`).set(auth(owner)).send({ status: 'Open' })).status).toBe(200);
  });

  it('changing requirements needs confirming again; saving them unchanged keeps the confirmation', async () => {
    const j = await Job.findOne({ seedKey: 'job-102' });
    const reqs = { mustHave: j.requirements.mustHave, niceToHave: j.requirements.niceToHave, minYears: j.requirements.minYears, educationLevel: j.requirements.educationLevel, educationFields: j.requirements.educationFields };
    const same = await api().patch('/api/jobs/job-102').set(auth(owner)).send({ requirements: reqs, openings: 2 });
    expect(same.body.job.requirementsConfirmed).toBe(true);
    const changed = await api().patch('/api/jobs/job-102').set(auth(owner)).send({ requirements: { ...reqs, mustHave: [...reqs.mustHave, 'GraphQL'] } });
    expect(changed.body.job.requirementsConfirmed).toBe(false);
  });

  it('JD AI endpoints: proxied for recruiters with job.create, friendly 503 when the AI is down', async () => {
    mockAI();
    const ok = await api().post('/api/ai/jd/parse').set(auth(owner)).send({ text: 'We need a data analyst with SQL and Power BI skills for our Lahore office.' });
    expect(ok.body.requirements.mustHave).toEqual(['SQL']);
    expect((await api().post('/api/ai/jd/parse').set(auth(owner)).send({ text: 'short' })).status).toBe(400);
    expect((await api().post('/api/ai/jd/parse').set(auth(student)).send({ text: 'We need a data analyst with SQL and Power BI.' })).status).toBe(403);
    expect((await api().post('/api/ai/jd/parse').set(auth(interviewer)).send({ text: 'We need a data analyst with SQL and Power BI.' })).status).toBe(403);
    vi.restoreAllMocks();
    vi.spyOn(aiClient, 'call').mockRejectedValue(Object.assign(new Error('down'), { code: 'AI_UNREACHABLE' }));
    const down = await api().post('/api/ai/jd/generate').set(auth(owner)).send({ title: 'QA Engineer' });
    expect(down.status).toBe(503);
    expect(down.body.error.message).toMatch(/write and publish the job by hand/);
  });

  it('talent pool preview counts only students who opted in, and returns counts only', async () => {
    const call = mockAI();
    const res = await api().post('/api/ai/jd/pool').set(auth(owner)).send({ requirements: { mustHave: ['Node.js', 'MongoDB'], niceToHave: [], minYears: 1 }, focus: ['backend'] });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['possible', 'strong', 'total']);
    // Pick the preview's own call (background rescoring from earlier tests can also call /v1/match/batch).
    const sent = call.mock.calls.find(([p, o]) => p === '/v1/match/batch' && o.body.jobs?.[0]?.id === 'draft')[1].body.candidates;
    expect(sent.every((c) => c.talentPool === true)).toBe(true);
    expect(res.body.total).toBe(sent.length);
  });
});
