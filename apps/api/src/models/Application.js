import mongoose from 'mongoose';

export const STAGES = ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected', 'Withdrawn'];
// Allowed stage moves for recruiters. Withdrawn is set only by the student; Hired and Withdrawn are final.
export const TRANSITIONS = {
  Applied: ['Screening', 'Shortlisted', 'Interview', 'Rejected'],
  Screening: ['Shortlisted', 'Interview', 'Rejected'],
  Shortlisted: ['Screening', 'Interview', 'Offer', 'Rejected'],
  Interview: ['Shortlisted', 'Offer', 'Rejected'],
  Offer: ['Interview', 'Hired', 'Rejected'],
  Rejected: ['Screening', 'Shortlisted'],
  Hired: [],
  Withdrawn: [],
};
export const REJECTION_REASONS = ['Skills mismatch', 'Insufficient experience', 'Location / work mode', 'Salary expectations', 'Position filled', 'Candidate withdrew', 'Other'];

const applicationSchema = new mongoose.Schema({
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
  candidateId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
  stage: { type: String, enum: STAGES, default: 'Applied' },
  rejectionReason: { type: String, enum: [...REJECTION_REASONS, null], default: null },
  source: { type: String, default: 'Platform' },
  resumeName: String,
  resumeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resume', default: null },
  answers: [{ _id: false, q: String, a: String }],
  appliedAt: { type: Date, default: Date.now },
  // Custom pipeline stage (from the job's pipeline template); always maps onto `stage`, which drives the rules.
  subStage: { type: String, default: null },
  history: [{ _id: false, stage: String, subStage: String, at: Date, by: String, reason: String }],
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

applicationSchema.index({ jobId: 1, candidateId: 1 }, { unique: true });
applicationSchema.index({ jobId: 1, stage: 1 });
applicationSchema.index({ candidateId: 1, updatedAt: -1 });
export const Application = mongoose.model('Application', applicationSchema);
