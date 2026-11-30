import mongoose from 'mongoose';

// Cached match score (C4) for one profile version × one job version. Any edit to the profile or the job bumps its
// version, so stale scores are never served; the re-score queue recomputes them in the background.
const matchResultSchema = new mongoose.Schema({
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
  profileVersion: { type: Number, required: true },
  jobVersion: { type: Number, required: true },
  engineVersion: String,
  total: Number,
  tier: String,
  result: { type: mongoose.Schema.Types.Mixed, required: true }, // full explainable result (components, skills, evidence)
}, { timestamps: true });

matchResultSchema.index({ profileId: 1, jobId: 1 }, { unique: true });
matchResultSchema.index({ jobId: 1, total: -1 });
export const MatchResult = mongoose.model('MatchResult', matchResultSchema);
