import { permissionsFor, PERMISSIONS } from '../../lib/permissions.js';
import { assertSeatAvailable, effectivePlan, usageFor } from '../../lib/billing.js';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Company, User, Job, OneTimeToken, File, Session } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { emails } from '../../lib/mailer.js';
import { sha256 } from '../../lib/tokens.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { companyRoleLabel, oneTime } from '../auth/auth.service.js';
import { byPublicId } from '../../lib/ids.js';
import { notify } from '../../lib/notify.js';
import { companyRiskSafe } from '../trust/trust.service.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const ROLES = ['owner', 'recruiter', 'hiringManager', 'interviewer'];

export const publicCompany = (c) => ({
  id: String(c._id), legacyId: c.seedKey || null, name: c.name, initials: c.initials, color: c.color, industry: c.industry, size: c.size,
  founded: c.founded, location: c.location, website: c.website, about: c.about, benefits: c.benefits, techStack: c.techStack, rating: c.rating,
  verified: c.verification?.status === 'verified', verificationStatus: c.verification?.status || 'unverified', plan: c.plan, joined: c.createdAt, status: c.status || 'active',
});

// Public invitation lookup (used by the "accept invitation" page before the person has an account).
router.get('/invitations/:token', asyncHandler(async (req, res) => {
  const inv = await OneTimeToken.findOne({ type: 'invite', tokenHash: sha256(req.params.token), usedAt: null, expiresAt: { $gt: new Date() } });
  if (!inv) throw notFound('This invitation is invalid or has expired.');
  const [company, inviter] = await Promise.all([Company.findById(inv.companyId), User.findById(inv.invitedBy)]);
  res.json({ email: inv.email, company: company?.name, companyRole: companyRoleLabel(inv.companyRole), invitedBy: inviter?.name });
}));

router.use(authenticate);

router.get('/me', authorize('company.view'), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId);
  if (!c) throw notFound('Company not found');
  const docs = await File.find({ companyId: c._id, purpose: 'verification-document' }).select('originalName size createdAt');
  res.json({ company: { ...publicCompany(c), verification: { status: c.verification?.status, note: c.verification?.note || '', documents: docs.map((d) => ({ id: String(d._id), name: d.originalName, size: d.size, uploadedAt: d.createdAt })), decidedAt: c.verification?.decidedAt } } });
}));

const companyPatch = z.object({
  name: z.string().trim().min(2).max(120), industry: z.string().trim().max(80), size: z.string().max(40), founded: z.number().int().min(1900).max(2100),
  location: z.string().trim().max(120), website: z.string().trim().max(200), about: z.string().trim().max(2000),
  benefits: z.array(z.string().trim().max(120)).max(20), techStack: z.array(z.string().trim().max(60)).max(30),
}).partial().strict();

router.patch('/me', authorize('company.manage'), validate({ body: companyPatch }), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId);
  if (!c) throw notFound('Company not found');
  Object.assign(c, req.body);
  if (req.body.name) c.initials = req.body.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  await c.save();
  await audit(req, 'company.update', { targetType: 'company', targetId: c._id, target: c.name, meta: { fields: Object.keys(req.body) } });
  res.json({ company: publicCompany(c) });
}));

router.post('/me/verification', authorize('company.manage'), validate({ body: z.object({ documentIds: z.array(objectId).min(1).max(5) }) }), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId);
  if (c.verification?.status === 'verified') throw badRequest('Your company is already verified.');
  const docs = await File.countDocuments({ _id: { $in: req.body.documentIds }, companyId: c._id, purpose: 'verification-document' });
  if (docs !== req.body.documentIds.length) throw badRequest('Upload the documents first, then submit them for verification.');
  c.verification = { ...(c.verification?.toObject?.() || {}), status: 'pending', documents: req.body.documentIds, requestedAt: new Date(), note: '' };
  await c.save();
  await companyRiskSafe(c); // scored for the admin queue; if the AI service is down it's scored when an admin opens the queue
  const admins = (await User.find({ role: 'admin', status: 'active' }).select('_id')).map((u) => u._id);
  await notify(admins, { type: 'verify', title: `Verification request: ${c.name}`, body: c.verification?.riskScore != null ? `Risk ${c.verification.riskScore}` : 'Waiting for review', to: '/admin/companies' });
  await audit(req, 'company.verification_request', { targetType: 'company', targetId: c._id, target: c.name, meta: { documents: docs } });
  res.json({ company: publicCompany(c) });
}));

router.get('/me/members', authorize('company.view'), asyncHandler(async (req, res) => {
  const [members, invites] = await Promise.all([
    User.find({ companyId: req.user.companyId, status: { $ne: 'deleted' } }).sort({ createdAt: 1 }),
    OneTimeToken.find({ type: 'invite', companyId: req.user.companyId, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }),
  ]);
  const jobCounts = await Job.aggregate([{ $match: { companyId: req.user.companyId } }, { $group: { _id: '$recruiter', n: { $sum: 1 } } }]);
  const jobsBy = Object.fromEntries(jobCounts.map((j) => [j._id, j.n]));
  res.json({
    members: members.map((m) => ({ id: String(m._id), name: m.name, email: m.email, role: companyRoleLabel(m.companyRole), companyRole: m.companyRole, title: m.title || '', jobs: jobsBy[m.name] || 0, lastActive: m.lastLoginAt || null, isYou: String(m._id) === String(req.user._id) })),
    invitations: invites.map((i) => ({ id: String(i._id), email: i.email, role: companyRoleLabel(i.companyRole), companyRole: i.companyRole, expiresAt: i.expiresAt })),
    // What each company role can do right now (admins can edit roles), for "What each role can do".
    roles: ['owner', 'recruiter', 'hiringManager', 'interviewer'].map((r) => ({ key: r, label: companyRoleLabel(r), permissions: permissionsFor({ role: 'recruiter', companyRole: r }).map((p) => PERMISSIONS[p]) })),
  });
}));

// The company's plan, limits and this month's usage (recruiter Settings).
router.get('/me/plan', authorize('company.view'), asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId);
  if (!c) throw notFound('Company not found');
  const plan = effectivePlan(c);
  const usage = (await usageFor([c]))[String(c._id)];
  res.json({ plan: { id: plan.id, price: plan.price, features: plan.features }, subscription: { status: c.subscription?.status || 'active', renewsAt: c.subscription?.renewsAt || null }, limits: { jobs: plan.jobs, seats: plan.seats, aiScreens: plan.aiScreens }, usage });
}));

router.post('/me/invitations', authorize('team.manage'), validate({ body: z.object({ email: z.string().trim().toLowerCase().email(), companyRole: z.enum(ROLES).exclude(['owner']) }) }), asyncHandler(async (req, res) => {
  const { email, companyRole } = req.body;
  if (await User.exists({ email })) throw conflict('That email already has a HireMind account. Ask them to use a different work email.');
  await OneTimeToken.updateMany({ type: 'invite', companyId: req.user.companyId, email, usedAt: null }, { usedAt: new Date() }); // replace older invites
  await assertSeatAvailable(req.user.companyId);
  const token = await oneTime('invite', { email, companyId: req.user.companyId, companyRole, invitedBy: req.user._id }, 7 * 864e5);
  const company = await Company.findById(req.user.companyId);
  await emails.invite(email, company.name, req.user.name, companyRoleLabel(companyRole), token);
  await audit(req, 'team.invite', { targetType: 'invitation', target: email, meta: { companyRole } });
  res.status(201).json({ invitation: { email, role: companyRoleLabel(companyRole) } });
}));

router.delete('/me/invitations/:id', authorize('team.manage'), validate({ params: z.object({ id: objectId }) }), asyncHandler(async (req, res) => {
  const r = await OneTimeToken.updateOne({ _id: req.params.id, type: 'invite', companyId: req.user.companyId, usedAt: null }, { usedAt: new Date() });
  if (!r.matchedCount) throw notFound('Invitation not found');
  await audit(req, 'team.invite_revoke', { targetType: 'invitation', targetId: req.params.id });
  res.status(204).end();
}));

async function loadMember(req) {
  const m = await User.findOne({ _id: req.params.userId, companyId: req.user.companyId });
  if (!m) throw notFound('Team member not found');
  if (String(m._id) === String(req.user._id)) throw forbidden('You can’t change your own role or remove yourself.');
  return m;
}

router.patch('/me/members/:userId', authorize('team.manage'), validate({ params: z.object({ userId: objectId }), body: z.object({ companyRole: z.enum(ROLES) }) }), asyncHandler(async (req, res) => {
  const m = await loadMember(req);
  const before = m.companyRole;
  m.companyRole = req.body.companyRole;
  await m.save();
  await audit(req, 'team.role_change', { targetType: 'user', targetId: m._id, target: m.name, meta: { from: before, to: m.companyRole } });
  res.json({ member: { id: String(m._id), role: companyRoleLabel(m.companyRole), companyRole: m.companyRole } });
}));

router.delete('/me/members/:userId', authorize('team.manage'), validate({ params: z.object({ userId: objectId }) }), asyncHandler(async (req, res) => {
  const m = await loadMember(req);
  m.companyId = null; m.companyRole = null; m.status = 'suspended'; m.statusReason = 'Removed from company team';
  await m.save();
  await Session.updateMany({ userId: m._id, revokedAt: null }, { revokedAt: new Date() });
  await audit(req, 'team.remove', { targetType: 'user', targetId: m._id, target: m.name });
  res.status(204).end();
}));

// Accepts the ObjectId or the prototype id of seeded companies (comp-001).
router.get('/:id', validate({ params: z.object({ id: z.string().min(1).max(40) }) }), asyncHandler(async (req, res) => {
  const c = await Company.findOne(byPublicId(req.params.id));
  if (!c) throw notFound('Company not found');
  res.json({ company: publicCompany(c) });
}));

export default router;
