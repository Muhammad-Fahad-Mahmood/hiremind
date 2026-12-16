import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Invite to apply (A9): from talent search or rediscovery, only for students who opted into the talent pool.
const invitationSchema = new mongoose.Schema({
  companyId: { type: ObjectId, ref: 'Company', required: true, index: true },
  jobId: { type: ObjectId, ref: 'Job', required: true },
  candidateId: { type: ObjectId, ref: 'User', required: true, index: true },
  invitedBy: { type: ObjectId, ref: 'User' },
  invitedByName: String,
  message: { type: String, maxlength: 2000 },
  source: { type: String, enum: ['search', 'rediscovery'], default: 'search' },
  status: { type: String, enum: ['sent', 'applied', 'declined'], default: 'sent' },
}, { timestamps: true });
invitationSchema.index({ jobId: 1, candidateId: 1 }, { unique: true });
export const Invitation = mongoose.model('Invitation', invitationSchema);

// Interviews (A1). startsAt is stored in UTC; date/time are shown in APP_TIMEZONE.
const scorecardSchema = new mongoose.Schema({
  byId: { type: ObjectId, ref: 'User', required: true },
  by: String,
  // Stored as a list: criterion names often contain dots ("Node.js depth"), which map keys can't.
  ratings: [{ _id: false, criterion: { type: String, maxlength: 60 }, score: { type: Number, min: 1, max: 5 } }],
  recommendation: { type: String, enum: ['Strong yes', 'Yes', 'No', 'Strong no'], required: true },
  notes: { type: String, maxlength: 4000 },
  at: { type: Date, default: Date.now },
}, { _id: false });
const interviewSchema = new mongoose.Schema({
  applicationId: { type: ObjectId, ref: 'Application', required: true, index: true },
  jobId: { type: ObjectId, ref: 'Job', required: true },
  companyId: { type: ObjectId, ref: 'Company', required: true, index: true },
  candidateId: { type: ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, default: 'Technical' },
  startsAt: { type: Date, required: true, index: true },
  duration: { type: Number, default: 60 },
  mode: { type: String, default: 'Google Meet' },
  link: String,
  location: String,
  interviewerIds: [{ type: ObjectId, ref: 'User' }],
  status: { type: String, enum: ['Scheduled', 'Confirmed', 'Reschedule requested', 'Completed', 'Cancelled'], default: 'Scheduled' },
  rescheduleRequest: { date: String, time: String, reason: String, at: Date },
  scorecards: [scorecardSchema],
  reminderSentAt: { type: Date, default: null },
  createdBy: { type: ObjectId, ref: 'User' },
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });
interviewSchema.index({ companyId: 1, startsAt: 1 }); // a company's calendar (Phase 11: explain)
export const Interview = mongoose.model('Interview', interviewSchema);

// Messages: one thread per company × candidate. Recruiters start threads; students reply.
const threadSchema = new mongoose.Schema({
  companyId: { type: ObjectId, ref: 'Company', required: true, index: true },
  candidateId: { type: ObjectId, ref: 'User', required: true, index: true },
  applicationId: { type: ObjectId, ref: 'Application', default: null },
  subject: { type: String, maxlength: 160 },
  lastMessageAt: { type: Date, default: Date.now },
  lastText: String,
  unreadFor: [{ type: ObjectId, ref: 'User' }], // users who haven't read the last message (the candidate, or the company's team)
  unreadByCompany: { type: Boolean, default: false },
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });
threadSchema.index({ companyId: 1, candidateId: 1 }, { unique: true });

export const Thread = mongoose.model('Thread', threadSchema);

const messageSchema = new mongoose.Schema({
  threadId: { type: ObjectId, ref: 'Thread', required: true, index: true },
  fromId: { type: ObjectId, ref: 'User', required: true },
  fromName: String,
  fromRole: { type: String, enum: ['student', 'recruiter'] },
  text: { type: String, required: true, maxlength: 5000 },
  aiDrafted: { type: Boolean, default: false },
}, { timestamps: true });
messageSchema.index({ threadId: 1, createdAt: 1 }); // a conversation in order, no in-memory sort
export const Message = mongoose.model('Message', messageSchema);

// Company email templates with {{first_name}}-style placeholders.
const templateSchema = new mongoose.Schema({
  companyId: { type: ObjectId, ref: 'Company', required: true, index: true },
  name: { type: String, required: true, maxlength: 80 },
  subject: { type: String, maxlength: 160 },
  body: { type: String, required: true, maxlength: 5000 },
}, { timestamps: true });
export const EmailTemplate = mongoose.model('EmailTemplate', templateSchema);

export const DEFAULT_TEMPLATES = [
  { name: 'Interview invitation', subject: 'Interview for {{job_title}} at {{company}}', body: 'Hi {{first_name}},\n\nThank you for applying for {{job_title}}. We would like to invite you to a {{interview_type}} interview on {{date}} at {{time}}.\n\nBest regards,\n{{recruiter_name}}' },
  { name: 'Application received', subject: 'We received your application', body: 'Hi {{first_name}},\n\nThanks for applying for {{job_title}}. Our team will review your profile within 5 working days.\n\n{{company}} Talent Team' },
  { name: 'Not selected', subject: 'Update on your application for {{job_title}}', body: 'Hi {{first_name}},\n\nThank you for your interest in {{company}}. After careful review we will not be moving forward with your application for {{job_title}} at this time.\n\nWe will keep your profile in our talent pool if you opted in.\n\nBest wishes,\n{{recruiter_name}}' },
];
