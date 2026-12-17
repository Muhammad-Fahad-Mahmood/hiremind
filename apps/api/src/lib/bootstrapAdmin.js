// First super admin on hosts without a shell (Render's free plan): when BOOTSTRAP_ADMIN_EMAIL is set and no admin
// exists yet, the API creates one with that email and an unusable random password, then emails a password-reset
// link. No password is ever stored in the host's settings. Once any admin exists this does nothing.
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { User, AuditLog } from '../models/index.js';
import { hashPassword } from './password.js';
import { logger } from './logger.js';
import { forgotPassword } from '../modules/auth/auth.service.js';

export async function ensureBootstrapAdmin(raw = config.BOOTSTRAP_ADMIN_EMAIL) {
  const email = raw?.trim().toLowerCase();
  if (!email) return null;
  if (await User.exists({ role: 'admin' })) return null;
  if (await User.exists({ email })) {
    logger.warn({ email }, 'BOOTSTRAP_ADMIN_EMAIL already belongs to another account, so no admin was created. Use an email nobody has registered with.');
    return null;
  }
  const user = await User.create({ email, name: 'Super Admin', passwordHash: await hashPassword(randomBytes(32).toString('base64url')), passwordChangedAt: new Date(),
    role: 'admin', companyId: null, companyRole: null, emailVerified: true, status: 'active' });
  await AuditLog.create({ actorId: null, actorName: 'System (first start)', actorRole: 'system', action: 'admin.create', targetType: 'user', targetId: String(user._id), target: email });
  await forgotPassword(email);
  logger.info({ email }, 'Created the super admin and emailed a link to set its password (or use "Forgot password" on the sign-in page)');
  return user;
}
