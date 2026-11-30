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
  verification: {
    status: { type: String, enum: ['unverified', 'pending', 'verified', 'rejected'], default: 'unverified' },
    riskScore: Number,
    riskReasons: [String],
    documents: [String],
    decidedAt: Date,
  },
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

companySchema.index({ 'verification.status': 1 });
export const Company = mongoose.model('Company', companySchema);
