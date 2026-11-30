import { AuditLog } from '../models/AuditLog.js';
import { roleKey } from './permissions.js';
import { logger } from './logger.js';

// Records a sensitive action. Failures are logged but never block the user's request.
export async function audit(req, action, { targetType, targetId, target, companyId, meta } = {}) {
  try {
    await AuditLog.create({
      actorId: req.user?._id || null, actorName: req.user?.name || 'System', actorRole: req.user ? roleKey(req.user) : 'system',
      action, targetType, targetId: targetId ? String(targetId) : undefined, target, companyId: companyId || req.user?.companyId || null,
      meta, ip: req.ip, userAgent: req.get?.('user-agent'), requestId: req.id,
    });
  } catch (err) { logger.error({ err: err.message, action }, 'Audit write failed'); }
}
