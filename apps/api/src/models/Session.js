import mongoose from 'mongoose';

// One row per refresh token. Tokens rotate on every refresh; a reused (already rotated) token revokes its whole family.
const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  family: { type: String, required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  replacedBy: { type: String, default: null },
  userAgent: String,
  ip: String,
}, { timestamps: true });

export const Session = mongoose.model('Session', sessionSchema);
