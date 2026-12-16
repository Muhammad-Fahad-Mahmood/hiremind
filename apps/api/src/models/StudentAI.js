import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;

// Resume analysis (C6): one report per resume version × profile version × rubric version. The rubric is
// deterministic, so a cached report is exactly what re-running would give.
const reportSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
  resumeId: { type: ObjectId, ref: 'Resume', default: null }, // null = profile only (no uploaded file)
  resumeVersion: Number,
  parsedAt: { type: Date, default: null }, // a re-parse of the file (new layout facts) gives a new report
  profileVersion: { type: Number, required: true },
  rubricVersion: { type: String, required: true },
  overall: Number,
  ats: Number,
  result: { type: Mixed, required: true },
}, { timestamps: true });
reportSchema.index({ userId: 1, resumeId: 1, parsedAt: 1, profileVersion: 1, rubricVersion: 1 }, { unique: true });
export const ResumeReport = mongoose.model('ResumeReport', reportSchema);

// Thumbs up / down on a recommended job (C7). Down hides it and lowers similar jobs; up raises similar jobs.
const recoSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  jobId: { type: ObjectId, ref: 'Job', required: true },
  value: { type: String, enum: ['up', 'down'], required: true },
}, { timestamps: true });
recoSchema.index({ userId: 1, jobId: 1 }, { unique: true });
export const RecoFeedback = mongoose.model('RecoFeedback', recoSchema);

// What students do with AI rewrites (A4): accepted (with the text they kept) or dismissed. Measures usefulness.
const decisionSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
  kind: { type: String, enum: ['summary', 'bullet'], required: true },
  decision: { type: String, enum: ['accepted', 'dismissed'], required: true },
  before: String,
  suggested: String,
  applied: String,
  edited: Boolean, // the student changed the suggestion before applying it (e.g. filled placeholders)
  method: String,
}, { timestamps: true });
export const RewriteDecision = mongoose.model('RewriteDecision', decisionSchema);
