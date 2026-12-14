import mongoose from 'mongoose';

// In-app notifications. Pushed live over Socket.IO; also emailed when the user's preferences allow.
const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['status', 'application', 'interview', 'ai', 'system', 'deadline', 'risk', 'verify', 'ticket', 'message', 'invitation', 'announcement'], default: 'system' },
  title: { type: String, required: true },
  body: String,
  to: String, // in-app path to open, e.g. /student/applications
  read: { type: Boolean, default: false },
}, { timestamps: true });

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, read: 1 });
export const Notification = mongoose.model('Notification', notificationSchema);
