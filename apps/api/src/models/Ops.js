import mongoose from 'mongoose';

const id = mongoose.Schema.Types.ObjectId;
const DAY = 864e5;

// One row per call to the AI service: which feature, how long, whether it worked, and LLM tokens/cost when an LLM was
// used (reported by the AI service in X-LLM-* headers). Feeds AI operations and the monthly LLM spend. Kept 120 days.
const aiCallSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  service: { type: String, required: true }, // e.g. "Matching", from the path
  path: String,
  ms: Number,
  ok: Boolean,
  status: Number,
  code: String,
  llmCalls: { type: Number, default: 0 },
  tokensIn: { type: Number, default: 0 },
  tokensOut: { type: Number, default: 0 },
  costUsd: { type: Number, default: 0 },
});
aiCallSchema.index({ at: -1 });
aiCallSchema.index({ at: 1 }, { expireAfterSeconds: (120 * DAY) / 1000 });
export const AiCall = mongoose.model('AiCall', aiCallSchema);

// Every email the platform sends (not its content): kind, recipient, whether it went out. Powers "Sent (30 days)".
const emailLogSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  kind: { type: String, default: 'other' },
  to: String,
  ok: { type: Boolean, default: true },
  driver: String,
});
emailLogSchema.index({ kind: 1, at: -1 });
emailLogSchema.index({ at: 1 }, { expireAfterSeconds: (365 * DAY) / 1000 });
export const EmailLog = mongoose.model('EmailLog', emailLogSchema);

// Admin announcements (Notifications & email → Announcements).
const broadcastSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 120 },
  message: { type: String, required: true, maxlength: 2000 },
  audience: { type: String, enum: ['all', 'students', 'recruiters', 'owners', 'free'], required: true },
  channel: { type: String, enum: ['inapp', 'email', 'both'], required: true },
  recipients: { type: Number, default: 0 },
  emailed: { type: Number, default: 0 },
  sentBy: { type: id, ref: 'User' },
  sentByName: String,
}, { timestamps: true });
export const Broadcast = mongoose.model('Broadcast', broadcastSchema);

// Optional, consented diversity data (A5). Stored apart from profiles, never returned by profile, matching or search
// endpoints, and only ever read in aggregate by the fairness report. Withdrawing consent deletes the row.
const demographicSchema = new mongoose.Schema({
  userId: { type: id, ref: 'User', required: true, unique: true },
  gender: { type: String, enum: ['Woman', 'Man', 'Non-binary', 'Prefer not to say'], default: 'Prefer not to say' },
  disability: { type: String, enum: ['Yes', 'No', 'Prefer not to say'], default: 'Prefer not to say' },
  firstGeneration: { type: String, enum: ['Yes', 'No', 'Prefer not to say'], default: 'Prefer not to say' },
}, { timestamps: true, collection: 'demographics' });
export const Demographic = mongoose.model('Demographic', demographicSchema);
export const DEMOGRAPHIC_DIMENSIONS = { gender: 'Gender', disability: 'Disability', firstGeneration: 'First-generation graduate' };

// Admin decisions from the skill taxonomy review queue: map a raw skill to a canonical one, or accept it as new.
const skillAliasSchema = new mongoose.Schema({
  raw: { type: String, required: true, unique: true }, // lower-cased
  canonical: { type: String, required: true },
  kind: { type: String, enum: ['alias', 'new'], default: 'alias' },
  by: String,
}, { timestamps: true });
export const SkillAlias = mongoose.model('SkillAlias', skillAliasSchema);
