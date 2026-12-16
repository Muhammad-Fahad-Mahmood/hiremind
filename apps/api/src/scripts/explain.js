// Checks that the API's frequent queries use an index (Phase 11). Needs a real MongoDB: FerretDB doesn't return
// MongoDB query plans. CI runs it against its MongoDB service:
//   MONGODB_URI=mongodb://localhost:27017/hiremind_explain node src/scripts/explain.js --check
// Seeds the database it is given (reset), so never point it at real data.
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../db.js';
import { seed } from './seed.js';
import { Application } from '../models/Application.js';
import { AuditLog } from '../models/AuditLog.js';
import { Interview, Message, Thread } from '../models/Hiring.js';
import { Job } from '../models/Job.js';
import { MatchResult } from '../models/MatchResult.js';
import { Notification } from '../models/Notification.js';
import { Resume } from '../models/Resume.js';
import { RiskFlag } from '../models/Trust.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';

const stages = (plan, out = []) => {
  if (!plan) return out;
  out.push(plan.stage);
  for (const k of ['inputStage', 'outerStage', 'innerStage']) stages(plan[k], out);
  for (const p of plan.inputStages || []) stages(p, out);
  return out;
};

async function main() {
  if (process.env.MONGODB_URI?.match(/prod|atlas|mongodb\+srv/i)) throw new Error('Refusing to seed what looks like a real database.');
  await connectDb(process.env.MONGODB_URI);
  await seed({ reset: true });
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()));

  const app = await Application.findOne({}); // a job that has applicants, and one of them
  const job = await Job.findById(app.jobId);
  const student = await User.findById(app.candidateId);
  const thread = await Thread.findOne();
  const session = await Session.findOne();
  const cases = [
    ['Job search: open jobs, newest first', () => Job.find({ status: 'Open' }).sort({ postedAt: -1 }).limit(20)],
    ['Applicants of a job by stage', () => Application.find({ jobId: job._id, stage: { $in: ['Applied', 'Screening'] } })],
    ['A student’s applications', () => Application.find({ candidateId: student._id }).sort({ updatedAt: -1 })],
    ['Duplicate-application check', () => Application.findOne({ jobId: job._id, candidateId: app.candidateId })],
    ['Ranked candidates for a job', () => MatchResult.find({ jobId: job._id }).sort({ total: -1 }).limit(50)],
    ['Notifications, newest first', () => Notification.find({ userId: student._id }).sort({ createdAt: -1 }).limit(30)],
    ['Unread notification count', () => Notification.find({ userId: student._id, read: false })],
    ['Upcoming interviews of a company', () => Interview.find({ companyId: job.companyId, startsAt: { $gte: new Date() } }).sort({ startsAt: 1 })],
    ['Messages in a thread', () => Message.find({ threadId: thread._id }).sort({ createdAt: 1 })],
    ['A student’s resume versions', () => Resume.find({ userId: student._id }).sort({ version: -1 })],
    ['Sign-in: user by email', () => User.findOne({ email: student.email })],
    ['Refresh: session by token hash', () => Session.findOne({ tokenHash: session?.tokenHash || 'x' })],
    ['Admin audit log, newest first', () => AuditLog.find({}).sort({ at: -1 }).limit(50)],
    ['Company audit log', () => AuditLog.find({ companyId: job.companyId }).sort({ at: -1 }).limit(50)],
    ['Open risk flags, newest first', () => RiskFlag.find({ status: 'Open' }).sort({ detectedAt: -1 })],
    ['Moderation queue', () => Job.find({ 'moderation.status': { $in: ['pending', 'review'] } })],
  ];

  const rows = [];
  for (const [name, q] of cases) {
    const e = await q().explain('executionStats');
    const plan = e.queryPlanner?.winningPlan;
    const s = stages(plan?.queryPlan || plan);
    const st = e.executionStats || {};
    rows.push({ name, plan: s.join(' ← '), index: !s.includes('COLLSCAN'), memorySort: s.includes('SORT'),
      returned: st.nReturned, keys: st.totalKeysExamined, docs: st.totalDocsExamined, ms: st.executionTimeMillis });
  }
  console.log('| Query | Plan | Uses index | In-memory sort | Returned | Keys examined | Docs examined | ms |\n|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.name} | ${r.plan} | ${r.index ? 'yes' : '**no**'} | ${r.memorySort ? 'yes' : 'no'} | ${r.returned} | ${r.keys} | ${r.docs} | ${r.ms} |`);
  await disconnectDb();
  const bad = rows.filter((r) => !r.index || r.memorySort);
  if (process.argv.includes('--check') && bad.length) {
    console.error(`\n${bad.length} queries scan a collection or sort in memory:\n${bad.map((r) => `- ${r.name}: ${r.plan}`).join('\n')}`);
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
