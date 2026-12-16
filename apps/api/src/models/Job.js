import mongoose from 'mongoose';

// Requirements are the structured output of AI job understanding (C2), confirmed by the recruiter.
const jobSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
  title: { type: String, required: true, trim: true },
  department: String,
  location: String,
  workMode: { type: String, enum: ['On-site', 'Hybrid', 'Remote'] },
  type: { type: String, enum: ['Full-time', 'Part-time', 'Internship', 'Contract'], default: 'Full-time' },
  seniority: String,
  salary: { min: Number, max: Number, currency: { type: String, default: 'PKR' }, period: { type: String, default: 'month' } },
  status: { type: String, enum: ['Draft', 'Open', 'Paused', 'Closed'], default: 'Draft' },
  postedAt: Date,
  deadline: Date,
  openings: { type: Number, default: 1 },
  views: { type: Number, default: 0 },
  hiringManager: String,
  recruiter: String,
  summary: String,
  responsibilities: [String],
  focus: [String],
  requirements: {
    mustHave: [String],
    niceToHave: [String],
    minYears: { type: Number, default: 0 },
    educationLevel: String,
    educationFields: [String],
    confirmedAt: Date,
  },
  weights: { skills: Number, semantic: Number, experience: Number, education: Number, constraints: Number },
  pipelineTemplateId: { type: String, default: null }, // null = the company's default template
  screening: [{ _id: false, q: String, type: { type: String }, knockout: Boolean }],
  // Trust & safety (Phase 9). approved: public · review: public, suggested for review · pending: held (hidden) until an
  // admin decides · hidden: an admin hid it and asked for an edit (editing re-checks it) · removed: taken down for good.
  moderation: {
    status: { type: String, enum: ['approved', 'review', 'pending', 'hidden', 'removed'], default: 'approved' },
    riskScore: Number, category: String, signals: [String], modelProbability: Number, checkedAt: Date, checkedVersion: Number, modelVersion: String,
    reports: { type: Number, default: 0 },
    decision: { type: String, enum: [null, 'approved', 'hidden', 'removed'], default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, decidedByName: String, decidedAt: Date, note: String,
    companyHold: { type: Boolean, default: false }, // the company is suspended
  },
  version: { type: Number, default: 1 },
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

jobSchema.index({ status: 1, postedAt: -1 });
jobSchema.index({ 'moderation.status': 1 });
jobSchema.index({ title: 'text', summary: 'text', 'requirements.mustHave': 'text' });
export const Job = mongoose.model('Job', jobSchema);
