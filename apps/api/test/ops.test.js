// Phase 10: analytics (totals match the database), reports, fairness on consented data, configuration and feature
// flags, roles editor, plans and limits, security settings, announcements, system activity and metrics.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { api, useDatabase, login, ACCOUNTS, DEMO_PASSWORD, outbox } from './helpers.js';
import { aiClient } from '../src/lib/aiClient.js';
import { AiCall, Application, AuditLog, Company, Demographic, EmailLog, Job, Notification, User, UnmappedSkill, SkillAlias } from '../src/models/index.js';
import { runScheduledReports } from '../src/modules/analytics/analytics.routes.js';
import { clearBriefingCache } from '../src/modules/analytics/analytics.service.js';
import { normalizeSkills } from '../src/lib/skillsClient.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const realCall = aiClient.call;
const calls = [];
const mockAI = () => vi.spyOn(aiClient, 'call').mockImplementation(async (path, { body } = {}) => {
  calls.push([path, body]);
  if (path === '/v1/insights/narrate') return { insights: [...(body.findings || []), ...body.signals.filter((s) => s.previous != null && s.value !== s.previous).map((s) => ({ title: `${s.label} changed`, body: `${s.value} vs ${s.previous}`, tone: 'info' }))].slice(0, 4), source: 'template', dropped: 0 };
  if (path === '/v1/fairness/adverse-impact') return { dimension: body.dimension, verdict: 'pass', reference: body.groups[0]?.group || null, groups: body.groups.map((g) => ({ ...g, rate: g.applied ? Math.round((g.selected / g.applied) * 1000) / 10 : null })), summary: 'ok', method: 'fairness-1.0' };
  if (path.startsWith('/v1/skills/search')) return { results: [{ name: 'Kubernetes' }] };
  if (path === '/v1/skills/normalize') return { results: body.skills.map((s) => ({ input: s, status: /^(k8s|kubernetes)$/i.test(s) ? 'exact' : 'unmapped', canonical: /^(k8s|kubernetes)$/i.test(s) ? 'Kubernetes' : null })) };
  if (path === '/health') return { status: 'ok', version: '0.10.0', llmProvider: 'mock' };
  if (path === '/v1/metrics') return { versions: { matching: '2.1.0' }, llmModel: null, requests: {}, llm: {}, windowHours: 24 };
  if (path === '/v1/risk/model') return { system: { blind: { precision: 0.923, recall: 0.8, n: 30 } } };
  if (path === '/v1/match/batch') return { engineVersion: '2.1.0', results: [] };
  throw Object.assign(new Error(`unexpected ${path}`), { code: 'AI_UNREACHABLE' });
});

let admin; let owner; let recruiter; let interviewer; let student;
useDatabase();
beforeAll(async () => {
  [admin, owner, recruiter, interviewer, student] = await Promise.all([ACCOUNTS.admin, ACCOUNTS.owner, ACCOUNTS.recruiter, ACCOUNTS.interviewer, ACCOUNTS.student].map((e) => login(e).then((r) => r.token)));
});
afterEach(() => { vi.restoreAllMocks(); calls.length = 0; });

describe('recruiter analytics', () => {
  it('totals match direct database counts', async () => {
    mockAI();
    const r = await api().get('/api/analytics/recruiter?weeks=52').set(auth(owner));
    expect(r.status).toBe(200);
    const nexora = (await User.findOne({ email: ACCOUNTS.owner })).companyId;
    const jobIds = (await Job.find({ companyId: nexora }).select('_id')).map((j) => j._id);
    const from = new Date(r.body.period.from); const to = new Date(r.body.period.to);
    const applied = await Application.countDocuments({ jobId: { $in: jobIds }, appliedAt: { $gte: from, $lt: to } });
    const hired = await Application.countDocuments({ jobId: { $in: jobIds }, appliedAt: { $gte: from, $lt: to }, stage: 'Hired' });
    expect(applied).toBeGreaterThan(5);
    expect(r.body.kpis.current.applications).toBe(applied);
    expect(r.body.funnel[0]).toEqual({ stage: 'Applied', count: applied });
    expect(r.body.funnel.at(-1)).toEqual({ stage: 'Hired', count: hired });
    expect(r.body.weekly.reduce((s, w) => s + w.applications, 0)).toBe(applied);
    expect(r.body.sources.reduce((s, x) => s + x.value, 0)).toBe(applied);
    // funnel never grows
    r.body.funnel.slice(3).forEach((f, i) => expect(f.count).toBeLessThanOrEqual(r.body.funnel[i + 2].count));
    expect(r.body.insights.insights.length).toBeGreaterThan(0);
    expect(calls.some(([p]) => p === '/v1/insights/narrate')).toBe(true);
  });

  it('can be scoped to one job and is company-only', async () => {
    mockAI();
    const all = await api().get('/api/analytics/recruiter?weeks=52').set(auth(owner));
    const job = all.body.jobs[0];
    const one = await api().get(`/api/analytics/recruiter?weeks=52&jobId=${job.id}`).set(auth(owner));
    const dbJob = await Job.findOne({ seedKey: job.id }) || await Job.findById(job.id);
    expect(one.body.kpis.current.applications).toBe(await Application.countDocuments({ jobId: dbJob._id, appliedAt: { $gte: new Date(one.body.period.from), $lt: new Date(one.body.period.to) } }));
    expect((await api().get('/api/analytics/recruiter').set(auth(interviewer))).status).toBe(403);
    expect((await api().get('/api/analytics/recruiter').set(auth(student))).status).toBe(403);
  });

  it('fairness counts only consented, separately stored data', async () => {
    mockAI();
    const r = await api().get('/api/analytics/recruiter/fairness?weeks=52&dimension=gender').set(auth(owner));
    expect(r.status).toBe(200);
    const total = r.body.groups.reduce((s, g) => s + g.applied, 0);
    expect(total).toBe(r.body.applicants);
    // a consented student's group counts only while consent is on
    const app = await Application.findOne({ appliedAt: { $gte: new Date(Date.now() - 52 * 7 * 864e5) }, jobId: { $in: (await Job.find({ companyId: (await User.findOne({ email: ACCOUNTS.owner })).companyId })).map((j) => j._id) } });
    const u = await User.findById(app.candidateId);
    const s = await login(u.email);
    await api().patch('/api/me/settings').set(auth(s.token)).send({ consent: { demographics: true } });
    const put = await api().put('/api/me/demographics').set(auth(s.token)).send({ gender: 'Non-binary' });
    expect(put.status).toBe(200);
    const withG = await api().get('/api/analytics/recruiter/fairness?weeks=52').set(auth(owner));
    expect(withG.body.groups.find((g) => g.group === 'Non-binary')?.applied).toBeGreaterThan(0);
    await api().patch('/api/me/settings').set(auth(s.token)).send({ consent: { demographics: false } });
    expect(await Demographic.countDocuments({ userId: u._id })).toBe(0); // withdrawing consent deletes the data
    const after = await api().get('/api/analytics/recruiter/fairness?weeks=52').set(auth(owner));
    expect(after.body.groups.find((g) => g.group === 'Non-binary')).toBeUndefined();
    // diversity data never appears in what recruiters see about a candidate
    const prof = await api().get('/api/me/profile').set(auth(s.token));
    expect(JSON.stringify(prof.body)).not.toMatch(/Non-binary|gender/);
    expect((await api().put('/api/me/demographics').set(auth(s.token)).send({ gender: 'Woman' })).status).toBe(400);
  });
});

describe('reports', () => {
  it('exports CSV that matches the analytics and neutralises spreadsheet formulas', async () => {
    mockAI();
    const list = await api().get('/api/reports').set(auth(recruiter));
    expect(list.body.reports.map((r) => r.type)).toEqual(['funnel', 'time-to-hire', 'sources', 'ai-screening', 'fairness', 'rejection-reasons', 'interviewers']);
    const csv = await api().get('/api/reports/funnel?weeks=52').set(auth(recruiter));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    const lines = csv.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    const nexora = (await User.findOne({ email: ACCOUNTS.recruiter })).companyId;
    expect(lines.length - 1).toBe(await Job.countDocuments({ companyId: nexora }));
    const a = await api().get('/api/analytics/recruiter?weeks=52').set(auth(recruiter));
    const appliedSum = lines.slice(1).reduce((s, l) => s + Number(l.match(/,(Draft|Open|Paused|Closed),(\d+)/)[2]), 0);
    expect(appliedSum).toBe(a.body.kpis.current.applications);
    for (const t of ['time-to-hire', 'sources', 'ai-screening', 'fairness', 'rejection-reasons', 'interviewers']) expect((await api().get(`/api/reports/${t}`).set(auth(recruiter))).status).toBe(200);
    const { toCsv } = await import('../src/modules/analytics/analytics.service.js');
    expect(toCsv([['=HYPERLINK("x")', 'ok']])).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('schedules need company.manage and are emailed with the CSV attached', async () => {
    mockAI();
    expect((await api().put('/api/reports/funnel/schedule').set(auth(recruiter)).send({ frequency: 'weekly' })).status).toBe(403);
    const ok = await api().put('/api/reports/funnel/schedule').set(auth(owner)).send({ frequency: 'weekly' });
    expect(ok.body.schedule).toBe('weekly');
    const before = outbox.length;
    const r = await runScheduledReports(new Date(), { force: true });
    expect(r.sent).toBeGreaterThan(0);
    const mail = outbox.slice(before).find((m) => m.to === ACCOUNTS.owner);
    expect(mail.subject).toMatch(/Hiring funnel by job/);
    expect(mail.attachments[0].filename).toBe('hiremind-funnel.csv');
    expect((await runScheduledReports(new Date(), { force: true })).sent).toBe(0); // once per period
    await api().put('/api/reports/funnel/schedule').set(auth(owner)).send({ frequency: null });
    expect((await api().get('/api/reports').set(auth(owner))).body.reports[0].schedule).toBe(null);
  });
});

describe('admin overview and analytics', () => {
  it('platform totals match direct database counts', async () => {
    mockAI();
    const r = await api().get('/api/admin/metrics').set(auth(admin));
    expect(r.status).toBe(200);
    const k = r.body.kpis;
    expect(k.students).toBe(await User.countDocuments({ role: 'student', status: { $ne: 'deleted' } }));
    expect(k.recruiters).toBe(await User.countDocuments({ role: 'recruiter', status: { $ne: 'deleted' } }));
    expect(k.companies).toBe(await Company.countDocuments({}));
    const now = new Date();
    expect(k.applicationsThisMonth).toBe(await Application.countDocuments({ appliedAt: { $gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } }));
    expect(r.body.series).toHaveLength(6);
    expect(r.body.series.at(-1).applications).toBe(k.applicationsThisMonth);
    expect(r.body.revenue.byPlan.reduce((s, p) => s + p.companies, 0)).toBe(k.companies);
    expect(k.mrr).toBe(r.body.revenue.byPlan.reduce((s, p) => s + p.mrr, 0));
    expect((await api().get('/api/admin/metrics').set(auth(owner))).status).toBe(403);
  });

  it('briefing is written from computed numbers and cached for an hour', async () => {
    mockAI(); clearBriefingCache();
    const a = await api().get('/api/admin/briefing').set(auth(admin));
    expect(a.status).toBe(200);
    const sent = calls.find(([p]) => p === '/v1/insights/narrate')[1];
    expect(sent.audience).toBe('admin');
    expect(sent.signals.map((s) => s.id)).toEqual(['students', 'apps', 'jobs']);
    calls.length = 0;
    await api().get('/api/admin/briefing').set(auth(admin));
    expect(calls.some(([p]) => p === '/v1/insights/narrate')).toBe(false);
    await api().get('/api/admin/briefing?refresh=true').set(auth(admin));
    expect(calls.some(([p]) => p === '/v1/insights/narrate')).toBe(true);
  });

  it('admin CSV reports', async () => {
    mockAI();
    const r = await api().get('/api/admin/reports/companies').set(auth(admin));
    expect(r.text.trim().split('\r\n').length - 1).toBe(await Company.countDocuments({}));
    expect((await api().get('/api/admin/reports/monthly').set(auth(admin))).status).toBe(200);
    expect((await api().get('/api/admin/reports/ai-usage').set(auth(admin))).status).toBe(200);
  });
});

describe('AI operations', () => {
  it('every AI call is logged by feature, including failures', async () => {
    await AiCall.deleteMany({});
    await realCall('/v1/match/batch', { method: 'POST', body: { candidates: [], jobs: [] }, timeoutMs: 500 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 100));
    const c = await AiCall.findOne({});
    expect(c.service).toBe('Matching');
    expect(typeof c.ok).toBe('boolean');
    await AiCall.insertMany([...Array.from({ length: 3 }, () => ({ service: 'Ticket triage', ms: 50, ok: false, code: 'AI_UNREACHABLE' })), { service: 'Ticket triage', ms: 40, ok: true },
      { service: 'Matching', ms: 100, ok: true }, { service: 'Matching', ms: 300, ok: false, code: 'AI_TIMEOUT' }, { service: 'Resume parsing', ms: 2000, ok: true, llmCalls: 1, tokensIn: 1000, tokensOut: 500, costUsd: 0.0105 }]);
    mockAI();
    const r = await api().get('/api/admin/ai/services').set(auth(admin));
    expect(r.status).toBe(200);
    const m = r.body.services.find((s) => s.name === 'Matching');
    expect(m.calls).toBeGreaterThanOrEqual(2);
    expect(m.errors).toBeGreaterThanOrEqual(1);
    expect(m.status).toBe('Healthy'); // one or two failures don't flag a service
    expect(r.body.services.find((x) => x.name === 'Ticket triage').status).toBe('Degraded');
    expect(r.body.month.costUsd).toBeCloseTo(0.01, 2);
    expect(r.body.benchmarks[0].precision).toBe(0.923);
    expect(r.body.versions.matching).toBe('2.1.0');
  });

  it('taxonomy queue decisions apply to later normalization', async () => {
    mockAI();
    await UnmappedSkill.create({ raw: 'K8s orchestration', count: 4 });
    await UnmappedSkill.create({ raw: 'Prompt engineering', count: 2 });
    const q = await api().get('/api/admin/taxonomy/queue').set(auth(admin));
    const k8s = q.body.items.find((i) => i.raw === 'K8s orchestration');
    expect(k8s.suggestions).toContain('Kubernetes');
    expect((await api().post(`/api/admin/taxonomy/queue/${k8s.id}`).set(auth(admin)).send({ action: 'map', canonical: 'Kubernetes' })).status).toBe(200);
    const pe = q.body.items.find((i) => i.raw === 'Prompt engineering');
    await api().post(`/api/admin/taxonomy/queue/${pe.id}`).set(auth(admin)).send({ action: 'new' });
    const n = await normalizeSkills(['k8s orchestration', 'Prompt Engineering', 'Kubernetes']);
    expect(n.skills).toEqual(['Kubernetes', 'Prompt engineering']);
    expect(await UnmappedSkill.countDocuments({ raw: /k8s|prompt/i })).toBe(0);
    expect(await SkillAlias.countDocuments({})).toBe(2);
    expect(await AuditLog.countDocuments({ action: { $in: ['taxonomy.map', 'taxonomy.new'] } })).toBe(2);
  });
});

describe('configuration and feature flags', () => {
  it('turning a feature off blocks it with FEATURE_OFF, and the change is audited', async () => {
    mockAI();
    const off = await api().put('/api/admin/config').set(auth(admin)).send({ features: { recommendations: false } });
    expect(off.status).toBe(200);
    expect(off.body.features.recommendations).toBe(false);
    expect(off.body.features.nlSearch).toBe(true); // other flags untouched
    const blocked = await api().get('/api/me/recommendations').set(auth(student));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('FEATURE_OFF');
    expect((await api().get('/api/config/public').set(auth(student))).body.features.recommendations).toBe(false);
    const log = await AuditLog.findOne({ action: 'config.update' }).sort({ at: -1, _id: -1 });
    expect(log.meta.before.features.recommendations).toBe(true);
    expect(log.meta.after.features.recommendations).toBe(false);
    await api().put('/api/admin/config').set(auth(admin)).send({ features: { recommendations: true } });
    expect((await api().get('/api/me/recommendations').set(auth(student))).status).not.toBe(403);
  });

  it('default matching weights apply to new jobs; thresholds are validated', async () => {
    mockAI();
    await api().put('/api/admin/config').set(auth(admin)).send({ matching: { weights: { skills: 50, semantic: 20, experience: 20, education: 5, constraints: 5 } } });
    const j = await api().post('/api/jobs').set(auth(recruiter)).send({ title: 'Weights check', location: 'Lahore', workMode: 'On-site', type: 'Full-time', salary: { min: 1, max: 2 }, summary: 'x'.repeat(60), responsibilities: ['a'], requirements: { mustHave: ['Python'], niceToHave: [], minYears: 0, educationLevel: 'Any', educationFields: [] } });
    expect(j.status).toBe(201);
    const got = await api().get(`/api/jobs/${j.body.job.id}`).set(auth(recruiter));
    expect(got.body.job.weights).toEqual({ skills: 50, semantic: 20, experience: 20, education: 5, constraints: 5 });
    expect((await api().put('/api/admin/config').set(auth(admin)).send({ moderation: { holdThreshold: 40, reviewThreshold: 40 } })).status).toBe(400);
    expect((await api().put('/api/admin/config').set(auth(admin)).send({ matching: { weights: { skills: 0, semantic: 0, experience: 0, education: 0, constraints: 0 } } })).status).toBe(400);
    expect((await api().put('/api/admin/config').set(auth(owner)).send({ features: { nlSearch: false } })).status).toBe(403);
    await api().put('/api/admin/config').set(auth(admin)).send({ matching: { weights: { skills: 40, semantic: 25, experience: 20, education: 10, constraints: 5 } } });
  });
});

describe('roles and permissions', () => {
  it('granting a permission takes effect at once; panel scope and locked permissions are enforced', async () => {
    mockAI();
    const roles = await api().get('/api/admin/roles').set(auth(admin));
    const iv = roles.body.roles.find((r) => r.key === 'recruiter:interviewer');
    expect(iv.permissions).toEqual(['company.view', 'scorecard.submit']);
    const up = await api().put('/api/admin/roles').set(auth(admin)).send({ roles: { 'recruiter:interviewer': [...iv.permissions, 'applicant.view'] } });
    expect(up.status).toBe(200);
    expect((await api().get('/api/analytics/recruiter').set(auth(interviewer))).status).toBe(200);
    expect((await AuditLog.findOne({ action: 'roles.update' }).sort({ at: -1, _id: -1 })).meta.changes[0]).toMatchObject({ role: 'recruiter:interviewer', added: ['applicant.view'] });
    expect((await api().put('/api/admin/roles').set(auth(admin)).send({ roles: { student: ['profile.manage', 'job.apply', 'user.manage'] } })).status).toBe(400);
    expect((await api().put('/api/admin/roles').set(auth(admin)).send({ roles: { admin: ['user.manage', 'audit.view'] } })).status).toBe(400);
    const reset = await api().put('/api/admin/roles').set(auth(admin)).send({ roles: null });
    expect(reset.body.roles.every((r) => !r.customized)).toBe(true);
    expect((await api().get('/api/analytics/recruiter').set(auth(interviewer))).status).toBe(403);
  });
});

describe('plans and subscriptions', () => {
  it('a cancelled subscription falls back to Free limits when publishing', async () => {
    mockAI();
    const nexora = await Company.findOne({ seedKey: 'comp-001' });
    const open = await Job.countDocuments({ companyId: nexora._id, status: 'Open' });
    expect(open).toBeGreaterThanOrEqual(3);
    const subs = await api().get('/api/admin/subscriptions?q=Nexora').set(auth(admin));
    expect(subs.body.items[0]).toMatchObject({ company: 'Nexora Technologies', plan: 'Growth', usage: { activeJobs: open } });
    await api().patch(`/api/admin/subscriptions/${nexora._id}`).set(auth(admin)).send({ status: 'cancelled' });
    const draft = await Job.findOne({ companyId: nexora._id, status: 'Draft' });
    const r = await api().post(`/api/jobs/${draft.seedKey || draft._id}/status`).set(auth(owner)).send({ status: 'Open' });
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_LIMIT');
    expect(r.body.error.message).toMatch(/Free plan allows 3 active jobs/);
    await api().patch(`/api/admin/subscriptions/${nexora._id}`).set(auth(admin)).send({ status: 'active' });
    expect((await AuditLog.findOne({ action: 'subscription.update' }).sort({ at: -1, _id: -1 })).meta.after.status).toBe('active');
  });

  it('plan edits are validated, audited and change the seat limit', async () => {
    mockAI();
    const plans = await api().get('/api/admin/plans').set(auth(admin));
    const starter = plans.body.plans.find((p) => p.id === 'Starter');
    const finlytic = await Company.findOne({ plan: 'Starter', name: 'Finlytic' });
    const fOwner = await User.findOne({ companyId: finlytic._id, companyRole: 'owner' }) || await User.findOne({ companyId: finlytic._id });
    await User.updateOne({ _id: fOwner._id }, { companyRole: 'owner', status: 'active' });
    const t = (await login(fOwner.email)).token;
    const { id: _id, companies: _c, ...rest } = starter;
    await api().put('/api/admin/plans/Starter').set(auth(admin)).send({ ...rest, seats: 1 });
    const inv = await api().post('/api/companies/me/invitations').set(auth(t)).send({ email: 'new.person@finlytic.example.com', companyRole: 'recruiter' });
    expect(inv.status).toBe(402);
    expect(inv.body.error.message).toMatch(/allows 1 team seats/);
    await api().put('/api/admin/plans/Starter').set(auth(admin)).send(rest);
    expect((await api().put('/api/admin/plans/Starter').set(auth(admin)).send({ ...rest, price: -1 })).status).toBe(400);
  });
});

describe('security settings', () => {
  it('locks an account after too many failed sign-ins; an admin can unlock it', async () => {
    await api().put('/api/admin/security').set(auth(admin)).send({ lockoutAttempts: 3, lockoutMinutes: 10 });
    const email = 'zain.malik@mail.example.com';
    const u = await User.findOne({ email }) || await User.findOne({ role: 'student', email: { $ne: ACCOUNTS.student } });
    for (let i = 0; i < 2; i += 1) expect((await api().post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' })).status).toBe(401);
    const third = await api().post('/api/auth/login').send({ email: u.email, password: 'wrong-password-1' });
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await api().post('/api/auth/login').send({ email: u.email, password: DEMO_PASSWORD })).status).toBe(429);
    const sec = await api().get('/api/admin/security').set(auth(admin));
    expect(sec.body.stats.lockedNow).toBe(1);
    await api().post(`/api/admin/security/unlock/${u._id}`).set(auth(admin));
    expect((await api().post('/api/auth/login').send({ email: u.email, password: DEMO_PASSWORD })).status).toBe(200);
    await api().put('/api/admin/security').set(auth(admin)).send({ lockoutAttempts: 5, lockoutMinutes: 15 });
  });

  it('minimum password length applies to new passwords', async () => {
    await api().put('/api/admin/security').set(auth(admin)).send({ minPasswordLength: 14 });
    const r = await api().post('/api/auth/register').send({ name: 'Len Test', email: 'len.test@mail.example.com', password: 'Abcdefgh1234', role: 'student' });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toMatch(/at least 14 characters/);
    await api().put('/api/admin/security').set(auth(admin)).send({ minPasswordLength: 10 });
    expect((await api().post('/api/auth/register').send({ name: 'Len Test', email: 'len.test@mail.example.com', password: 'Abcdefgh1234', role: 'student' })).status).toBe(201);
    expect((await api().put('/api/admin/security').set(auth(admin)).send({ minPasswordLength: 6 })).status).toBe(400);
  });
});

describe('announcements and email', () => {
  it('sends in-app announcements to the audience and logs emails', async () => {
    const t = await api().post('/api/admin/broadcasts').set(auth(admin)).send({ audience: 'owners', channel: 'email', title: 'Test run', message: 'Hello owners', test: true });
    expect(t.body).toEqual({ test: true, to: ACCOUNTS.admin });
    const owners = await User.countDocuments({ role: 'recruiter', companyRole: 'owner', status: 'active' });
    const before = await Notification.countDocuments({ type: 'announcement' });
    const r = await api().post('/api/admin/broadcasts').set(auth(admin)).send({ audience: 'owners', channel: 'both', title: 'Planned maintenance', message: 'Sunday 02:00–03:00 PKT.' });
    expect(r.status).toBe(201);
    expect(r.body.recipients).toBe(owners);
    expect(await Notification.countDocuments({ type: 'announcement' }) - before).toBe(owners);
    await new Promise((res) => setTimeout(res, 50));
    expect(await EmailLog.countDocuments({ kind: 'broadcast' })).toBe(owners);
    const emails = await api().get('/api/admin/emails').set(auth(admin));
    expect(emails.body.items.find((e) => e.kind === 'broadcast').sent).toBe(owners);
    expect(emails.body.items.find((e) => e.kind === 'test').sent).toBe(1);
    const list = await api().get('/api/admin/broadcasts').set(auth(admin));
    expect(list.body.items[0]).toMatchObject({ title: 'Planned maintenance', recipients: owners, emailed: owners });
    expect(list.body.audiences.find((a) => a.value === 'owners').count).toBe(owners);
  });
});

describe('system activity and metrics', () => {
  it('reports service health and events', async () => {
    mockAI();
    const r = await api().get('/api/admin/system').set(auth(admin));
    expect(r.status).toBe(200);
    expect(r.body.services.map((s) => s.key)).toEqual(['api', 'mongodb', 'queues', 'ai', 'email']);
    expect(r.body.services.find((s) => s.key === 'mongodb').status).toBe('up');
    expect(Array.isArray(r.body.events)).toBe(true);
  });

  it('serves Prometheus metrics to admins only', async () => {
    expect((await api().get('/api/metrics')).status).toBe(401);
    expect((await api().get('/api/metrics').set(auth(owner))).status).toBe(403);
    const r = await api().get('/api/metrics').set(auth(admin));
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/^# HELP hiremind_up/m);
    expect(r.text).toMatch(/hiremind_http_requests_total\{status="2xx"\} \d+/);
    expect(r.text).toMatch(/hiremind_db_up 1/);
  });
});
