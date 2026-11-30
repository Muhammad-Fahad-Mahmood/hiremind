import mongoose from 'mongoose';

export const STAGES = ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected', 'Withdrawn'];
export const REJECTION_REASONS = ['Skills mismatch', 'Insufficient experience', 'Location / work mode', 'Salary expectations', 'Position filled', 'Candidate withdrew', 'Other'];

const applicationSchema = new mongoose.Schema({
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
  candidateId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
  stage: { type: String, enum: STAGES, default: 'Applied' },
  rejectionReason: { type: String, enum: [...REJECTION_REASONS, null], default: null },
  source: { type: String, default: 'Platform' },
  resumeName: String,
  answers: [{ _id: false, q: String, a: String }],
  appliedAt: { type: Date, default: Date.now },
  history: [{ _id: false, stage: String, at: Date, by: String }],
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

applicationSchema.index({ jobId: 1, candidateId: 1 }, { unique: true });
applicationSchema.index({ jobId: 1, stage: 1 });
applicationSchema.index({ candidateId: 1, updatedAt: -1 });
export const Application = mongoose.model('Application', applicationSchema);
