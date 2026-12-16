import mongoose from 'mongoose';

// One account per person. Role decides the panel; permissions are resolved from the role (Phase 2).
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, default: null, select: false },
  name: { type: String, required: true, trim: true },
  role: { type: String, enum: ['student', 'recruiter', 'admin'], required: true },
  status: { type: String, enum: ['active', 'pending', 'flagged', 'suspended', 'deleted'], default: 'active' },
  emailVerified: { type: Boolean, default: false },
  // Recruiters only
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
  companyRole: { type: String, enum: ['owner', 'recruiter', 'hiringManager', 'interviewer', null], default: null },
  title: String,
  consent: {
    talentPool: { type: Boolean, default: false },
    aiProcessing: { type: Boolean, default: true },
    demographics: { type: Boolean, default: false },
  },
  twoFactorEnabled: { type: Boolean, default: false },
  failedLogins: { count: { type: Number, default: 0 }, since: Date },
  lockedUntil: { type: Date, default: null },
  phone: String,
  notificationPrefs: {
    status: { type: Boolean, default: true },
    interviews: { type: Boolean, default: true },
    recommendations: { type: Boolean, default: true },
    digest: { type: Boolean, default: true },
    marketing: { type: Boolean, default: false },
  },
  savedJobs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Job' }], // students
  lastDigestAt: { type: Date, default: null }, // weekly recommendations digest (Phase 7)
  recruiterPrefs: { blind: { type: Boolean, default: null } }, // null = follow the company default
  statusReason: String,
  deletionRequestedAt: Date,
  passwordChangedAt: Date,
  lastLoginAt: Date,
  seedKey: { type: String, index: true, sparse: true }, // prototype id, used only by the seed script
}, { timestamps: true });

userSchema.index({ role: 1, status: 1 });
export const User = mongoose.model('User', userSchema);
