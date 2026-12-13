import { Router } from 'express';
import { isBlind } from '../../lib/blind.js';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { passwordSchema } from '../../lib/password.js';
import { audit } from '../../lib/audit.js';
import { Company } from '../../models/index.js';
import * as svc from './auth.service.js';

const router = Router();
const email = z.string().trim().email().max(200);

// Recruiters also get their effective blind-review setting (their own choice, else the company default).
const withBlind = async (user) => ({ ...svc.publicUser(user), ...(user.role === 'recruiter' ? { blind: await isBlind(user) } : {}) });

const sendSession = async (res, status, { user, accessToken, refreshToken }) => {
  res.cookie(svc.REFRESH_COOKIE, refreshToken, svc.cookieOptions());
  res.status(status).json({ accessToken, user: await withBlind(user) });
};

router.post('/register', authLimiter, validate({ body: z.object({
  name: z.string().trim().min(2).max(100), email, password: passwordSchema,
  role: z.enum(['student', 'recruiter']).default('student'),
  companyName: z.string().trim().min(2).max(120).optional(),
  inviteToken: z.string().optional(),
}).refine((b) => b.role !== 'recruiter' || b.inviteToken || b.companyName, { message: 'Company name is required for recruiters', path: ['companyName'] }) }),
asyncHandler(async (req, res) => {
  const r = await svc.register(req.body, req);
  req.user = r.user;
  await audit(req, 'auth.register', { targetType: 'user', targetId: r.user._id, target: r.user.email, meta: { role: r.user.role, viaInvite: !!req.body.inviteToken } });
  await sendSession(res, 201, r);
}));

router.post('/login', authLimiter, validate({ body: z.object({ email, password: z.string().min(1).max(200) }) }), asyncHandler(async (req, res) => {
  const r = await svc.login(req.body, req);
  await sendSession(res, 200, r);
}));

router.post('/refresh', asyncHandler(async (req, res) => {
  try {
    await sendSession(res, 200, await svc.refresh(req.cookies?.[svc.REFRESH_COOKIE], req));
  } catch (e) {
    res.clearCookie(svc.REFRESH_COOKIE, { path: '/api/auth' });
    throw e;
  }
}));

router.post('/logout', asyncHandler(async (req, res) => {
  await svc.logout(req.cookies?.[svc.REFRESH_COOKIE], false);
  res.clearCookie(svc.REFRESH_COOKIE, { path: '/api/auth' });
  res.status(204).end();
}));

router.post('/logout-all', authenticate, asyncHandler(async (req, res) => {
  await svc.logout(null, true, req.user);
  res.clearCookie(svc.REFRESH_COOKIE, { path: '/api/auth' });
  await audit(req, 'auth.logout_all', { targetType: 'user', targetId: req.user._id });
  res.status(204).end();
}));

router.post('/verify-email', authLimiter, validate({ body: z.object({ token: z.string().min(10) }) }), asyncHandler(async (req, res) => {
  const user = await svc.verifyEmail(req.body.token);
  res.json({ user: svc.publicUser(user) });
}));

router.post('/resend-verification', authenticate, authLimiter, asyncHandler(async (req, res) => {
  if (!req.user.emailVerified) await svc.sendVerification(req.user);
  res.status(202).json({ sent: !req.user.emailVerified });
}));

router.post('/forgot-password', authLimiter, validate({ body: z.object({ email }) }), asyncHandler(async (req, res) => {
  await svc.forgotPassword(req.body.email);
  res.status(202).json({ message: 'If an account exists for that email, a reset link is on its way.' });
}));

router.post('/reset-password', authLimiter, validate({ body: z.object({ token: z.string().min(10), password: passwordSchema }) }), asyncHandler(async (req, res) => {
  const user = await svc.resetPassword(req.body.token, req.body.password);
  req.user = user;
  await audit(req, 'auth.password_reset', { targetType: 'user', targetId: user._id });
  res.json({ ok: true });
}));

router.post('/change-password', authenticate, validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }) }), asyncHandler(async (req, res) => {
  await svc.changePassword(req.user, req.body.currentPassword, req.body.newPassword);
  await audit(req, 'auth.password_change', { targetType: 'user', targetId: req.user._id });
  res.json({ ok: true });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const c = req.user.companyId ? await Company.findById(req.user.companyId).select('name initials color verification.status plan seedKey') : null;
  const company = c && { id: String(c._id), legacyId: c.seedKey || null, name: c.name, initials: c.initials, color: c.color, plan: c.plan, verified: c.verification?.status === 'verified', verificationStatus: c.verification?.status || 'unverified' };
  res.json({ user: await withBlind(req.user), company, impersonatedBy: req.impersonatedBy });
}));

export default router;
