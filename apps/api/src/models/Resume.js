import mongoose from 'mongoose';

// A resume version. The original file lives in File/storage; `parsed` is the AI service's output (C1) and
// `corrections` records what the student changed when confirming it (training signal for the parser).
const resumeSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', default: null },
  name: { type: String, required: true },
  version: { type: Number, required: true },
  isDefault: { type: Boolean, default: false },
  size: Number,
  pages: Number,
  status: { type: String, enum: ['queued', 'parsing', 'parsed', 'failed'], default: 'queued' },
  progress: { step: String, at: Date },
  error: String,
  attempts: { type: Number, default: 0 },
  parsed: { type: mongoose.Schema.Types.Mixed, default: null },
  parsedAt: Date,
  corrections: { type: mongoose.Schema.Types.Mixed, default: null },
  confirmedAt: Date,
  scores: { overall: Number, ats: Number }, // resume quality scores arrive with resume analysis (Phase 7)
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

resumeSchema.index({ userId: 1, version: -1 });
export const Resume = mongoose.model('Resume', resumeSchema);
