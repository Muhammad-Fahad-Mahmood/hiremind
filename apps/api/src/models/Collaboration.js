import mongoose from 'mongoose';

const id = mongoose.Schema.Types.ObjectId;

// A recruiter's note on an application. Visible to the company's reviewers only (never to the candidate).
const noteSchema = new mongoose.Schema({
  applicationId: { type: id, ref: 'Application', required: true },
  companyId: { type: id, ref: 'Company', required: true },
  authorId: { type: id, ref: 'User', required: true },
  authorName: String,
  text: { type: String, required: true, maxlength: 2000 },
  mentions: [{ type: id, ref: 'User' }],
}, { timestamps: true });
noteSchema.index({ applicationId: 1, createdAt: 1 });
export const Note = mongoose.model('Note', noteSchema);

// Every human decision on an application, with the AI score shown at that moment. This is the training and
// evaluation signal for the ranking (Phase 11): did recruiters agree with the AI?
const feedbackSchema = new mongoose.Schema({
  applicationId: { type: id, ref: 'Application', required: true },
  jobId: { type: id, ref: 'Job', required: true },
  companyId: { type: id, ref: 'Company', required: true },
  actorId: { type: id, ref: 'User', required: true },
  from: String,
  to: String,
  subStage: String,
  reason: String,
  matchTotal: Number,
  tier: String,
  engineVersion: String,
}, { timestamps: { createdAt: true, updatedAt: false } });
feedbackSchema.index({ jobId: 1, createdAt: -1 });
export const FeedbackEvent = mongoose.model('FeedbackEvent', feedbackSchema);

// Cached cited evaluation (C5) per profile version × job version × evaluator version.
const evaluationSchema = new mongoose.Schema({
  profileId: { type: id, ref: 'StudentProfile', required: true },
  jobId: { type: id, ref: 'Job', required: true },
  profileVersion: Number,
  jobVersion: Number,
  version: String,
  result: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true });
evaluationSchema.index({ profileId: 1, jobId: 1 }, { unique: true });
export const Evaluation = mongoose.model('Evaluation', evaluationSchema);
