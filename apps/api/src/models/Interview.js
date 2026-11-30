import mongoose from 'mongoose';

const interviewSchema = new mongoose.Schema({
  applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
  startsAt: Date,
  durationMin: { type: Number, default: 60 },
  type: String,
  mode: String,
  link: String,
  interviewers: [String],
  status: { type: String, enum: ['Scheduled', 'Completed', 'Cancelled'], default: 'Scheduled' },
  scorecards: [{ _id: false, by: String, recommendation: String, ratings: [{ _id: false, criterion: String, score: { type: Number, min: 1, max: 5 } }], notes: String, submittedAt: Date }],
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

export const Interview = mongoose.model('Interview', interviewSchema);
