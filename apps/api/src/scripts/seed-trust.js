// Trust & safety demo data (Phase 9): held scam posts, risk flags, support tickets and complaints from the prototype.
import { Company, Job, User, RiskFlag, Ticket, Complaint, Counter } from '../models/index.js';
import { riskFlags, tickets, complaints } from '../../../web/src/data/admin.js';

const at = (s) => new Date(`${s.length === 10 ? `${s}T09:00` : s.replace(' ', 'T')}:00+05:00`);

// Brightpath passed document verification, then started posting fee-for-visa jobs: the case the job-risk model exists
// for. Its owner (flagged, but still able to sign in: placements@brightpath-jobs.example.biz) posts another one in the demo.
const BRIGHTPATH_JOBS = [
  {
    key: 'job-901', title: 'Overseas Data Entry Operator – Earn $3,000/month from home', risk: 94, category: 'Likely scam', posted: '2026-11-29',
    summary: 'Work from home typing jobs for our overseas clients. No experience needed, earn $3,000 per month. Selected candidates must deposit a refundable registration fee of PKR 15,000 to confirm their visa slot. Contact on WhatsApp 0300-5551234 for details. Limited seats!',
    signals: ['Asks candidates for money: “deposit a refundable registration fee of PKR 15,000”', 'Moves contact off the platform: “WhatsApp 0300-5551234”', 'Unrealistic pay for little or no experience: “No experience needed, earn $3,000”', 'Salary 6.2× the typical pay for similar roles'],
    salary: { min: 800000, max: 840000 },
  },
  {
    key: 'job-902', title: 'Dubai Hotel Staff – Free Visa & Ticket', risk: 89, category: 'Likely scam', posted: '2026-11-29',
    summary: 'Hotel staff needed for 5-star hotels in Dubai. Free visa and air ticket. Processing charges apply after shortlisting, to be paid by candidate before interview. Limited seats, apply within 24 hours. Send CV on WhatsApp.',
    signals: ['Asks candidates for money: “Processing charges apply after shortlisting, to be paid by candidate”', 'Pressure to act fast: “apply within 24 hours”', 'Moves contact off the platform: “Send CV on WhatsApp”'],
    salary: { min: 0, max: 0 },
  },
];

export async function seedTrust({ passwordHash } = {}) {
  await Promise.all([RiskFlag, Ticket, Complaint, Counter].map((M) => M.deleteMany({})));
  const byName = async (name) => (name ? User.findOne({ name }).select('_id role email') : null);
  const companyBySeed = Object.fromEntries((await Company.find({ seedKey: { $exists: true } }).select('seedKey name')).map((c) => [c.seedKey, c]));
  const companyByName = Object.fromEntries(Object.values(companyBySeed).map((c) => [c.name, c]));

  const bp = companyBySeed['comp-010'];
  await Company.updateOne({ _id: bp._id }, { $set: { 'verification.status': 'verified', 'verification.decidedAt': at('2026-11-29 11:05'), 'verification.decidedByName': 'Usama Tahir' } });
  await Job.insertMany(BRIGHTPATH_JOBS.map((j) => ({
    companyId: bp._id, title: j.title, location: 'Remote', workMode: 'Remote', type: 'Full-time', status: 'Open', postedAt: at(j.posted), summary: j.summary,
    salary: j.salary, recruiter: 'Kevin Marsh', requirements: { mustHave: ['Typing'], confirmedAt: at(j.posted) },
    moderation: { status: 'pending', riskScore: j.risk, category: j.category, signals: j.signals, modelProbability: 0.97, checkedAt: at(`${j.posted} 14:12`), checkedVersion: 1, modelVersion: 'seed' },
    seedKey: j.key, createdAt: at(j.posted), updatedAt: at(j.posted),
  })), { timestamps: false });
  // A student reported an ordinary job as already filled: public, listed for review.
  await Job.updateOne({ seedKey: 'job-204' }, { $set: { 'moderation.status': 'review', 'moderation.reports': 1, 'moderation.riskScore': 18, 'moderation.category': 'Reported by user', 'moderation.signals': ['1 user report: “Job already filled”'], 'moderation.checkedAt': at('2026-11-27 16:00'), 'moderation.checkedVersion': 1 } });

  // The two students behind the prototype's alerts, so "Restrict" has an account to act on.
  await User.insertMany([
    { email: 'junaid.akram@mail.example.com', name: 'Junaid Akram', role: 'student', emailVerified: true, status: 'active', passwordHash, seedKey: 'cand-901' },
    { email: 'rabia.saleem@mail.example.com', name: 'Rabia Saleem', role: 'student', emailVerified: true, status: 'suspended', statusReason: 'Abusive messages to recruiters (30-day suspension)', passwordHash, seedKey: 'cand-902' },
  ]);
  const SUBJECT = { 'rf-1': ['company', bp._id], 'rf-3': ['user', 'Bilal Ahmed'] };
  for (const r of riskFlags) {
    const [kind, ref] = SUBJECT[r.id] || [r.type.includes('resume') ? 'resume' : 'user', r.subject.replace(/ \(.*$/, '')];
    const subjectId = typeof ref === 'string' ? (await byName(ref))?._id : ref;
    await RiskFlag.create({
      kind, type: r.type, subjectId: subjectId || null, subject: r.subject, score: r.score, signals: r.signals, detectedAt: at(r.detected),
      source: kind === 'company' ? 'job-risk' : r.type.includes('resume') ? 'resume-integrity' : r.type.includes('report') ? 'report' : 'anomaly-scan',
      status: r.status === 'Open' ? 'Open' : 'Resolved', resolution: r.status === 'Open' ? null : 'restricted', decidedByName: r.status === 'Open' ? null : 'Sana Mirza',
      dedupeKey: `${kind}:${subjectId}:${r.type}`, seedKey: r.id,
    });
  }

  const ticketDocs = [];
  for (const t of tickets) {
    const u = await byName(t.from);
    const agent = t.assignee ? await byName(t.assignee) : null;
    const n = Number(t.id.replace('TCK-', ''));
    ticketDocs.push({
      number: n, userId: u?._id || null, fromName: t.from, fromRole: t.role, email: u?.email, subject: t.subject, body: t.body,
      ai: { category: t.aiCategory, priority: t.aiPriority, confidence: t.confidence, sentiment: t.sentiment, similar: t.similar, method: 'keywords', at: at(t.created) },
      category: t.aiCategory, priority: t.aiPriority, status: t.status, assigneeId: agent?._id || null, assigneeName: t.assignee,
      resolvedAt: t.status === 'Resolved' ? at(t.created) : null, createdAt: at(t.created), updatedAt: at(t.created), seedKey: t.id,
    });
  }
  await Ticket.insertMany(ticketDocs, { timestamps: false });

  const complaintDocs = [];
  for (const c of complaints) {
    const company = companyByName[c.against];
    const user = company ? null : await byName(c.against);
    const by = c.by === 'Anonymous' ? null : await byName(c.by.replace(/ \(.*$/, ''));
    complaintDocs.push({
      number: Number(c.id.replace('CMP-', '')), byId: by?._id || null, byName: c.by === 'Anonymous' ? null : c.by, targetType: company ? 'company' : 'user', targetId: company?._id || user?._id,
      against: c.against, reason: c.type, detail: c.detail, status: c.status, note: ['Action taken', 'Resolved'].includes(c.status) ? c.detail : '',
      createdAt: at(c.date), updatedAt: at(c.date), seedKey: c.id,
    });
  }
  await Complaint.insertMany(complaintDocs, { timestamps: false });
  await Counter.create([{ _id: 'ticket', seq: 4830 }, { _id: 'complaint', seq: 320 }]);
  return { riskflags: await RiskFlag.countDocuments(), tickets: await Ticket.countDocuments(), complaints: await Complaint.countDocuments() };
}
