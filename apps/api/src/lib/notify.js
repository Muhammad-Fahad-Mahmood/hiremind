// Creates in-app notifications, pushes them live, and emails them when the recipient's preferences allow.
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { emitToUser } from './realtime.js';
import { sendMail } from './mailer.js';
import { config } from '../config.js';
import { logger } from './logger.js';

export const toNotificationDto = (n) => ({ id: String(n._id), type: n.type, title: n.title, body: n.body || '', to: n.to || null, read: n.read, at: n.createdAt });

// pref: which notificationPrefs flag allows the email copy ("status", "interviews", ...); null = in-app only.
export async function notify(userIds, { type = 'system', title, body, to, pref = null, emailSubject, attachments }) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean).map(String))];
  if (!ids.length) return [];
  try {
    const docs = await Notification.insertMany(ids.map((userId) => ({ userId, type, title, body, to })));
    for (const d of docs) emitToUser(d.userId, 'notification', toNotificationDto(d));
    if (pref) {
      const users = await User.find({ _id: { $in: ids }, status: 'active', [`notificationPrefs.${pref}`]: { $ne: false } }).select('email name');
      await Promise.all(users.map((u) => sendMail({
        kind: `notify.${type}`, to: u.email, subject: emailSubject || title, title, body: body || '',
        cta: to ? { label: 'Open HireMind', url: `${config.APP_URL}/#${to}` } : undefined, attachments,
      })));
    }
    return docs;
  } catch (err) {
    logger.error({ err: err.message, title }, 'Notification failed');
    return [];
  }
}
