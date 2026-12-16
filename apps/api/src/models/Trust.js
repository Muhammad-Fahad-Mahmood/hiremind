import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Human-readable sequential numbers (TCK-4822, CMP-312).
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
export const Counter = mongoose.model('Counter', counterSchema);
export async function nextNumber(name, start) {
  await Counter.updateOne({ _id: name }, { $setOnInsert: { seq: start } }, { upsert: true });
  const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { new: true });
  return c.seq;
}

// Something unusual that an admin should look at. Flags never change an account by themselves: "Restrict" is an admin
// decision with a reason, and it's audited.
const riskFlagSchema = new mongoose.Schema({
  kind: { type: String, enum: ['company', 'user', 'job', 'resume'], required: true },
  type: { type: String, required: true }, // "Fraud pattern", "Mass applying", "Hidden text in resume", "Unusual login"…
  subjectId: { type: ObjectId, index: true },
  subject: String, // label shown to admins
  score: { type: Number, default: 0 },
  signals: [String],
  source: { type: String, enum: ['anomaly-scan', 'job-risk', 'company-risk', 'resume-integrity', 'report'], required: true },
  status: { type: String, enum: ['Open', 'Action taken', 'Resolved'], default: 'Open', index: true },
  resolution: { type: String, enum: [null, 'restricted', 'false-positive', 'no-action'], default: null },
  note: String,
  decidedBy: { type: ObjectId, ref: 'User' },
  decidedByName: String,
  decidedAt: Date,
  detectedAt: { type: Date, default: Date.now, index: true },
  dedupeKey: { type: String, index: true }, // one open flag per subject and type
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });
riskFlagSchema.index({ status: 1, detectedAt: -1 }); // the open-flags queue, newest first
export const RiskFlag = mongoose.model('RiskFlag', riskFlagSchema);

const ticketMessageSchema = new mongoose.Schema({
  fromId: { type: ObjectId, ref: 'User' }, fromName: String, fromRole: { type: String, enum: ['user', 'agent'] }, text: String, at: { type: Date, default: Date.now },
}, { _id: false });

const ticketSchema = new mongoose.Schema({
  number: { type: Number, unique: true },
  userId: { type: ObjectId, ref: 'User', index: true },
  fromName: String,
  fromRole: String, // Student | Recruiter
  email: String,
  subject: { type: String, required: true },
  body: { type: String, required: true },
  context: String, // page or job the user was on
  ai: { category: String, priority: String, confidence: Number, sentiment: String, similar: [String], method: String, reply: String, at: Date },
  category: String, // what agents work with; starts as the AI's category and can be corrected
  priority: { type: String, enum: ['Urgent', 'High', 'Medium', 'Low'], default: 'Medium' },
  correction: { from: String, to: String, byName: String, at: Date }, // feedback for the triage model
  status: { type: String, enum: ['Open', 'In progress', 'Resolved'], default: 'Open', index: true },
  assigneeId: { type: ObjectId, ref: 'User', default: null },
  assigneeName: String,
  messages: [ticketMessageSchema],
  resolvedAt: Date,
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });
export const Ticket = mongoose.model('Ticket', ticketSchema);

const complaintSchema = new mongoose.Schema({
  number: { type: Number, unique: true },
  byId: { type: ObjectId, ref: 'User', default: null },
  byName: String,
  targetType: { type: String, enum: ['job', 'company', 'user'], required: true },
  targetId: { type: ObjectId, index: true },
  against: String,
  reason: { type: String, required: true }, // "Asks for money", "Fake or misleading", "Discriminatory", "Abusive messages", "No response after interview", "Other"
  detail: String,
  status: { type: String, enum: ['Open', 'Investigating', 'Action taken', 'Resolved', 'Dismissed'], default: 'Open', index: true },
  note: String,
  decidedBy: { type: ObjectId, ref: 'User' },
  decidedByName: String,
  decidedAt: Date,
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });
export const Complaint = mongoose.model('Complaint', complaintSchema);
