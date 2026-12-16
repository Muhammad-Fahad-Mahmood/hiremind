import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { User, StudentProfile, Application, Company, Job, AuditLog, Session } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { emails } from '../../lib/mailer.js';
import { signAccessToken } from '../../lib/tokens.js';
import { can } from '../../lib/permissions.js';
import { pageQuery, pageResult } from '../../lib/paginate.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { companyRoleLabel } from '../auth/auth.service.js';

const router = Router();
router.use(authenticate);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/users', authorize('user.manage'), validate({ query: pageQuery.extend({
  role: z.enum(['student', 'recruiter', 'admin']).optional(), status: z.enum(['active', 'pending', 'flagged', 'suspended', 'deleted']).optional(), q: z.string().trim().max(100).optional(),
}) }), asyncHandler(async (req, res) => {
  const { role, status, q } = req.query;
  const filter = { ...(role && { role }), ...(status ? { status } : { status: { $ne: 'deleted' } }) };
  if (q) filter.$or = [{ name: new RegExp(escape(q), 'i') }, { email: new RegExp(escape(q), 'i') }];
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((req.query.page - 1) * req.query.pageSize).limit(req.query.pageSize),
    User.countDocuments(filter),
  ]);
  const ids = users.map((u) => u._id);
  const [profiles, appCounts, companies, jobCounts] = await Promise.all([
    StudentProfile.find({ userId: { $in: ids } }).select('userId location'),
    Application.aggregate([{ $match: { candidateId: { $in: ids } } }, { $group: { _id: '$candidateId', n: { $sum: 1 } } }]),
    Company.find({ _id: { $in: users.map((u) => u.companyId).filter(Boolean) } }).select('name'),
    Job.aggregate([{ $match: { recruiter: { $in: users.map((u) => u.name) } } }, { $group: { _id: '$recruiter', n: { $sum: 1 } } }]),
  ]);
  const loc = Object.fromEntries(profiles.map((p) => [String(p.userId), p.location]));
  const apps = Object.fromEntries(appCounts.map((a) => [String(a._id), a.n]));
  const comp = Object.fromEntries(companies.map((c) => [String(c._id), c.name]));
  const jobs = Object.fromEntries(jobCounts.map((j) => [j._id, j.n]));
  const items = users.map((u) => ({
    id: String(u._id), name: u.name, email: u.email, role: u.role, status: u.status, statusReason: u.statusReason, emailVerified: u.emailVerified,
    joined: u.createdAt, lastLoginAt: u.lastLoginAt, locked: !!(u.lockedUntil && u.lockedUntil > new Date()),
    city: loc[String(u._id)] || '', applications: apps[String(u._id)] || 0,
    company: comp[String(u.companyId)] || '', companyRole: u.companyRole ? companyRoleLabel(u.companyRole) : '', jobs: jobs[u.name] || 0,
  }));
  res.json(pageResult(items, total, req.query));
}));

router.patch('/users/:id/status', authorize('user.manage'), validate({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({ status: z.enum(['active', 'flagged', 'suspended']), reason: z.string().trim().max(300).optional() }),
}), asyncHandler(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw notFound('User not found');
  if (u.role === 'admin') throw forbidden('Admin accounts can’t be changed here.');
  if (req.body.status === 'suspended' && !req.body.reason) throw badRequest('A reason is required to suspend an account.');
  const before = u.status;
  u.status = req.body.status; u.statusReason = req.body.reason || null;
  await u.save();
  if (u.status === 'suspended') await Session.updateMany({ userId: u._id, revokedAt: null }, { revokedAt: new Date() });
  if (before !== u.status) await emails.statusChanged(u, u.status, req.body.reason);
  await audit(req, `user.${u.status === 'active' ? 'reactivate' : u.status}`, { targetType: 'user', targetId: u._id, target: `${u.name} (${u.email})`, meta: { from: before, to: u.status, reason: req.body.reason } });
  res.json({ user: { id: String(u._id), status: u.status, statusReason: u.statusReason } });
}));

// Support impersonation: a 15-minute access token for the target user, fully audited. Admins can't be impersonated.
router.post('/users/:id/impersonate', authorize('user.manage'), validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }), body: z.object({ reason: z.string().trim().min(5).max(300) }) }), asyncHandler(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw notFound('User not found');
  if (u.role === 'admin') throw forbidden('Admin accounts can’t be impersonated.');
  await audit(req, 'user.impersonate.start', { targetType: 'user', targetId: u._id, target: `${u.name} (${u.email})`, meta: { reason: req.body.reason } });
  res.json({ accessToken: signAccessToken(u, { imp: String(req.user._id) }), expiresIn: 900, user: { id: String(u._id), name: u.name, role: u.role } });
}));

// Audit log: admins see everything; company owners see their own company's entries.
router.get('/audit', authorize('audit.view'), validate({ query: pageQuery.extend({ q: z.string().trim().max(100).optional(), actorRole: z.string().max(40).optional() }) }), asyncHandler(async (req, res) => {
  const filter = can(req.user, 'user.manage') ? {} : { companyId: req.user.companyId };
  if (req.query.actorRole) filter.actorRole = req.query.actorRole;
  if (req.query.q) { const rx = new RegExp(escape(req.query.q), 'i'); filter.$or = [{ action: rx }, { actorName: rx }, { target: rx }]; }
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ at: -1 }).skip((req.query.page - 1) * req.query.pageSize).limit(req.query.pageSize).lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json(pageResult(items.map((l) => ({ id: String(l._id), at: l.at, actor: l.actorName, role: l.actorRole, action: l.action, target: l.target || l.targetId || '', ip: l.ip, meta: l.meta })), total, req.query));
}));

export default router;
