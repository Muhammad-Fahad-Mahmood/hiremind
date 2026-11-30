import { User } from '../models/User.js';
import { verifyAccessToken } from '../lib/tokens.js';
import { unauthorized, forbidden } from '../lib/errors.js';
import { can } from '../lib/permissions.js';

const BLOCKED = ['suspended', 'deleted'];

// Requires a valid access token. Loads the user fresh from the database so suspensions take effect immediately.
export async function authenticate(req, _res, next) {
  try {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();
    let claims;
    try { claims = verifyAccessToken(token); } catch { throw unauthorized('Session expired. Please sign in again.'); }
    const user = await User.findById(claims.sub);
    if (!user || BLOCKED.includes(user.status)) throw unauthorized('Account is not active');
    req.user = user;
    req.impersonatedBy = claims.imp || null;
    // Impersonation is read-only: an admin viewing as someone else can look but never change anything.
    if (req.impersonatedBy && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) throw forbidden('Impersonation is read-only. Stop viewing as this user to make changes.');
    next();
  } catch (e) { next(e); }
}

// authorize('perm.a', 'perm.b') — user needs ALL listed permissions.
export const authorize = (...perms) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  const missing = perms.filter((p) => !can(req.user, p));
  return missing.length ? next(forbidden()) : next();
};
