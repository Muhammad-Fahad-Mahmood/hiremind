import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { getQueue } from '../src/lib/queue.js';
import { startResumeWorker, QUEUE } from '../src/modules/resumes/resumes.service.js';
import { Resume, StudentProfile, UnmappedSkill, Job } from '../src/models/index.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const PDF = readFileSync(new URL('../../../services/ai/tests/fixtures/resumes/01_single_column.pdf', import.meta.url));
const drained = async () => (await getQueue(QUEUE)).drained();

// What the AI service returns for that fixture (its own tests cover the real parser; here we test the API around it).
const PARSED = {
  contact: { name: 'Ayesha Khan', email: 'ayesha.khan@mail.example.com', phone: '+92 300 1234567', location: 'Lahore', links: ['github.com/ayeshak'] },
  headline: 'Software Engineer', summary: 'Backend engineer with 1.5 years building REST APIs.',
  skills: ['Node.js', 'Express.js', 'MongoDB', 'Docker', 'Quantum Knitting'], unmappedSkills: ['Quantum Knitting'],
  experience: [{ title: 'Software Engineer', company: 'Softbridge Solutions', location: 'Lahore', start: '2025-07', end: null, bullets: ['Built REST APIs'] }],
  education: [{ degree: 'BS', field: 'Computer Science', school: 'FAST NUCES', start: '2021', end: '2025', cgpa: '3.42' }],
  projects: [], certifications: [], confidence: { skills: 0.95, 'contact.name': 0.97 }, overallConfidence: 0.91, fields: 14, warnings: [],
  meta: { method: 'llm', provider: 'anthropic', pages: 1, ms: 2100, steps: [] },
};

describe.skipIf(!dbUri)('resumes', () => {
  useDatabase();
  afterEach(() => vi.restoreAllMocks());
  let student; let recruiter; let other;
  beforeAll(async () => {
    await startResumeWorker();
    await Job.updateMany({}, { deadline: new Date('2099-01-01') });
    [student, recruiter, other] = await Promise.all([ACCOUNTS.student, ACCOUNTS.recruiter, ACCOUNTS.otherOwner].map((e) => login(e).then((r) => r.token)));
  });

  const uploadPdf = (token, name = 'Ayesha_Dec_2026.pdf', buf = PDF) => api().post('/api/resumes').set(auth(token)).attach('file', buf, name);

  it('lists the seeded resume history in the web app’s shape', async () => {
    const res = await api().get('/api/resumes').set(auth(student));
    expect(res.body.resumes.map((r) => r.id)).toEqual(['res-3', 'res-2', 'res-1']);
    expect(res.body.resumes[0]).toMatchObject({ name: 'Ayesha_Khan_Backend_2026.pdf', isDefault: true, status: 'Parsed', overall: 78, hasFile: false });
  });

  it('uploads a PDF, parses it in the background and stores the result; unmapped skills go to the review queue', async () => {
    const call = vi.spyOn(aiClient, 'call').mockResolvedValue(PARSED);
    const res = await uploadPdf(student);
    expect(res.status).toBe(201);
    expect(res.body.resume).toMatchObject({ version: 4, state: 'queued', isDefault: false, hasFile: true });
    await drained();
    expect(call).toHaveBeenCalledWith('/v1/parse/resume', expect.objectContaining({ method: 'POST', body: expect.objectContaining({ filename: 'Ayesha_Dec_2026.pdf' }) }));
    expect(call.mock.calls[0][1].body.contentBase64).toBe(PDF.toString('base64'));
    const full = await api().get(`/api/resumes/${res.body.resume.id}`).set(auth(student));
    expect(full.body.resume).toMatchObject({ state: 'parsed', status: 'Parsed', step: 'done', parse: { method: 'llm', fields: 14, confidence: 0.91 } });
    expect(full.body.resume.parsed.experience[0].company).toBe('Softbridge Solutions');
    expect(full.body.resume.parsed.confidence).toMatchObject({ contact_name: 0.97 }); // dotted keys made storable
    expect(await UnmappedSkill.exists({ raw: 'Quantum Knitting' })).toBeTruthy();
  });

  it('retries when the AI service is down, then succeeds', async () => {
    const call = vi.spyOn(aiClient, 'call').mockRejectedValueOnce(new Error('fetch failed')).mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(PARSED);
    const res = await uploadPdf(student, 'retry.pdf');
    await drained();
    expect(call).toHaveBeenCalledTimes(3);
    const r = await Resume.findById(res.body.resume.id);
    expect(r.status).toBe('parsed');
    expect(r.attempts).toBe(3);
  });

  it('marks the resume failed with a clear message when retries run out or the file is unreadable', async () => {
    vi.spyOn(aiClient, 'call').mockRejectedValue(new Error('fetch failed'));
    const down = await uploadPdf(student, 'down.pdf');
    await drained();
    expect(await Resume.findById(down.body.resume.id)).toMatchObject({ status: 'failed', error: expect.stringMatching(/Try again/) });

    vi.restoreAllMocks();
    const bad = Object.assign(new Error('We couldn’t read this file (PdfminerException). Try exporting it again as PDF.'), { status: 422 });
    const call = vi.spyOn(aiClient, 'call').mockRejectedValue(bad);
    const broken = await uploadPdf(student, 'broken.pdf');
    await drained();
    expect(call).toHaveBeenCalledTimes(1); // no retries for an unreadable file
    expect(await Resume.findById(broken.body.resume.id)).toMatchObject({ status: 'failed', error: expect.stringMatching(/couldn’t read this file/) });

    vi.spyOn(aiClient, 'call').mockResolvedValue(PARSED);
    const again = await api().post(`/api/resumes/${broken.body.resume.id}/reparse`).set(auth(student));
    expect(again.body.resume.state).toBe('queued');
    await drained();
    expect((await Resume.findById(broken.body.resume.id)).status).toBe('parsed');
  });

  it('explains the real reason when the AI service can’t be reached', async () => {
    // Real client, nothing listening on AI_SERVICE_URL in tests: the error names the cause instead of "fetch failed".
    const err = await aiClient.call('/health').catch((e) => e);
    expect(err).toMatchObject({ code: 'AI_UNREACHABLE' });
    expect(err.message).toMatch(/unreachable at http:\/\/127\.0\.0\.1:59999 \(ECONNREFUSED\).*\/health/);

    vi.spyOn(aiClient, 'call').mockRejectedValue(err);
    const res = await uploadPdf(student, 'no-ai.pdf');
    await drained();
    const r = await Resume.findById(res.body.resume.id);
    expect(r.status).toBe('failed');
    expect(r.error).toMatch(/resume reader \(AI service\) isn’t running/);
  });

  it('a parser setup problem (e.g. no OCR on the server) fails at once with the server’s explanation', async () => {
    const notReady = Object.assign(new Error('This looks like a scanned PDF, and OCR (Tesseract) isn’t installed on the server.'), { status: 503, code: 'PARSER_NOT_READY' });
    const call = vi.spyOn(aiClient, 'call').mockRejectedValue(notReady);
    const res = await uploadPdf(student, 'scan.pdf');
    await drained();
    expect(call).toHaveBeenCalledTimes(1);
    expect((await Resume.findById(res.body.resume.id)).error).toMatch(/Tesseract/);
  });

  it('accepts only real PDF/DOCX content and enforces the version limit', async () => {
    const fake = await api().post('/api/resumes').set(auth(student)).attach('file', Buffer.from('hello'), 'cv.pdf');
    expect(fake.status).toBe(400);
    expect((await api().post('/api/resumes').set(auth(recruiter)).attach('file', PDF, 'x.pdf')).status).toBe(403);
    vi.spyOn(aiClient, 'call').mockResolvedValue(PARSED);
    const n = await Resume.countDocuments({});
    const uploads = [];
    for (let i = n; i < 10; i++) uploads.push(await uploadPdf(student, `v${i}.pdf`));
    await drained();
    const over = await uploadPdf(student, 'one-too-many.pdf');
    expect(over.status).toBe(400);
    expect(over.body.error.message).toMatch(/up to 10/);
  });

  it('confirming writes the corrected fields to the profile and records the corrections', async () => {
    const parsed = (await Resume.findOne({ status: 'parsed', parsed: { $ne: null } }).sort({ version: -1 }));
    const id = String(parsed._id);
    const res = await api().post(`/api/resumes/${id}/confirm`).set(auth(student)).send({
      headline: 'Backend Engineer (Node.js)', skills: ['Node.js', 'MongoDB', 'Docker'],
      experience: [{ title: 'Software Engineer', company: 'Softbridge Solutions', location: 'Lahore', start: '2025-07', end: null, bullets: ['Built REST APIs'] }],
    });
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({ headline: 'Backend Engineer (Node.js)' });
    const profile = await StudentProfile.findOne({ seedKey: 'cand-001' });
    expect(profile.experience).toHaveLength(1);
    const r = await Resume.findById(id);
    expect(r.confirmedAt).toBeTruthy();
    expect(r.corrections.fields).toEqual(['headline', 'skills', 'experience']);
    const bad = await api().post(`/api/resumes/${id}/confirm`).set(auth(student)).send({ experience: [{ title: 'x', company: 'y', start: '2025' }] });
    expect(bad.status).toBe(400); // dates must be YYYY-MM for experience
  });

  it('default, download link and delete; other students can’t touch it', async () => {
    const r = await Resume.findOne({ status: 'parsed', fileId: { $ne: null } });
    const id = String(r._id);
    const def = await api().patch(`/api/resumes/${id}/default`).set(auth(student));
    expect(def.body.resume.isDefault).toBe(true);
    expect(await Resume.countDocuments({ isDefault: true })).toBe(1);
    const link = await api().get(`/api/resumes/${id}/file`).set(auth(student));
    expect(link.body.url).toMatch(/\/api\/files\/.+\/download\?exp=/);
    const dl = await api().get(link.body.url.replace(/^https?:\/\/[^/]+/, ''));
    expect(dl.status).toBe(200);
    expect(Buffer.compare(dl.body, PDF)).toBe(0);
    expect((await api().get('/api/resumes/res-1/file').set(auth(student))).status).toBe(404); // demo record, no file
    const zainab = (await login('zainab.ali@mail.example.com')).token;
    expect((await api().get(`/api/resumes/${id}`).set(auth(zainab))).status).toBe(404);
    expect((await api().delete(`/api/resumes/${id}`).set(auth(student))).status).toBe(204);
    expect(await Resume.countDocuments({ isDefault: true })).toBe(1); // newest remaining became default
  });

  it('recruiters see the resume an applicant applied with; other companies can’t', async () => {
    const def = await Resume.findOne({ isDefault: true });
    const app = await api().post('/api/applications').set(auth(student)).send({ jobId: 'job-102', resumeName: def.name });
    expect(app.status).toBe(201);
    const res = await api().get(`/api/applications/${app.body.application.id}/resume`).set(auth(recruiter));
    expect(res.status).toBe(200);
    expect(res.body.resume.name).toBe(def.name);
    expect((await api().get(`/api/applications/${app.body.application.id}/resume`).set(auth(other))).status).toBe(404);
  });
});
