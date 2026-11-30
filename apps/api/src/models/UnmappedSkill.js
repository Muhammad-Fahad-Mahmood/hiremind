import mongoose from 'mongoose';

// Skills the taxonomy couldn't map; reviewed by admins in AI operations (Phase 10).
const schema = new mongoose.Schema({
  raw: { type: String, required: true, unique: true },
  count: { type: Number, default: 1 },
  lastSeenAt: { type: Date, default: Date.now },
});
export const UnmappedSkill = mongoose.model('UnmappedSkill', schema);
