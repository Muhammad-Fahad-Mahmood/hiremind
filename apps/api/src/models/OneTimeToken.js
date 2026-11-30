import mongoose from 'mongoose';

// Single-use tokens for email verification, password reset and team invitations. Only the hash is stored.
const tokenSchema = new mongoose.Schema({
  type: { type: String, enum: ['verify-email', 'reset-password', 'invite'], required: true },
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  email: String,
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company' },
  companyRole: String,
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true });

tokenSchema.index({ type: 1, companyId: 1, usedAt: 1 });
export const OneTimeToken = mongoose.model('OneTimeToken', tokenSchema);
