import { settings } from '../../lib/settings.js';
import { randomUUID } from 'node:crypto';
import { config, isProd } from '../../config.js';
import { User, StudentProfile, Company, Session, OneTimeToken, AuditLog } from '../../models/index.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { randomToken, sha256, signAccessToken } from '../../lib/tokens.js';
import { emails } from '../../lib/mailer.js';
import { permissionsFor } from '../../lib/permissions.js';
import { AppError, badRequest, conflict, unauthorized } from '../../lib/errors.js';

export const REFRESH_COOKIE = 'hm_rt';
const DAY = 864e5;
const COMPANY_ROLE_LABEL = { owner: 'Company Owner', recruiter: 'Recruiter', hiringManager: 'Hiring Manager', interviewer: 'Interviewer' };
export const companyRoleLabel = (r) => COMPANY_ROLE_LABEL[r] || r;

export const cookieOptions = () => ({ httpOnly: true, secure: isProd, sameSite: 'lax', path: '/api/auth', maxAge: config.REFRESH_TOKEN_DAYS * DAY });

export function publicUser(user) {
  return {
    id: String(user._id), email: user.email, name: user.name, role: user.role, status: user.status, emailVerified: user.emailVerified,
    companyId: user.companyId ? String(user.companyId) : null, companyRole: user.companyRole, title: user.title, phone: user.phone,
    consent: user.consent, notificationPrefs: user.notificationPrefs, permissions: permissionsFor(user),
    recruiterPrefs: user.role === 'recruiter' ? { blind: user.recruiterPrefs?.blind ?? null } : undefined,
    legacyId: user.seedKey || null, createdAt: user.createdAt,
  };
}

async function issueSession(user, req, family = randomUUID()) {
  const refresh = randomToken();
  await Session.create({ userId: user._id, family, tokenHash: sha256(refresh), expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_DAYS * DAY), userAgent: req.get('user-agent'), ip: req.ip });
  return { accessToken: signAccessToken(user), refreshToken: refresh, family };
}

async function oneTime(type, data, ttlMs) {
  const token = randomToken();
  await OneTimeToken.create({ type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs), ...data });
  return token;
}

async function consume(type, token) {
  const doc = await OneTimeToken.findOne({ type, tokenHash: sha256(token || '') });
  if (!doc || doc.usedAt || doc.expiresAt < new Date()) throw new AppError(400, 'TOKEN_INVALID', 'This link is invalid or has expired.');
  doc.usedAt = new Date();
  await doc.save();
  return doc;
}

export async function sendVerification(user) {
  const token = await oneTime('verify-email', { userId: user._id }, DAY);
  await emails.verify(user, token);
}

export async function register({ name, email, password, role, companyName, inviteToken }, req) {
  if (await User.exists({ email: email.toLowerCase() })) throw conflict('An account with this email already exists. Try signing in.');
  let invite = null;
  if (inviteToken) {
    invite = await OneTimeToken.findOne({ type: 'invite', tokenHash: sha256(inviteToken), usedAt: null, expiresAt: { $gt: new Date() } });
    if (!invite) throw new AppError(400, 'TOKEN_INVALID', 'This invitation is invalid or has expired.');
    if (invite.email !== email.toLowerCase()) throw badRequest('Use the email address the invitation was sent to.');
  }
  const user = new User({ name, email, role: invite ? 'recruiter' : role, passwordHash: await hashPassword(password), passwordChangedAt: new Date(), emailVerified: !!invite });
  if (invite) {
    user.companyId = invite.companyId; user.companyRole = invite.companyRole;
    invite.usedAt = new Date(); await invite.save();
  } else if (role === 'recruiter') {
    const company = await Company.create({ name: companyName, initials: companyName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), color: 'bg-ink-500', verification: { status: 'unverified' } });
    user.companyId = company._id; user.companyRole = 'owner';
  }
  await user.save();
  if (user.role === 'student') await StudentProfile.create({ userId: user._id, skills: [], focus: [] });
  if (!user.emailVerified) await sendVerification(user);
  const s = await issueSession(user, req);
  return { user, ...s };
}

async function assertCompanyActive(user) {
  if (!user.companyId) return;
  const c = await Company.findById(user.companyId).select('status statusReason');
  if (c?.status === 'suspended') throw new AppError(403, 'COMPANY_SUSPENDED', `Your company’s account is suspended${c.statusReason ? `: ${c.statusReason}` : ''}. Contact support if you think this is a mistake.`);
}

const lockedError = (until, now) => new AppError(429, 'ACCOUNT_LOCKED', `Too many failed sign-ins. Try again in ${Math.max(1, Math.ceil((until - now) / 60_000))} minute(s), or reset your password.`);

export async function login({ email, password }, req) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const now = new Date();
  const sec = settings().security;
  if (user?.lockedUntil && user.lockedUntil > now) throw lockedError(user.lockedUntil, now);
  const ok = user && (await verifyPassword(user.passwordHash, password));
  if (!ok) {
    // Failed sign-ins on a real account feed the nightly anomaly scan, and lock the account for a while after too many
    // in a row (Security settings: attempts and minutes; 0 attempts turns locking off).
    if (user) {
      await AuditLog.create({ actorName: 'System', actorRole: 'system', action: 'auth.login_failed', targetType: 'user', targetId: String(user._id), target: user.email, ip: req?.ip, userAgent: req?.get?.('user-agent') }).catch(() => {});
      const windowStart = new Date(now - sec.lockoutMinutes * 60_000);
      const count = user.failedLogins?.since > windowStart ? (user.failedLogins.count || 0) + 1 : 1;
      user.failedLogins = { count, since: count === 1 ? now : user.failedLogins.since };
      if (sec.lockoutAttempts > 0 && count >= sec.lockoutAttempts) {
        user.lockedUntil = new Date(now.getTime() + sec.lockoutMinutes * 60_000);
        user.failedLogins = { count: 0, since: null };
        await AuditLog.create({ actorName: 'System', actorRole: 'system', action: 'auth.locked', targetType: 'user', targetId: String(user._id), target: user.email, ip: req?.ip, meta: { attempts: count, minutes: sec.lockoutMinutes } }).catch(() => {});
      }
      await user.save();
      if (user.lockedUntil > now) throw lockedError(user.lockedUntil, now);
    }
    throw unauthorized('Email or password is incorrect.');
  }
  if (user.status === 'suspended') throw new AppError(403, 'ACCOUNT_SUSPENDED', `This account is suspended${user.statusReason ? `: ${user.statusReason}` : ''}. Contact support.`);
  if (user.status === 'deleted') throw unauthorized('Email or password is incorrect.');
  await assertCompanyActive(user);
  user.lastLoginAt = new Date();
  user.failedLogins = { count: 0, since: null }; user.lockedUntil = null;
  await user.save();
  return { user, ...(await issueSession(user, req)) };
}

// Rotates the refresh token. Presenting a token that was already rotated means it leaked: revoke the whole family.
export async function refresh(token, req) {
  if (!token) throw unauthorized('No session');
  const session = await Session.findOne({ tokenHash: sha256(token) });
  if (!session) throw unauthorized('No session');
  if (session.revokedAt) {
    await Session.updateMany({ family: session.family, revokedAt: null }, { revokedAt: new Date() });
    throw new AppError(401, 'SESSION_REUSED', 'Your session was used from somewhere else and has been ended for safety. Please sign in again.');
  }
  if (session.expiresAt < new Date()) throw unauthorized('Session expired. Please sign in again.');
  const user = await User.findById(session.userId);
  if (!user || ['suspended', 'deleted'].includes(user.status)) throw unauthorized('Account is not active');
  await assertCompanyActive(user);
  const next = await issueSession(user, req, session.family);
  session.revokedAt = new Date(); session.replacedBy = sha256(next.refreshToken);
  await session.save();
  return { user, ...next };
}

export async function logout(token, all, user) {
  if (all && user) { await Session.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() }); return; }
  if (token) await Session.updateOne({ tokenHash: sha256(token), revokedAt: null }, { revokedAt: new Date() });
}

export async function verifyEmail(token) {
  const t = await consume('verify-email', token);
  const user = await User.findById(t.userId);
  user.emailVerified = true;
  await user.save();
  return user;
}

export async function forgotPassword(email) {
  const user = await User.findOne({ email: email.toLowerCase(), status: { $nin: ['deleted'] } });
  if (!user) return; // same response either way: don't reveal which emails exist
  const token = await oneTime('reset-password', { userId: user._id }, 60 * 60 * 1000);
  await emails.reset(user, token);
}

export async function resetPassword(token, password) {
  const t = await consume('reset-password', token);
  const user = await User.findById(t.userId);
  user.passwordHash = await hashPassword(password); user.passwordChangedAt = new Date(); user.emailVerified = true; user.lockedUntil = null; user.failedLogins = { count: 0, since: null };
  await user.save();
  await Session.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() });
  return user;
}

export async function changePassword(user, current, next) {
  const u = await User.findById(user._id).select('+passwordHash');
  if (!(await verifyPassword(u.passwordHash, current))) throw badRequest('Current password is incorrect.');
  u.passwordHash = await hashPassword(next); u.passwordChangedAt = new Date();
  await u.save();
}

export { oneTime };
