import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import { Notification } from '../../models/index.js';
import { toNotificationDto } from '../../lib/notify.js';
import { notFound } from '../../lib/errors.js';
import { isObjectId } from '../../lib/ids.js';

const router = Router();
router.use(authenticate);

router.get('/', validate({ query: z.object({ unread: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }) }), asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id, ...(req.query.unread === 'true' ? { read: false } : {}) };
  const [rows, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(req.query.limit),
    Notification.countDocuments({ userId: req.user._id, read: false }),
  ]);
  res.json({ notifications: rows.map(toNotificationDto), unread });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, read: false }, { $set: { read: true } });
  res.json({ unread: 0 });
}));

router.post('/:id/read', asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound('Notification not found');
  const n = await Notification.findOne({ _id: req.params.id, userId: req.user._id });
  if (!n) throw notFound('Notification not found');
  if (!n.read) { n.read = true; await n.save(); }
  res.json({ notification: toNotificationDto(n) });
}));

export default router;
