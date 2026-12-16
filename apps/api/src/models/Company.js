import mongoose from 'mongoose';

const companySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  initials: String,
  color: String,
  industry: String,
  size: String,
  founded: Number,
  location: String,
  website: String,
  about: String,
  benefits: [String],
  techStack: [String],
  rating: Number,
  plan: { type: String, enum: ['Free', 'Starter', 'Growth', 'Enterprise'], default: 'Free' },
  // Recruiter workspace settings: pipeline templates (custom stages) and the blind-review default.
  settings: {
    blindByDefault: { type: Boolean, default: false },
    defaultTemplateId: { type: String, default: 'standard' },
    pipelineTemplates: [{ _id: false, id: String, name: String, stages: [{ _id: false, key: String, label: String, base: String }] }],
  },
  verification: {
    status: { type: String, enum: ['unverified', 'pending', 'verified', 'rejected'], default: 'unverified' },
    riskScore: Number,
    riskReasons: [String],
    riskPositives: [String],
    riskAt: Date,
    documents: [String],
    requestedAt: Date,
    decidedAt: Date,
    decidedByName: String,
    note: String, // reason for a rejection / what's missing
  },
  // Only an admin suspends a company (with a reason). Its jobs are hidden and its team can't sign in until reactivated.
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  statusReason: String,
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

companySchema.index({ 'verification.status': 1 });
export const Company = mongoose.model('Company', companySchema);
