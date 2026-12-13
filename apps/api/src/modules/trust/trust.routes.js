import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Job, Company, User, File, Application, Session, RiskFlag, Ticket, Complaint, AuditLog, nextNumber } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { emails, sendMail } from '../../lib/mailer.js';
import { aiClient } from '../../lib/aiClient.js';
import { logger } from '../../lib/logger.js';
import { badRequest, notFound, forbidden } from '../../lib/errors.js';
import { publicId, isoDate, byPublicId, escapeRegex } from '../../lib/ids.js';
import { config } from '../../config.js';
import { moderateJob, moderateNowOrLater, companyRiskSafe, setCompanyStatus, runAnomalyScan, anomalySeries, raiseFlag } from './trust.service.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const note = z.string().trim().max(500);
const nowFmt = (d) => (d ? new Date(d).toLocaleString('sv-SE', { timeZone: config.APP_TIMEZONE }).slice(0, 16) : null);
const ticketNo = (n) => `TCK-${n}`;
const complaintNo = (n) => `CMP-${n}`;
const supportPath = (role) => (role === 'recruiter' ? '/recruiter/support' : '/student/support');

// =====================================================================================================================
// Admin
// =====================================================================================================================
export const adminTrust = Router();
adminTrust.use(authenticate);

// ---------- job moderation ----------

const modItem = (j, company) => ({
  id: publicId(j), title: j.title, company: company ? { id: publicId(company), name: company.name, verified: company.verification?.status === 'verified', status: company.status || 'active' } : null,
  posted: isoDate(j.postedAt || j.createdAt), jobStatus: j.status, status: j.moderation?.status || 'approved', risk: j.moderation?.riskScore ?? null, category: j.moderation?.category || 'Not checked yet',
  signals: j.moderation?.signals || [], modelProbability: j.moderation?.modelProbability ?? null, reports: j.moderation?.reports || 0, checkedAt: j.moderation?.checkedAt || null,
  excerpt: (j.summary || '').slice(0, 280), decision: j.moderation?.decision || null, decidedBy: j.moderation?.decidedByName || null, decidedAt: j.moderation?.decidedAt || null, note: j.moderation?.note || '',
});

adminTrust.get('/moderation', authorize('job.moderate'), validate({ query: z.object({ view: z.enum(['queue', 'reviewed', 'all']).default('queue') }) }), asyncHandler(async (req, res) => {
  const filter = req.query.view === 'queue' ? { 'moderation.status': { $in: ['pending', 'review'] } }
    : req.query.view === 'reviewed' ? { 'moderation.decision': { $in: ['approved', 'hidden', 'removed'] } }
      : { status: { $ne: 'Draft' } };
  const jobs = await Job.find(filter).sort({ 'moderation.riskScore': -1, postedAt: -1 }).limit(200);
  const companies = new Map((await Company.find({ _id: { $in: jobs.map((j) => j.companyId) } })).map((c) => [String(c._id), c]));
  const counts = { queue: await Job.countDocuments({ 'moderation.status': { $in: ['pending', 'review'] } }), held: await Job.countDocuments({ 'moderation.status': 'pending' }) };
  const model = await aiClient.call('/v1/risk/model', { timeoutMs: 2000 }).catch(() => null);
  res.json({ items: jobs.map((j) => modItem(j, companies.get(String(j.companyId)))), counts, thresholds: { hold: Number(process.env.MODERATION_HOLD_THRESHOLD || 50), review: Number(process.env.MODERATION_REVIEW_THRESHOLD || 40) },
    model: model && { version: model.version, system: model.system, metrics: model.metrics } });
}));

adminTrust.post('/moderation/:id', authorize('job.moderate'), validate({ body: z.object({ decision: z.enum(['approve', 'hide', 'remove']), note: note.optional() }) }), asyncHandler(async (req, res) => {
  const job = await Job.findOne(byPublicId(req.params.id));
  if (!job) throw notFound('Job not found');
  const { decision } = req.body;
  if (decision !== 'approve' && !req.body.note) throw badRequest('Add a note for the company: say what has to change, or why the job was removed.');
  if (job.moderation?.status === 'removed') throw badRequest('This job was already removed.');
  const status = { approve: 'approved', hide: 'hidden', remove: 'removed' }[decision];
  const before = job.moderation?.status || 'approved';
  job.set('moderation.status', status);
  job.set('moderation.decision', status);
  job.set('moderation.decidedBy', req.user._id);
  job.set('moderation.decidedByName', req.user.name);
  job.set('moderation.decidedAt', new Date());
  job.set('moderation.note', req.body.note || '');
  job.set('moderation.checkedVersion', job.version);
  if (decision === 'remove' && job.status === 'Open') job.status = 'Closed';
  await job.save();
  const staff = (await User.find({ companyId: job.companyId, companyRole: { $in: ['owner', 'recruiter'] } }).select('_id')).map((u) => u._id);
  const msg = {
    approve: { title: `“${job.title}” was approved`, body: 'A HireMind admin reviewed your job. It’s visible to students now.' },
    hide: { title: `“${job.title}” needs changes`, body: `A HireMind admin hid this job until it’s edited. ${req.body.note}` },
    remove: { title: `“${job.title}” was removed`, body: `A HireMind admin removed this job. Reason: ${req.body.note}` },
  }[decision];
  await notify(staff, { type: 'risk', ...msg, to: `/recruiter/jobs/${publicId(job)}`, pref: 'status' });
  if (decision === 'remove') {
    const apps = await Application.find({ jobId: job._id }).select('candidateId');
    await notify(apps.map((a) => a.candidateId), { type: 'status', title: `“${job.title}” was taken down`, body: 'HireMind removed this job after a review. If the employer asked you for money or contacted you outside HireMind, please report it.', to: '/student/applications', pref: 'status' });
  }
  await audit(req, `moderation.${decision}`, { targetType: 'job', targetId: job._id, target: job.title, companyId: job.companyId, meta: { from: before, to: status, risk: job.moderation?.riskScore, note: req.body.note } });
  const company = await Company.findById(job.companyId);
  res.json({ item: modItem(job, company) });
}));

adminTrust.post('/moderation/:id/recheck', authorize('job.moderate'), asyncHandler(async (req, res) => {
  const job = await Job.findOne(byPublicId(req.params.id));
  if (!job) throw notFound('Job not found');
  try { await moderateJob(job, { reason: 'admin' }); } catch {
    throw Object.assign(new Error('The AI service isn’t reachable, so the job couldn’t be re-checked. Try again once it’s running.'), { status: 503, code: 'AI_UNAVAILABLE' });
  }
  res.json({ item: modItem(job, await Company.findById(job.companyId)) });
}));

// ---------- companies & verification ----------

async function companyItems(companies) {
  const ids = companies.map((c) => c._id);
  const [docs, owners, jobCounts, held] = await Promise.all([
    File.find({ companyId: { $in: ids }, purpose: 'verification-document' }).select('companyId originalName size createdAt'),
    User.find({ companyId: { $in: ids }, companyRole: 'owner' }).select('companyId name email'),
    Job.aggregate([{ $match: { companyId: { $in: ids }, status: 'Open' } }, { $group: { _id: '$companyId', n: { $sum: 1 } } }]),
    Job.aggregate([{ $match: { companyId: { $in: ids }, 'moderation.status': { $in: ['pending', 'hidden', 'removed'] } } }, { $group: { _id: '$companyId', n: { $sum: 1 } } }]),
  ]);
  const group = (rows) => rows.reduce((m, r) => m.set(String(r.companyId), [...(m.get(String(r.companyId)) || []), r]), new Map());
  const D = group(docs); const O = group(owners);
  const J = new Map(jobCounts.map((r) => [String(r._id), r.n])); const H = new Map(held.map((r) => [String(r._id), r.n]));
  return companies.map((c) => {
    const k = String(c._id); const v = c.verification || {};
    return {
      id: publicId(c), name: c.name, initials: c.initials, color: c.color, industry: c.industry || '', size: c.size || '', location: c.location || '', website: c.website || '',
      joined: isoDate(c.createdAt), plan: c.plan, status: c.status || 'active', statusReason: c.statusReason || '',
      verification: { status: v.status || 'unverified', requestedAt: v.requestedAt || null, decidedAt: v.decidedAt || null, decidedBy: v.decidedByName || null, note: v.note || '',
        risk: v.riskScore ?? null, reasons: v.riskReasons || [], positives: v.riskPositives || [], riskAt: v.riskAt || null },
      documents: (D.get(k) || []).map((d) => ({ id: String(d._id), name: d.originalName, size: d.size, uploadedAt: d.createdAt })),
      owner: (O.get(k) || [])[0] ? { name: O.get(k)[0].name, email: O.get(k)[0].email } : null,
      openJobs: J.get(k) || 0, heldJobs: H.get(k) || 0,
    };
  });
}

adminTrust.get('/companies', authorize('company.verify'), validate({ query: z.object({ view: z.enum(['queue', 'all']).default('all'), q: z.string().trim().max(100).optional() }) }), asyncHandler(async (req, res) => {
  const filter = req.query.view === 'queue' ? { 'verification.status': 'pending' } : {};
  if (req.query.q) filter.name = new RegExp(escapeRegex(req.query.q), 'i');
  const companies = await Company.find(filter).sort({ createdAt: -1 }).limit(300);
  // Requests that were never scored (or scored over a day ago) are scored now, a few at a time.
  const stale = companies.filter((c) => c.verification?.status === 'pending' && (!c.verification.riskAt || Date.now() - c.verification.riskAt > 864e5)).slice(0, 5);
  await Promise.all(stale.map(companyRiskSafe));
  res.json({ items: await companyItems(companies), counts: { pending: await Company.countDocuments({ 'verification.status': 'pending' }), suspended: await Company.countDocuments({ status: 'suspended' }) } });
}));

const findCompany = async (id) => {
  const c = await Company.findOne(byPublicId(id));
  if (!c) throw notFound('Company not found');
  return c;
};

adminTrust.post('/companies/:id/risk', authorize('company.verify'), asyncHandler(async (req, res) => {
  const c = await findCompany(req.params.id);
  const r = await companyRiskSafe(c);
  if (!r) throw Object.assign(new Error('The AI service isn’t reachable, so the risk score couldn’t be updated.'), { status: 503, code: 'AI_UNAVAILABLE' });
  res.json({ item: (await companyItems([c]))[0] });
}));

adminTrust.post('/companies/:id/verification', authorize('company.verify'), validate({ body: z.object({ decision: z.enum(['approve', 'reject', 'request-info']), note: note.optional() }) }), asyncHandler(async (req, res) => {
  const c = await findCompany(req.params.id);
  const { decision } = req.body;
  if (decision !== 'approve' && !req.body.note) throw badRequest(decision === 'reject' ? 'Give the reason for rejecting the request.' : 'Say what information is missing.');
  const before = c.verification?.status || 'unverified';
  const status = { approve: 'verified', reject: 'rejected', 'request-info': 'unverified' }[decision];
  c.set('verification.status', status);
  c.set('verification.decidedAt', new Date());
  c.set('verification.decidedByName', req.user.name);
  c.set('verification.note', req.body.note || '');
  await c.save();
  const owners = await User.find({ companyId: c._id, companyRole: 'owner' }).select('_id email name');
  const msg = {
    approve: { title: `${c.name} is verified`, body: 'You can publish jobs now.' },
    reject: { title: 'Verification request rejected', body: `Reason: ${req.body.note}` },
    'request-info': { title: 'More information needed for verification', body: `${req.body.note} Upload it under Company → Verification and submit again.` },
  }[decision];
  await notify(owners.map((o) => o._id), { type: 'verify', ...msg, to: '/recruiter/company', pref: 'status', emailSubject: `HireMind verification: ${msg.title}` });
  await audit(req, `company.verification.${decision === 'request-info' ? 'request_info' : decision}`, { targetType: 'company', targetId: c._id, target: c.name, companyId: c._id, meta: { from: before, to: status, risk: c.verification?.riskScore, note: req.body.note } });
  res.json({ item: (await companyItems([c]))[0] });
}));

adminTrust.post('/companies/:id/status', authorize('user.manage'), validate({ body: z.object({ status: z.enum(['active', 'suspended']), reason: note.optional() }) }), asyncHandler(async (req, res) => {
  const c = await findCompany(req.params.id);
  if (req.body.status === 'suspended' && !req.body.reason) throw badRequest('A reason is required to suspend a company.');
  if ((c.status || 'active') === req.body.status) throw badRequest(`The company is already ${req.body.status}.`);
  await setCompanyStatus(c, req.body.status, req.body.reason, req.user);
  await audit(req, `company.${req.body.status === 'suspended' ? 'suspend' : 'reactivate'}`, { targetType: 'company', targetId: c._id, target: c.name, companyId: c._id, meta: { reason: req.body.reason } });
  res.json({ item: (await companyItems([c]))[0] });
}));

// ---------- risk center ----------

const flagDto = (f) => ({
  id: String(f._id), kind: f.kind, type: f.type, subject: f.subject, subjectId: f.subjectId ? String(f.subjectId) : null, score: f.score, signals: f.signals, source: f.source,
  status: f.status, resolution: f.resolution, note: f.note || '', decidedBy: f.decidedByName || null, decidedAt: f.decidedAt || null, detected: nowFmt(f.detectedAt), detectedAt: f.detectedAt,
});

adminTrust.get('/risk', authorize('user.manage'), validate({ query: z.object({ status: z.enum(['Open', 'Closed', 'All']).default('All') }) }), asyncHandler(async (req, res) => {
  const filter = req.query.status === 'Open' ? { status: 'Open' } : req.query.status === 'Closed' ? { status: { $ne: 'Open' } } : {};
  const [flags, series, last] = await Promise.all([
    RiskFlag.find(filter).sort({ status: -1, score: -1, detectedAt: -1 }).limit(300),
    anomalySeries(14),
    AuditLog.findOne({ action: 'risk.scan' }).sort({ at: -1 }),
  ]);
  const order = (f) => (f.status === 'Open' ? 0 : 1);
  res.json({ items: flags.sort((a, b) => order(a) - order(b) || b.score - a.score).map(flagDto), series, lastScan: last ? { at: last.at, by: last.actorName, ...last.meta } : null });
}));

adminTrust.post('/risk/scan', authorize('user.manage'), asyncHandler(async (req, res) => {
  try {
    const summary = await runAnomalyScan({ actor: req.user });
    res.json({ summary });
  } catch (err) {
    if (err.code === 'AI_UNREACHABLE' || err.code === 'AI_TIMEOUT') throw Object.assign(new Error('The AI service isn’t reachable, so the scan couldn’t run.'), { status: 503, code: 'AI_UNAVAILABLE' });
    throw err;
  }
}));

// restrict: suspend the account or company behind the flag (reason required). false-positive / resolve: close it.
adminTrust.post('/risk/:id', authorize('user.manage'), validate({ params: z.object({ id: objectId }), body: z.object({ action: z.enum(['restrict', 'false-positive', 'resolve']), note: note.optional() }) }), asyncHandler(async (req, res) => {
  const f = await RiskFlag.findById(req.params.id);
  if (!f) throw notFound('Flag not found');
  if (f.status !== 'Open') throw badRequest('This flag is already closed.');
  const { action } = req.body;
  if (action === 'restrict') {
    if (!req.body.note) throw badRequest('A reason is required to restrict an account.');
    if (!f.subjectId) throw badRequest('This alert isn’t tied to a single account, so there’s nothing to restrict. Resolve it instead.');
    if (f.kind === 'company') {
      const c = await Company.findById(f.subjectId);
      if (!c) throw notFound('Company not found');
      if ((c.status || 'active') !== 'suspended') {
        await setCompanyStatus(c, 'suspended', req.body.note, req.user);
        await audit(req, 'company.suspend', { targetType: 'company', targetId: c._id, target: c.name, companyId: c._id, meta: { reason: req.body.note, flag: String(f._id) } });
      }
    } else if (f.kind === 'job') {
      throw badRequest('Use Job moderation to remove a job.');
    } else {
      const u = await User.findById(f.subjectId);
      if (!u) throw notFound('User not found');
      if (u.role === 'admin') throw forbidden('Admin accounts can’t be restricted here.');
      if (u.status !== 'suspended') {
        const from = u.status;
        u.status = 'suspended'; u.statusReason = req.body.note;
        await u.save();
        await Session.updateMany({ userId: u._id, revokedAt: null }, { revokedAt: new Date() });
        await emails.statusChanged(u, 'suspended', req.body.note);
        await audit(req, 'user.suspended', { targetType: 'user', targetId: u._id, target: `${u.name} (${u.email})`, meta: { from, to: 'suspended', reason: req.body.note, flag: String(f._id) } });
      }
    }
  }
  f.status = action === 'restrict' ? 'Action taken' : 'Resolved';
  f.resolution = { restrict: 'restricted', 'false-positive': 'false-positive', resolve: 'no-action' }[action];
  f.note = req.body.note || ''; f.decidedBy = req.user._id; f.decidedByName = req.user.name; f.decidedAt = new Date();
  await f.save();
  await audit(req, `risk.${action}`, { targetType: f.kind, targetId: f.subjectId, target: f.subject, meta: { flag: String(f._id), type: f.type, score: f.score, note: req.body.note } });
  res.json({ item: flagDto(f) });
}));

// ---------- support tickets (agents) ----------

const ticketDto = (t, { forAgent = true } = {}) => ({
  id: ticketNo(t.number), from: t.fromName, role: t.fromRole, email: forAgent ? t.email : undefined, subject: t.subject, body: t.body, context: t.context || '',
  created: nowFmt(t.createdAt), createdAt: t.createdAt, updatedAt: t.updatedAt, status: t.status,
  assignee: t.assigneeName || null, assigneeId: t.assigneeId ? String(t.assigneeId) : null,
  messages: (t.messages || []).map((m) => ({ from: m.fromName, role: m.fromRole, text: m.text, at: m.at })),
  ...(forAgent ? {
    category: t.category || 'Needs triage', priority: t.priority, aiCategory: t.ai?.category || null, aiPriority: t.ai?.priority || null, confidence: t.ai?.confidence ?? null,
    sentiment: t.ai?.sentiment || null, similar: t.ai?.similar || [], method: t.ai?.method || null, draft: t.ai?.reply || '', correction: t.correction?.to ? t.correction : null,
  } : {}),
});

const findTicket = async (id) => {
  const n = Number(String(id).replace(/^TCK-/i, ''));
  const t = Number.isInteger(n) ? await Ticket.findOne({ number: n }) : null;
  if (!t) throw notFound('Ticket not found');
  return t;
};

adminTrust.get('/tickets', authorize('support.manage'), validate({ query: z.object({ status: z.enum(['Open', 'In progress', 'Resolved', 'Active', 'All']).default('All'), category: z.string().max(60).optional() }) }), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status === 'Active') filter.status = { $ne: 'Resolved' };
  else if (req.query.status !== 'All') filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;
  const [items, agents] = await Promise.all([Ticket.find(filter).sort({ createdAt: -1 }).limit(300), User.find({ role: 'admin', status: 'active' }).select('name')]);
  res.json({ items: items.map((t) => ticketDto(t)), agents: agents.map((a) => ({ id: String(a._id), name: a.name })), categories: ['Fraud report', 'Account & verification', 'Billing', 'Resume parsing', 'Bug report', 'Harassment', 'Product question'] });
}));

adminTrust.patch('/tickets/:id', authorize('support.manage'), validate({ body: z.object({
  status: z.enum(['Open', 'In progress', 'Resolved']).optional(), assigneeId: objectId.nullable().optional(), category: z.string().trim().min(2).max(60).optional(), priority: z.enum(['Urgent', 'High', 'Medium', 'Low']).optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const t = await findTicket(req.params.id);
  const changes = {};
  if (req.body.status && req.body.status !== t.status) { changes.status = [t.status, req.body.status]; t.status = req.body.status; t.resolvedAt = req.body.status === 'Resolved' ? new Date() : null; }
  if (req.body.assigneeId !== undefined) {
    const a = req.body.assigneeId ? await User.findOne({ _id: req.body.assigneeId, role: 'admin' }).select('name') : null;
    if (req.body.assigneeId && !a) throw badRequest('Tickets can only be assigned to admins.');
    t.assigneeId = a?._id || null; t.assigneeName = a?.name || null; changes.assignee = a?.name || null;
    if (a && String(a._id) !== String(req.user._id)) await notify(a._id, { type: 'ticket', title: `${ticketNo(t.number)} assigned to you`, body: t.subject, to: '/admin/support' });
  }
  if (req.body.priority) { changes.priority = [t.priority, req.body.priority]; t.priority = req.body.priority; }
  if (req.body.category && req.body.category !== t.category) {
    // A correction is feedback for the triage model: kept on the ticket and in the audit log.
    changes.category = [t.category, req.body.category];
    t.correction = { from: t.ai?.category || t.category, to: req.body.category, byName: req.user.name, at: new Date() };
    t.category = req.body.category;
  }
  await t.save();
  await audit(req, changes.category ? 'ticket.recategorize' : 'ticket.update', { targetType: 'ticket', targetId: t._id, target: ticketNo(t.number), meta: changes });
  res.json({ item: ticketDto(t) });
}));

adminTrust.post('/tickets/:id/draft', authorize('support.manage'), asyncHandler(async (req, res) => {
  const t = await findTicket(req.params.id);
  try {
    const r = await aiClient.call('/v1/tickets/reply', { method: 'POST', body: { category: t.category || 'Product question', name: t.fromName }, timeoutMs: 4000 });
    res.json({ reply: r.reply });
  } catch {
    throw Object.assign(new Error('The AI service isn’t reachable, so no draft is available. Write the reply yourself.'), { status: 503, code: 'AI_UNAVAILABLE' });
  }
}));

adminTrust.post('/tickets/:id/reply', authorize('support.manage'), validate({ body: z.object({ text: z.string().trim().min(2).max(5000), status: z.enum(['In progress', 'Resolved']).default('In progress') }) }), asyncHandler(async (req, res) => {
  const t = await findTicket(req.params.id);
  t.messages.push({ fromId: req.user._id, fromName: req.user.name, fromRole: 'agent', text: req.body.text });
  t.status = req.body.status; t.resolvedAt = t.status === 'Resolved' ? new Date() : null;
  if (!t.assigneeId) { t.assigneeId = req.user._id; t.assigneeName = req.user.name; }
  await t.save();
  const user = await User.findById(t.userId).select('role email name status');
  if (user) {
    await notify(user._id, { type: 'ticket', title: `HireMind support replied: ${t.subject}`, body: req.body.text.slice(0, 160), to: supportPath(user.role) });
    if (user.status === 'active') await sendMail({ to: user.email, subject: `Re: ${t.subject} [${ticketNo(t.number)}]`, title: 'HireMind support', body: req.body.text.replace(/\n/g, '<br>') });
  }
  await audit(req, 'ticket.reply', { targetType: 'ticket', targetId: t._id, target: ticketNo(t.number), meta: { status: t.status } });
  res.json({ item: ticketDto(t) });
}));

// ---------- complaints ----------

const complaintDto = (c) => ({
  id: complaintNo(c.number), against: c.against, targetType: c.targetType, targetId: c.targetId ? String(c.targetId) : null, by: c.byName || 'Anonymous', type: c.reason,
  detail: c.detail || '', date: isoDate(c.createdAt), status: c.status, note: c.note || '', decidedBy: c.decidedByName || null, decidedAt: c.decidedAt || null,
});

adminTrust.get('/complaints', authorize('support.manage'), asyncHandler(async (req, res) => {
  const items = await Complaint.find({}).sort({ createdAt: -1 }).limit(300);
  res.json({ items: items.map(complaintDto) });
}));

adminTrust.patch('/complaints/:id', authorize('support.manage'), validate({ body: z.object({ status: z.enum(['Investigating', 'Action taken', 'Resolved', 'Dismissed']), note: note.optional() }) }), asyncHandler(async (req, res) => {
  const n = Number(String(req.params.id).replace(/^CMP-/i, ''));
  const c = Number.isInteger(n) ? await Complaint.findOne({ number: n }) : null;
  if (!c) throw notFound('Complaint not found');
  if (['Action taken', 'Resolved', 'Dismissed'].includes(req.body.status) && !req.body.note) throw badRequest('Add a resolution note.');
  const from = c.status;
  c.status = req.body.status; c.note = req.body.note || c.note; c.decidedBy = req.user._id; c.decidedByName = req.user.name; c.decidedAt = new Date();
  await c.save();
  if (c.byId && ['Action taken', 'Resolved', 'Dismissed'].includes(c.status)) {
    const by = await User.findById(c.byId).select('role');
    await notify(c.byId, { type: 'ticket', title: `Your report about ${c.against} was reviewed`, body: c.status === 'Action taken' ? 'Thank you. We reviewed it and took action.' : 'Thank you. We reviewed it; see the details in Help & support.', to: supportPath(by?.role) });
  }
  await audit(req, 'complaint.update', { targetType: 'complaint', targetId: c._id, target: complaintNo(c.number), meta: { from, to: c.status, note: req.body.note } });
  res.json({ item: complaintDto(c) });
}));

// =====================================================================================================================
// Students and recruiters: contact support, report a job / company / user
// =====================================================================================================================
export const support = Router();
support.use(authenticate);

async function triageTicket(t) {
  const past = await Ticket.find({ status: 'Resolved', _id: { $ne: t._id } }).sort({ resolvedAt: -1 }).limit(200).select('number subject body');
  const r = await aiClient.call('/v1/tickets/classify', { method: 'POST', timeoutMs: 6000, body: { subject: t.subject, body: t.body, name: t.fromName, past: past.map((p) => ({ id: ticketNo(p.number), subject: p.subject, body: p.body.slice(0, 2000) })) } });
  t.ai = { category: r.category, priority: r.priority, confidence: r.confidence, sentiment: r.sentiment, similar: r.similar, method: r.method, reply: r.reply, at: new Date() };
  if (!t.correction?.to) t.category = r.category;
  t.priority = r.priority;
  await t.save();
  return r;
}

const myTicketDto = (t) => ticketDto(t, { forAgent: false });

support.get('/tickets', asyncHandler(async (req, res) => {
  const items = await Ticket.find({ userId: req.user._id }).sort({ updatedAt: -1 }).limit(100);
  const reports = await Complaint.find({ byId: req.user._id }).sort({ createdAt: -1 }).limit(50);
  res.json({ items: items.map(myTicketDto), reports: reports.map((c) => ({ id: complaintNo(c.number), against: c.against, type: c.reason, date: isoDate(c.createdAt), status: c.status, note: ['Action taken', 'Resolved', 'Dismissed'].includes(c.status) ? c.note || '' : '' })) });
}));

support.post('/tickets', validate({ body: z.object({ subject: z.string().trim().min(4).max(200), body: z.string().trim().min(10).max(5000), context: z.string().trim().max(200).optional() }) }), asyncHandler(async (req, res) => {
  const recent = await Ticket.countDocuments({ userId: req.user._id, createdAt: { $gte: new Date(Date.now() - 3600e3) } });
  if (recent >= 5) throw badRequest('You’ve opened several tickets in the last hour. Please add to an existing ticket instead.');
  const t = await Ticket.create({
    number: await nextNumber('ticket', 4830), userId: req.user._id, fromName: req.user.name, fromRole: req.user.role === 'recruiter' ? 'Recruiter' : 'Student', email: req.user.email,
    subject: req.body.subject, body: req.body.body, context: req.body.context, category: 'Needs triage',
  });
  try { await triageTicket(t); } catch (err) { logger.warn({ err: err.message }, 'Ticket triage unavailable'); }
  const admins = (await User.find({ role: 'admin', status: 'active' }).select('_id')).map((u) => u._id);
  await notify(admins, { type: 'ticket', title: `New ticket ${ticketNo(t.number)}${t.priority === 'Urgent' ? ' (urgent)' : ''}`, body: `${t.category} · ${t.subject}`, to: '/admin/support' });
  await audit(req, 'ticket.create', { targetType: 'ticket', targetId: t._id, target: ticketNo(t.number) });
  res.status(201).json({ item: myTicketDto(t) });
}));

support.post('/tickets/:id/messages', validate({ body: z.object({ text: z.string().trim().min(2).max(5000) }) }), asyncHandler(async (req, res) => {
  const t = await findTicket(req.params.id);
  if (String(t.userId) !== String(req.user._id)) throw notFound('Ticket not found');
  t.messages.push({ fromId: req.user._id, fromName: req.user.name, fromRole: 'user', text: req.body.text });
  if (t.status === 'Resolved') { t.status = 'Open'; t.resolvedAt = null; }
  await t.save();
  if (t.assigneeId) await notify(t.assigneeId, { type: 'ticket', title: `${req.user.name} replied on ${ticketNo(t.number)}`, body: req.body.text.slice(0, 160), to: '/admin/support' });
  res.json({ item: myTicketDto(t) });
}));

const REASONS = ['Asks for money', 'Fake or misleading', 'Discriminatory', 'Abusive messages', 'No response after interview', 'Spam', 'Other'];

support.post('/reports', validate({ body: z.object({
  targetType: z.enum(['job', 'company', 'user']), targetId: z.string().trim().min(1).max(40), reason: z.enum(REASONS), detail: z.string().trim().max(2000).optional(),
}) }), asyncHandler(async (req, res) => {
  const { targetType, targetId, reason, detail } = req.body;
  let target; let against; let companyId = null;
  if (targetType === 'job') {
    target = await Job.findOne(byPublicId(targetId));
    if (!target) throw notFound('Job not found');
    const c = await Company.findById(target.companyId).select('name');
    against = `${target.title} (${c?.name || 'company'})`; companyId = target.companyId;
  } else if (targetType === 'company') {
    target = await Company.findOne(byPublicId(targetId));
    if (!target) throw notFound('Company not found');
    against = target.name; companyId = target._id;
  } else {
    target = await User.findOne(byPublicId(targetId));
    if (!target || target.role === 'admin') throw notFound('User not found');
    if (String(target._id) === String(req.user._id)) throw badRequest('You can’t report yourself.');
    against = target.name;
  }
  if (req.user.companyId && companyId && String(req.user.companyId) === String(companyId)) throw badRequest('You can’t report your own company.');
  const existing = await Complaint.findOne({ byId: req.user._id, targetId: target._id, status: { $in: ['Open', 'Investigating'] } });
  if (existing) return res.json({ item: complaintDto(existing), duplicate: true });
  const c = await Complaint.create({ number: await nextNumber('complaint', 311), byId: req.user._id, byName: req.user.name, targetType, targetId: target._id, against, reason, detail });
  if (targetType === 'job') {
    target.set('moderation.reports', (target.moderation?.reports || 0) + 1);
    if (reason === 'Asks for money' && ['approved', undefined, null].includes(target.moderation?.status)) target.set('moderation.status', 'review');
    await target.save();
    await moderateNowOrLater(target, 'report');
  }
  if (reason === 'Asks for money' || reason === 'Abusive messages') {
    await raiseFlag({ kind: targetType === 'user' ? 'user' : 'company', type: reason === 'Asks for money' ? 'Fraud report' : 'Harassment report', subjectId: targetType === 'user' ? target._id : companyId, subject: targetType === 'user' ? `${against} (user)` : `${(await Company.findById(companyId).select('name'))?.name} (company)`, score: 60, source: 'report', signals: [`${req.user.name}: ${reason}${detail ? ` · “${detail.slice(0, 120)}”` : ''}`] });
  }
  const admins = (await User.find({ role: 'admin', status: 'active' }).select('_id')).map((u) => u._id);
  await notify(admins, { type: 'ticket', title: `New report: ${reason}`, body: against, to: '/admin/complaints' });
  await audit(req, 'report.create', { targetType, targetId: target._id, target: against, meta: { reason } });
  res.status(201).json({ item: complaintDto(c) });
}));
