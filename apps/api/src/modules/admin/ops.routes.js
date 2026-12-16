// Admin operations (Phase 10): overview metrics and briefing, platform reports, AI operations and the skill taxonomy
// queue, plans and subscriptions, configuration and feature flags, roles & permissions, announcements and email
// delivery, system activity, and security settings. Every change is written to the audit log with before/after values.
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { User, Company, AiCall, EmailLog, Broadcast, UnmappedSkill, SkillAlias, AuditLog } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { aiClient } from '../../lib/aiClient.js';
import { notify } from '../../lib/notify.js';
import { sendMail, EMAIL_KINDS } from '../../lib/mailer.js';
import { config } from '../../config.js';
import { dbStatus } from '../../db.js';
import { queueStats } from '../../lib/queue.js';
import { requestStats, recentEvents, startedAt } from '../../lib/ops.js';
import { settings, settingsMeta, saveSettings, PLAN_IDS } from '../../lib/settings.js';
import { PERMISSIONS, ROLE_PERMISSIONS, ROLE_SCOPE, ROLE_LABELS, LOCKED, permissionsFor } from '../../lib/permissions.js';
import { effectivePlan, usageFor } from '../../lib/billing.js';
import { clearAliasCache } from '../../lib/skillsClient.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { platformMetrics, adminBriefing, toCsv } from '../analytics/analytics.service.js';

const DAY = 864e5;
const router = Router();
router.use(authenticate);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
// Grouping in JavaScript rather than $group/$cond/$dateToString, so it runs on MongoDB and on FerretDB alike.
function groupBy(rows, keyOf, add) {
  const out = {};
  for (const r of rows) { const k = keyOf(r); add((out[k] ||= { key: k }), r); }
  return out;
}
const groupCalls = (rows, keyOf) => groupBy(rows, keyOf, (g, c) => {
  g.calls = (g.calls || 0) + 1; g.failures = (g.failures || 0) + (c.ok ? 0 : 1); (g.ms ||= []).push(c.ms || 0);
  g.llmCalls = (g.llmCalls || 0) + (c.llmCalls || 0); g.tokensIn = (g.tokensIn || 0) + (c.tokensIn || 0); g.tokensOut = (g.tokensOut || 0) + (c.tokensOut || 0); g.cost = (g.cost || 0) + (c.costUsd || 0);
});
const pct95 = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.round(0.95 * (s.length - 1)))]; };

// ---------- overview, analytics, reports ----------

router.get('/metrics', authorize('user.manage'), validate({ query: z.object({ months: z.coerce.number().int().min(1).max(24).default(6) }) }), asyncHandler(async (req, res) => {
  res.json(await platformMetrics({ months: req.query.months }));
}));

router.get('/briefing', authorize('user.manage'), validate({ query: z.object({ refresh: z.enum(['true', 'false']).optional() }) }), asyncHandler(async (req, res) => {
  res.json(await adminBriefing({ refresh: req.query.refresh === 'true' }));
}));

const ADMIN_REPORTS = { monthly: 'Platform growth by month', companies: 'Companies, plans and usage', 'ai-usage': 'AI usage and cost (30 days)' };
router.get('/reports/:type', authorize('user.manage'), validate({ params: z.object({ type: z.enum(Object.keys(ADMIN_REPORTS)) }) }), asyncHandler(async (req, res) => {
  let rows;
  if (req.params.type === 'monthly') {
    const m = await platformMetrics({ months: 12 });
    rows = [['Month', 'New students', 'Students (total)', 'New recruiters', 'Jobs posted', 'Applications', 'Applications per job', 'AI calls', 'AI calls per application'],
      ...m.series.map((s) => [s.month, s.newStudents, s.students, s.newRecruiters, s.jobs, s.applications, s.appsPerJob ?? '', s.aiCalls, s.aiCallsPerApp ?? ''])];
  } else if (req.params.type === 'companies') {
    const cs = await Company.find({}).sort({ name: 1 }).lean();
    const usage = await usageFor(cs);
    rows = [['Company', 'Plan', 'Subscription', 'Status', 'Verification', 'Active jobs', 'Job limit', 'Seats used', 'Seat limit', 'AI screenings this month', 'AI screening allowance', 'Price (PKR/month)'],
      ...cs.map((c) => { const p = effectivePlan(c); const u = usage[String(c._id)]; return [c.name, c.plan || 'Free', c.subscription?.status || 'active', c.status, c.verification?.status, u.activeJobs, p.jobs, u.seats, p.seats, u.aiScreens, p.aiScreens, p.price]; })];
  } else {
    const calls = Object.values(groupCalls(await AiCall.find({ at: { $gte: new Date(Date.now() - 30 * DAY) } }).select('service ms ok llmCalls tokensIn tokensOut costUsd').lean(), (c) => c.service)).sort((a, b) => b.calls - a.calls);
    rows = [['Service', 'Calls', 'Failures', 'Average ms', 'LLM calls', 'Tokens in', 'Tokens out', 'Cost (US$)'], ...calls.map((c) => [c.key, c.calls, c.failures, Math.round(c.ms.reduce((s, x) => s + x, 0) / (c.ms.length || 1)), c.llmCalls, c.tokensIn, c.tokensOut, Math.round(c.cost * 10000) / 10000])];
  }
  await audit(req, 'report.export', { targetType: 'report', target: ADMIN_REPORTS[req.params.type] });
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="hiremind-${req.params.type}.csv"`).send(toCsv(rows));
}));

// ---------- AI operations ----------

router.get('/ai/services', authorize('platform.config'), asyncHandler(async (req, res) => {
  const now = Date.now();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [recent, last14, monthCalls, health, metrics] = await Promise.all([
    AiCall.find({ at: { $gte: new Date(now - DAY) } }).select('service ms ok code at').lean(),
    AiCall.find({ at: { $gte: new Date(now - 14 * DAY) } }).select('at ms ok costUsd').lean(),
    AiCall.find({ at: { $gte: monthStart } }).select('service ok llmCalls costUsd').lean(),
    aiClient.call('/health', { timeoutMs: 1500 }).catch(() => null),
    aiClient.call('/v1/metrics', { timeoutMs: 2000 }).catch(() => null),
  ]);
  const by = {};
  for (const c of recent) (by[c.service] ||= []).push(c);
  const up = health?.status === 'ok';
  // Degraded needs 3+ failures (and 5%+), so a single timeout doesn't flag a service.
  const services = Object.entries(by).map(([name, xs]) => {
    const errors = xs.filter((x) => !x.ok).length; const p95 = pct95(xs.map((x) => x.ms || 0)); const errorRate = Math.round((errors / xs.length) * 1000) / 10;
    const lastError = xs.filter((x) => !x.ok).sort((a, b) => b.at - a.at)[0];
    return { name, calls: xs.length, errors, errorRate, p95Ms: p95, status: !up ? 'Down' : (errors >= 3 && errorRate >= 5) || p95 > 15000 ? 'Degraded' : 'Healthy', lastError: lastError ? { at: lastError.at, code: lastError.code } : null };
  }).sort((a, b) => b.calls - a.calls);
  const daily = Object.values(groupCalls(last14, (c) => new Date(c.at).toISOString().slice(0, 10))).sort((a, b) => (a.key < b.key ? -1 : 1));
  const parse = monthCalls.filter((c) => c.service === 'Resume parsing');
  const m = { calls: monthCalls.length, failures: monthCalls.filter((c) => !c.ok).length, llmCalls: monthCalls.reduce((s, c) => s + (c.llmCalls || 0), 0), cost: monthCalls.reduce((s, c) => s + (c.costUsd || 0), 0), parse: parse.length, parseFail: parse.filter((c) => !c.ok).length };
  const { monthlyBudgetUsd, usdToPkr } = settings().ai;
  const [fraud, evaluation] = await Promise.all([aiClient.call('/v1/risk/model', { timeoutMs: 2000 }).catch(() => null),
    aiClient.call('/v1/evaluation', { timeoutMs: 2000 }).then((r) => r?.evaluation || null).catch(() => null)]);
  res.json({
    status: up ? 'up' : 'down', version: health?.version || null, llmProvider: health?.llmProvider || null, llmModel: metrics?.llmModel || null,
    versions: metrics?.versions || {}, services,
    daily: daily.map((d) => ({ day: d.key.slice(5), calls: d.calls, failures: d.failures, costUsd: Math.round(d.cost * 10000) / 10000, p95Ms: pct95(d.ms) })),
    month: { calls: m.calls, failures: m.failures, llmCalls: m.llmCalls, costUsd: Math.round(m.cost * 100) / 100, costPkr: Math.round(m.cost * usdToPkr), budgetUsd: monthlyBudgetUsd, budgetUsedPct: monthlyBudgetUsd ? Math.round((m.cost / monthlyBudgetUsd) * 1000) / 10 : null, parseCalls: m.parse, parseFailureRate: m.parse ? Math.round((m.parseFail / m.parse) * 1000) / 10 : null },
    live: metrics ? { requests: metrics.requests, llm: metrics.llm, windowHours: metrics.windowHours } : null,
    evaluation, // Phase 11 offline evaluation that ships with the AI service (C1–C8 against their targets)
    benchmarks: fraud ? [{ name: 'Fraud detection (blind set)', precision: fraud.system?.blind?.precision, recall: fraud.system?.blind?.recall, n: fraud.system?.blind?.n, note: 'Rules + model at risk 50; set written after the model, never tuned on' }] : [],
  });
}));

// Skill taxonomy review queue: raw skills the normalizer couldn't map, most frequent first, with a suggestion.
router.get('/taxonomy/queue', authorize('platform.config'), asyncHandler(async (req, res) => {
  const decided = new Set((await SkillAlias.find({}).select('raw').lean()).map((a) => a.raw));
  const items = (await UnmappedSkill.find({}).sort({ count: -1, lastSeenAt: -1 }).limit(60).lean()).filter((u) => !decided.has(u.raw.toLowerCase())).slice(0, 25);
  const suggestions = await Promise.all(items.map((u) => aiClient.call(`/v1/skills/search?q=${encodeURIComponent(u.raw.slice(0, 60))}&limit=3`, { timeoutMs: 2000 }).then((r) => r.results || [], () => [])));
  res.json({ total: await UnmappedSkill.countDocuments({}), items: items.map((u, i) => ({ id: String(u._id), raw: u.raw, count: u.count, lastSeenAt: u.lastSeenAt, suggestions: suggestions[i].map((s) => s.name || s.canonical || s).filter(Boolean).slice(0, 3) })) });
}));

router.post('/taxonomy/queue/:id', authorize('platform.config'), validate({ params: z.object({ id: objectId }), body: z.discriminatedUnion('action', [
  z.object({ action: z.literal('map'), canonical: z.string().trim().min(1).max(60) }), z.object({ action: z.literal('new') }), z.object({ action: z.literal('dismiss') }),
]) }), asyncHandler(async (req, res) => {
  const u = await UnmappedSkill.findById(req.params.id);
  if (!u) throw notFound('Item not found');
  const raw = u.raw.toLowerCase();
  if (req.body.action === 'map') await SkillAlias.updateOne({ raw }, { $set: { canonical: req.body.canonical, kind: 'alias', by: req.user.name } }, { upsert: true });
  if (req.body.action === 'new') await SkillAlias.updateOne({ raw }, { $set: { canonical: u.raw.trim(), kind: 'new', by: req.user.name } }, { upsert: true });
  await u.deleteOne();
  clearAliasCache();
  await audit(req, `taxonomy.${req.body.action}`, { targetType: 'skill', target: u.raw, meta: { canonical: req.body.canonical } });
  res.json({ ok: true });
}));

// ---------- plans and subscriptions ----------

const planSchema = z.object({ id: z.enum(PLAN_IDS), price: z.number().int().min(0).max(10_000_000), jobs: z.number().int().min(1).max(10_000), seats: z.number().int().min(1).max(10_000), aiScreens: z.number().int().min(0).max(1_000_000), features: z.array(z.string().trim().min(1).max(80)).max(8) });

router.get('/plans', authorize('platform.config'), asyncHandler(async (req, res) => {
  const n = {};
  for (const c of await Company.find({}).select('plan').lean()) n[c.plan || 'Free'] = (n[c.plan || 'Free'] || 0) + 1;
  res.json({ plans: settings().plans.map((p) => ({ ...p, companies: n[p.id] || 0 })), currency: 'PKR' });
}));

router.put('/plans/:id', authorize('platform.config'), validate({ params: z.object({ id: z.enum(PLAN_IDS) }), body: planSchema.omit({ id: true }).strict() }), asyncHandler(async (req, res) => {
  const plans = settings().plans.map((p) => (p.id === req.params.id ? { id: p.id, ...req.body } : p));
  const { before, after } = await saveSettings({ plans }, req.user.name);
  await audit(req, 'plan.update', { targetType: 'plan', target: req.params.id, meta: { before: before.plans.find((p) => p.id === req.params.id), after: after.plans.find((p) => p.id === req.params.id) } });
  res.json({ plan: after.plans.find((p) => p.id === req.params.id) });
}));

const subDto = (c, usage) => { const p = effectivePlan(c); return { companyId: String(c._id), company: c.name, plan: c.plan || 'Free', status: c.subscription?.status || 'active', companyStatus: c.status, renewsAt: c.subscription?.renewsAt || null, note: c.subscription?.note || '', amount: ['active', 'past_due'].includes(c.subscription?.status || 'active') ? p.price : 0, limits: { jobs: p.jobs, seats: p.seats, aiScreens: p.aiScreens }, usage }; };

router.get('/subscriptions', authorize('platform.config'), validate({ query: z.object({ q: z.string().trim().max(80).optional(), plan: z.enum(PLAN_IDS).optional(), status: z.enum(['active', 'trial', 'past_due', 'cancelled']).optional() }) }), asyncHandler(async (req, res) => {
  const filter = { ...(req.query.plan && { plan: req.query.plan }), ...(req.query.status && (req.query.status === 'active' ? { 'subscription.status': { $in: ['active', null] } } : { 'subscription.status': req.query.status })), ...(req.query.q && { name: new RegExp(req.query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }) };
  const cs = await Company.find(filter).sort({ name: 1 }).limit(200).lean();
  const usage = await usageFor(cs);
  res.json({ items: cs.map((c) => subDto(c, usage[String(c._id)])) });
}));

router.patch('/subscriptions/:companyId', authorize('platform.config'), validate({ params: z.object({ companyId: objectId }), body: z.object({
  plan: z.enum(PLAN_IDS).optional(), status: z.enum(['active', 'trial', 'past_due', 'cancelled']).optional(), renewsAt: z.string().date().nullable().optional(), note: z.string().trim().max(300).optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.params.companyId);
  if (!c) throw notFound('Company not found');
  const before = { plan: c.plan, status: c.subscription?.status || 'active', renewsAt: c.subscription?.renewsAt || null };
  if (req.body.plan) c.plan = req.body.plan;
  c.subscription = { ...(c.subscription?.toObject?.() || {}), ...(req.body.status && { status: req.body.status }), ...(req.body.renewsAt !== undefined && { renewsAt: req.body.renewsAt ? new Date(req.body.renewsAt) : null }), ...(req.body.note !== undefined && { note: req.body.note }) };
  await c.save();
  await audit(req, 'subscription.update', { targetType: 'company', targetId: c._id, target: c.name, meta: { before, after: { plan: c.plan, status: c.subscription.status, renewsAt: c.subscription.renewsAt } } });
  const usage = await usageFor([c]);
  res.json({ subscription: subDto(c.toObject(), usage[String(c._id)]) });
}));

// ---------- configuration and feature flags ----------

const configBody = z.object({
  matching: z.object({ weights: z.object({ skills: z.number().int().min(0).max(100), semantic: z.number().int().min(0).max(100), experience: z.number().int().min(0).max(100), education: z.number().int().min(0).max(100), constraints: z.number().int().min(0).max(100) }) }).optional(),
  features: z.object({ recommendations: z.boolean(), nlSearch: z.boolean(), resumeRewrite: z.boolean(), interviewKits: z.boolean(), fraudHold: z.boolean(), blindDefault: z.boolean() }).partial().optional(),
  moderation: z.object({ holdThreshold: z.number().int().min(1).max(100), reviewThreshold: z.number().int().min(1).max(100) }).optional(),
  ai: z.object({ monthlyBudgetUsd: z.number().min(0).max(100_000), usdToPkr: z.number().min(1).max(10_000) }).optional(),
}).strict();

const configDto = () => {
  const s = settings();
  return { matching: s.matching, features: s.features, moderation: s.moderation, ai: s.ai, meta: settingsMeta(),
    envOverrides: { holdThreshold: process.env.MODERATION_HOLD_THRESHOLD || null, reviewThreshold: process.env.MODERATION_REVIEW_THRESHOLD || null },
    fixed: { tiers: { strong: 80, possible: 65 }, caps: ['Missing half or more must-haves → capped at 64 (Weak)', 'Missing 2+ must-haves → capped at 69', 'Missing 1 must-have → capped at 84'] } };
};

router.get('/config', authorize('platform.config'), asyncHandler(async (req, res) => {
  const health = await aiClient.call('/health', { timeoutMs: 1500 }).catch(() => null);
  res.json({ ...configDto(), llm: { provider: health?.llmProvider || null, aiServiceUp: health?.status === 'ok' } });
}));

router.put('/config', authorize('platform.config'), validate({ body: configBody }), asyncHandler(async (req, res) => {
  const b = req.body;
  if (b.matching && !Object.values(b.matching.weights).some((v) => v > 0)) throw badRequest('At least one matching weight must be above 0.');
  if (b.moderation && b.moderation.reviewThreshold >= b.moderation.holdThreshold) throw badRequest('The review threshold must be lower than the hold threshold.');
  const patch = { ...b, ...(b.features && { features: { ...settings().features, ...b.features } }) };
  const { before, after } = await saveSettings(patch, req.user.name);
  const changed = Object.keys(patch).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changed.length) await audit(req, 'config.update', { targetType: 'config', target: changed.join(', '), meta: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) } });
  res.json(configDto());
}));

// ---------- roles and permissions ----------

const rolesDto = () => ({
  permissions: Object.entries(PERMISSIONS).map(([key, label]) => ({ key, label })),
  roles: Object.keys(ROLE_PERMISSIONS).map((key) => {
    const panel = key.startsWith('recruiter:') ? 'recruiter' : key;
    return { key, label: ROLE_LABELS[key], panel, permissions: settings().roles?.[key] || ROLE_PERMISSIONS[key], allowed: ROLE_SCOPE[panel], locked: LOCKED[key] || [], customized: !!settings().roles?.[key] };
  }),
  meta: settingsMeta(),
});

router.get('/roles', authorize('platform.config'), asyncHandler(async (req, res) => res.json(rolesDto())));

router.put('/roles', authorize('platform.config'), validate({ body: z.object({ roles: z.partialRecord(z.enum(Object.keys(ROLE_PERMISSIONS)), z.array(z.enum(Object.keys(PERMISSIONS))).max(30)).nullable() }).strict() }), asyncHandler(async (req, res) => {
  let next = null;
  if (req.body.roles) {
    next = { ...(settings().roles || {}) };
    for (const [key, perms] of Object.entries(req.body.roles)) {
      const panel = key.startsWith('recruiter:') ? 'recruiter' : key;
      const outside = perms.filter((p) => !ROLE_SCOPE[panel].includes(p));
      if (outside.length) throw badRequest(`${ROLE_LABELS[key]} can’t be given ${outside.join(', ')}: it belongs to another panel.`);
      const missing = (LOCKED[key] || []).filter((p) => !perms.includes(p));
      if (missing.length) throw badRequest(`${ROLE_LABELS[key]} must keep ${missing.join(', ')}, so nobody is locked out.`);
      const set = [...new Set(perms)].sort();
      next[key] = JSON.stringify(set) === JSON.stringify([...ROLE_PERMISSIONS[key]].sort()) ? undefined : set;
    }
    next = Object.fromEntries(Object.entries(next).filter(([, v]) => v));
    if (!Object.keys(next).length) next = null;
  }
  const before = Object.fromEntries(Object.keys(ROLE_PERMISSIONS).map((k) => [k, permissionsFor(k === 'admin' ? { role: 'admin' } : k === 'student' ? { role: 'student' } : { role: 'recruiter', companyRole: k.split(':')[1] })]));
  await saveSettings({ roles: next }, req.user.name);
  const after = rolesDto();
  const changes = after.roles.filter((r) => JSON.stringify([...r.permissions].sort()) !== JSON.stringify([...before[r.key]].sort())).map((r) => ({ role: r.key, added: r.permissions.filter((p) => !before[r.key].includes(p)), removed: before[r.key].filter((p) => !r.permissions.includes(p)) }));
  if (changes.length || !req.body.roles) await audit(req, req.body.roles ? 'roles.update' : 'roles.reset', { targetType: 'roles', target: changes.map((c) => ROLE_LABELS[c.role]).join(', ') || 'all roles', meta: { changes } });
  res.json(after);
}));

// ---------- announcements and email ----------

const AUDIENCES = {
  all: { label: 'All users', filter: async () => ({ role: { $in: ['student', 'recruiter'] } }) },
  students: { label: 'All students', filter: async () => ({ role: 'student' }) },
  recruiters: { label: 'All recruiters', filter: async () => ({ role: 'recruiter' }) },
  owners: { label: 'Company owners', filter: async () => ({ role: 'recruiter', companyRole: 'owner' }) },
  free: { label: 'Free-plan companies', filter: async () => ({ role: 'recruiter', companyId: { $in: (await Company.find({ $or: [{ plan: 'Free' }, { plan: null }] }).select('_id').lean()).map((c) => c._id) } }) },
};
const audienceFilter = async (a) => ({ ...(await AUDIENCES[a].filter()), status: 'active' });

router.get('/broadcasts', authorize('user.manage'), asyncHandler(async (req, res) => {
  const [items, counts] = await Promise.all([
    Broadcast.find({}).sort({ createdAt: -1 }).limit(20).lean(),
    Promise.all(Object.keys(AUDIENCES).map(async (k) => [k, await User.countDocuments(await audienceFilter(k))])),
  ]);
  res.json({ audiences: Object.entries(AUDIENCES).map(([k, v]) => ({ value: k, label: v.label, count: Object.fromEntries(counts)[k] })),
    items: items.map((b) => ({ id: String(b._id), title: b.title, message: b.message, audience: AUDIENCES[b.audience]?.label, channel: b.channel, recipients: b.recipients, emailed: b.emailed, by: b.sentByName, at: b.createdAt })) });
}));

router.post('/broadcasts', authorize('user.manage'), validate({ body: z.object({ audience: z.enum(Object.keys(AUDIENCES)), channel: z.enum(['inapp', 'email', 'both']), title: z.string().trim().min(3).max(120), message: z.string().trim().min(5).max(2000), test: z.boolean().default(false) }).strict() }), asyncHandler(async (req, res) => {
  const { audience, channel, title, message, test } = req.body;
  if (test) {
    await sendMail({ kind: 'test', to: req.user.email, subject: `[Test] ${title}`, title, body: message.replace(/\n/g, '<br>') });
    return res.json({ test: true, to: req.user.email });
  }
  const users = await User.find(await audienceFilter(audience)).select('_id email').lean();
  if (channel !== 'email') {
    for (let i = 0; i < users.length; i += 500) await notify(users.slice(i, i + 500).map((u) => u._id), { type: 'announcement', title, body: message, to: null });
  }
  let emailed = 0;
  if (channel !== 'inapp') {
    for (const u of users) { await sendMail({ kind: 'broadcast', to: u.email, subject: title, title, body: message.replace(/\n/g, '<br>') }); emailed += 1; }
  }
  const b = await Broadcast.create({ title, message, audience, channel, recipients: users.length, emailed, sentBy: req.user._id, sentByName: req.user.name });
  await audit(req, 'broadcast.send', { targetType: 'broadcast', targetId: b._id, target: title, meta: { audience, channel, recipients: users.length } });
  res.status(201).json({ id: String(b._id), recipients: users.length, emailed });
}));

router.get('/emails', authorize('user.manage'), asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 30 * DAY);
  const rows = Object.values(groupBy(await EmailLog.find({ at: { $gte: since } }).select('kind ok at').lean(), (e) => e.kind, (g, e) => { g.sent = (g.sent || 0) + 1; g.failed = (g.failed || 0) + (e.ok ? 0 : 1); g.last = !g.last || e.at > g.last ? e.at : g.last; })).map((g) => ({ _id: g.key, ...g }));
  const by = Object.fromEntries(rows.map((r) => [r._id, r]));
  const known = new Set(EMAIL_KINDS.map((k) => k.kind));
  const other = rows.filter((r) => !known.has(r._id));
  res.json({ driver: config.MAIL_DRIVER, from: config.MAIL_FROM,
    items: [...EMAIL_KINDS.map((k) => ({ ...k, sent: by[k.kind]?.sent || 0, failed: by[k.kind]?.failed || 0, lastAt: by[k.kind]?.last || null })),
      ...(other.length ? [{ kind: 'other', name: 'Other notifications', trigger: 'Risk, ticket and application updates', sent: other.reduce((s, r) => s + r.sent, 0), failed: other.reduce((s, r) => s + r.failed, 0), lastAt: other.map((r) => r.last).sort().at(-1) }] : [])] });
}));

// ---------- system activity ----------

router.get('/system', authorize('audit.view', 'user.manage'), asyncHandler(async (req, res) => {
  const t0 = performance.now();
  let mongo = { status: dbStatus() };
  if (mongo.status === 'up') {
    try {
      await mongoose.connection.db.admin().ping();
      const pingMs = Math.round(performance.now() - t0);
      const st = await mongoose.connection.db.stats().catch(() => null);
      mongo = { status: 'up', pingMs, collections: st?.collections ?? null, dataSizeMb: st ? Math.round((st.dataSize / 1048576) * 10) / 10 : null, storageMb: st?.storageSize ? Math.round((st.storageSize / 1048576) * 10) / 10 : null };
    } catch (err) { mongo = { status: 'down', error: err.message }; }
  }
  const t1 = performance.now();
  const ai = await aiClient.call('/health', { timeoutMs: 1500 }).catch(() => null);
  const aiMs = Math.round(performance.now() - t1);
  const queues = await queueStats();
  const systemAudit = await AuditLog.find({ actorRole: 'system', at: { $gte: new Date(Date.now() - DAY) } }).sort({ at: -1 }).limit(30).lean();
  const events = [...recentEvents(100), ...systemAudit.map((a) => ({ at: new Date(a.at).toISOString(), level: /failed|locked/.test(a.action) ? 'warn' : 'info', service: 'system', text: `${a.action}${a.target ? ` · ${a.target}` : ''}` }))]
    .sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 100);
  res.json({
    services: [
      { key: 'api', name: 'API (Express)', status: 'up', detail: { uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), node: process.version, memoryMb: Math.round(process.memoryUsage().rss / 1048576), ...requestStats() } },
      { key: 'mongodb', name: 'MongoDB', ...mongo, status: mongo.status },
      { key: 'queues', name: 'Background jobs', status: queues.some((q) => q.error) ? 'degraded' : 'up', driver: config.REDIS_URL ? 'Redis (BullMQ)' : 'In-process', queues },
      { key: 'ai', name: 'AI service', status: ai?.status === 'ok' ? 'up' : 'down', version: ai?.version || null, llmProvider: ai?.llmProvider || null, pingMs: aiMs },
      { key: 'email', name: 'Email', status: 'up', driver: config.MAIL_DRIVER },
    ],
    events,
  });
}));

// ---------- security ----------

const securityBody = z.object({
  lockoutAttempts: z.number().int().min(0).max(20), lockoutMinutes: z.number().int().min(1).max(1440), minPasswordLength: z.number().int().min(8).max(64),
  accessTokenMinutes: z.number().int().min(5).max(60), apiRatePerMinute: z.number().int().min(60).max(1_000_000),
}).partial().strict();

router.get('/security', authorize('platform.config'), asyncHandler(async (req, res) => {
  const now = new Date();
  const [locked, failed24h, lockouts24h] = await Promise.all([
    User.countDocuments({ lockedUntil: { $gt: now } }),
    AuditLog.countDocuments({ action: 'auth.login_failed', at: { $gte: new Date(now - DAY) } }),
    AuditLog.countDocuments({ action: 'auth.locked', at: { $gte: new Date(now - DAY) } }),
  ]);
  res.json({ security: settings().security, meta: settingsMeta(), stats: { lockedNow: locked, failedLogins24h: failed24h, lockouts24h },
    fixed: { refreshTokenDays: config.REFRESH_TOKEN_DAYS, authRateLimit: Number(process.env.AUTH_RATE_LIMIT || 20), passwordHash: 'Argon2id', twoFactor: 'Not available yet' } });
}));

router.put('/security', authorize('platform.config'), validate({ body: securityBody }), asyncHandler(async (req, res) => {
  const { before, after } = await saveSettings({ security: { ...settings().security, ...req.body } }, req.user.name);
  const changed = Object.keys(req.body).filter((k) => before.security[k] !== after.security[k]);
  if (changed.length) await audit(req, 'security.update', { targetType: 'config', target: changed.join(', '), meta: { before: Object.fromEntries(changed.map((k) => [k, before.security[k]])), after: Object.fromEntries(changed.map((k) => [k, after.security[k]])) } });
  res.json({ security: after.security, meta: settingsMeta() });
}));

router.post('/security/unlock/:id', authorize('user.manage'), validate({ params: z.object({ id: objectId }) }), asyncHandler(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw notFound('User not found');
  await User.updateOne({ _id: u._id }, { lockedUntil: null, failedLogins: { count: 0, since: null } });
  await audit(req, 'user.unlock', { targetType: 'user', targetId: u._id, target: `${u.name} (${u.email})` });
  res.json({ ok: true });
}));

export default router;
