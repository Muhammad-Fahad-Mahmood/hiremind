// Loads the prototype data set into MongoDB so the live API serves the same data the UI was designed with.
// Usage: npm run seed (drops and recreates the seeded collections). Safe to run repeatedly.
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../db.js';
import { User, StudentProfile, Company, Job, Application, Interview, AuditLog, Session, OneTimeToken, File, Notification, Resume, MatchResult, Note, FeedbackEvent, Evaluation, ResumeReport, RecoFeedback, RewriteDecision, Invitation, Thread, Message, EmailTemplate, Demographic, AiCall, EmailLog, Broadcast, SkillAlias } from '../models/index.js';
import { hashPassword } from '../lib/password.js';
import { companies } from './seed-data/companies.js';
import { jobs } from './seed-data/jobs.js';
import { candidates } from './seed-data/candidates.js';
import { applications, interviews, team, notifications, messageThreads } from './seed-data/activity.js';
import { recruitersTable, auditLogs, subscriptions } from './seed-data/admin.js';
import { resumes as demoResumes } from './seed-data/studentAI.js';
import { seedTrust } from './seed-trust.js';

// Every seeded account signs in with this password (demo data only — never used in production).
export const DEMO_PASSWORD = 'Demo@12345';

const ROLE_MAP = { 'Company Owner': 'owner', Recruiter: 'recruiter', 'Hiring Manager': 'hiringManager', Interviewer: 'interviewer' };
const VERIFY_MAP = { pending: 'pending' };
const toDate = (d) => (d ? new Date(`${d}T09:00:00+05:00`) : undefined);
// The demo data is written as of 3 Dec 2026. Seeding later moves application deadlines forward by the same number
// of days, so open jobs stay open (and "closing soon" ones stay close) whenever the demo is set up.
const DATA_AS_OF = new Date('2026-12-03T09:00:00+05:00');
const seedDeadline = (d) => {
  const t = toDate(d);
  const shift = Math.max(0, Math.floor((Date.now() - DATA_AS_OF) / 864e5));
  return t && new Date(t.getTime() + shift * 864e5);
};

// Subscription status and renewal date from the prototype's subscriptions table (paid companies); others default.
const SUB_STATUS = { Active: 'active', 'Past due': 'past_due', Trial: 'trial', Cancelled: 'cancelled' };
function subscriptionFor(name) {
  const s = subscriptions.find((x) => x.company === name);
  return s ? { status: SUB_STATUS[s.status] || 'active', renewsAt: seedDeadline(s.renews) } : { status: 'active' };
}

export async function seed({ reset = true } = {}) {
  if (reset) await Promise.all([User, StudentProfile, Company, Job, Application, Interview, AuditLog, Session, OneTimeToken, File, Notification, Resume, MatchResult, Note, FeedbackEvent, Evaluation, ResumeReport, RecoFeedback, RewriteDecision, Invitation, Thread, Message, EmailTemplate, Demographic, AiCall, EmailLog, Broadcast, SkillAlias].map((M) => M.deleteMany({})));
  if (reset) await mongoose.connection.collection('settings').deleteMany({}); // platform settings back to defaults
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // Companies
  const companyDocs = await Company.insertMany(companies.map((c) => ({
    name: c.name, initials: c.initials, color: c.color, industry: c.industry, size: c.size, founded: c.founded, location: c.location,
    website: c.website, about: c.about, benefits: c.benefits, techStack: c.techStack, rating: c.rating ?? undefined, plan: c.plan,
    verification: { status: c.verified ? 'verified' : VERIFY_MAP[c.verification] || 'unverified' }, seedKey: c.id,
    subscription: subscriptionFor(c.name),
  })));
  const companyId = Object.fromEntries(companyDocs.map((d) => [d.seedKey, d._id]));

  // Recruiters: the full Nexora team plus one recruiter for each other company in the admin table
  const recruiterRows = [
    ...team.map((m) => ({ ...m, companyKey: 'comp-001' })),
    ...recruitersTable.filter((r) => r.company !== 'Nexora Technologies').map((r) => ({ ...r, companyKey: companies.find((c) => c.name === r.company)?.id })),
  ].filter((r) => r.companyKey);
  await User.insertMany(recruiterRows.map((r) => ({
    email: r.email, name: r.name, role: 'recruiter', status: r.status === 'Flagged' ? 'flagged' : r.status === 'Pending' ? 'pending' : 'active',
    emailVerified: true, companyId: companyId[r.companyKey], companyRole: ROLE_MAP[r.role] || 'recruiter', title: r.title, seedKey: r.id, passwordHash,
  })));
  await User.create({ email: 'sana.mirza@hiremind.example.com', name: 'Sana Mirza', role: 'admin', emailVerified: true, twoFactorEnabled: true, seedKey: 'admin-1', passwordHash });

  // Students and their profiles
  const studentUsers = await User.insertMany(candidates.map((c) => ({
    email: c.email, name: c.name, role: 'student', emailVerified: true, passwordHash, consent: { talentPool: c.talentPool, aiProcessing: true, demographics: false }, seedKey: c.id,
  })));
  const userId = Object.fromEntries(studentUsers.map((u) => [u.seedKey, u._id]));
  // Optional diversity data (A5) for the fairness report: most demo students consented; the rest didn't share it.
  // The demo student (cand-001) keeps it off, so the Settings toggle starts in its default state.
  const consenting = studentUsers.filter((u, i) => u.seedKey !== 'cand-001' && i % 5 !== 4);
  await User.updateMany({ _id: { $in: consenting.map((u) => u._id) } }, { 'consent.demographics': true });
  await Demographic.insertMany(consenting.map((u, i) => ({ userId: u._id, gender: ['Woman', 'Man', 'Man', 'Woman', 'Prefer not to say'][i % 5], disability: i % 7 === 3 ? 'Yes' : i % 3 === 0 ? 'Prefer not to say' : 'No', firstGeneration: i % 2 ? 'Yes' : 'No' })));
  const profiles = await StudentProfile.insertMany(candidates.map((c) => ({
    userId: userId[c.id], headline: c.headline, summary: c.summary, location: c.location, phone: c.phone, relocate: c.relocate,
    focus: c.focus, skills: c.skills, education: c.education, experience: c.experience, projects: c.projects, certifications: c.certifications,
    links: c.links, expectedSalary: c.expectedSalary, seedKey: c.id,
  })));
  const profileId = Object.fromEntries(profiles.map((p) => [p.seedKey, p._id]));

  // Jobs
  const jobDocs = await Job.insertMany(jobs.map((j) => ({
    companyId: companyId[j.companyId], title: j.title, department: j.department, location: j.location, workMode: j.workMode, type: j.type,
    seniority: j.seniority, salary: { min: j.salary.min, max: j.salary.max }, status: j.status, postedAt: toDate(j.posted), deadline: seedDeadline(j.deadline),
    openings: j.openings, views: j.views, hiringManager: j.hiringManager, recruiter: j.recruiter, summary: j.summary, responsibilities: j.responsibilities,
    focus: j.focus, requirements: { ...j.requirements, confirmedAt: j.status === 'Draft' ? undefined : toDate(j.posted) }, weights: j.weights,
    screening: j.screening, seedKey: j.id,
  })));
  const jobId = Object.fromEntries(jobDocs.map((d) => [d.seedKey, d._id]));

  // Applications and interviews
  const appDocs = await Application.insertMany(applications.map((a) => ({
    jobId: jobId[a.jobId], candidateId: userId[a.candidateId], profileId: profileId[a.candidateId], stage: a.stage,
    rejectionReason: a.rejectionReason || null, source: a.source, resumeName: a.resume, appliedAt: toDate(a.appliedAt),
    history: [{ stage: 'Applied', at: toDate(a.appliedAt) }, ...(a.stage !== 'Applied' ? [{ stage: a.stage, at: toDate(a.updatedAt) }] : [])],
    seedKey: a.id,
  })));
  const appId = Object.fromEntries(appDocs.map((d) => [d.seedKey, d._id]));
  // Interviews: past ones keep their place in history; upcoming ones are moved so they are still ahead of "now".
  const appByKey = Object.fromEntries(appDocs.map((d) => [d.seedKey, d]));
  const jobById = new Map(jobDocs.map((j) => [String(j._id), j]));
  const staff = await User.find({ role: 'recruiter' }).select('name companyId companyRole');
  const staffByName = new Map(staff.map((u) => [u.name, u]));
  const shiftMs = Math.max(0, Date.now() - new Date('2026-12-03T09:00:00+05:00')) + (Date.now() > new Date('2026-12-01T00:00:00+05:00') ? 2 * 864e5 : 0);
  await Interview.insertMany(interviews.map((i) => {
    const app = appByKey[i.applicationId]; const job = jobById.get(String(app.jobId));
    const at = new Date(`${i.date}T${i.time}:00+05:00`);
    const panel = i.interviewers.map((n) => staffByName.get(n)).filter((u) => u && String(u.companyId) === String(job.companyId));
    const fallback = staff.find((u) => String(u.companyId) === String(job.companyId) && u.companyRole === 'owner');
    return {
      applicationId: app._id, jobId: job._id, companyId: job.companyId, candidateId: app.candidateId, type: i.type, duration: i.duration,
      startsAt: i.status === 'Scheduled' ? new Date(at.getTime() + shiftMs) : at, mode: /On-site/.test(i.mode) ? 'On-site' : i.mode, location: /On-site/.test(i.mode) ? i.mode.replace(/^On-site · /, '') : undefined,
      link: i.link ? `https://${i.link}` : undefined, interviewerIds: (panel.length ? panel : [fallback]).filter(Boolean).map((u) => u._id), status: i.status, createdBy: fallback?._id,
      scorecards: (i.scorecards || []).map((s) => ({ byId: staffByName.get(s.by)?._id || fallback._id, by: s.by, ratings: Object.entries(s.ratings).map(([criterion, score]) => ({ criterion, score })), recommendation: s.recommendation, notes: s.notes, at: new Date(`${i.date}T18:00:00+05:00`) })),
      seedKey: i.id,
    };
  }));

  // Message threads from the prototype (Nexora ↔ candidates).
  const nexora = (await User.findOne({ email: 'bilal.ahmed@nexora.example.com' }));
  for (const th of messageThreads) {
    const cand = userId[th.candidateId];
    const app = appDocs.find((a) => String(a.candidateId) === String(cand) && String(jobById.get(String(a.jobId))?.companyId) === String(nexora.companyId));
    const last = th.messages.at(-1);
    const t = await Thread.create({ companyId: nexora.companyId, candidateId: cand, applicationId: app?._id || null, subject: th.subject, lastText: last.text.slice(0, 200),
      lastMessageAt: new Date(`${last.at.replace(' ', 'T')}:00+05:00`), unreadByCompany: !!th.unread, seedKey: th.id });
    await Message.insertMany(th.messages.map((m) => {
      const fromStaff = staffByName.get(m.from);
      const at = new Date(`${m.at.replace(' ', 'T')}:00+05:00`);
      return { threadId: t._id, fromId: fromStaff?._id || cand, fromName: m.from, fromRole: fromStaff ? 'recruiter' : 'student', text: m.text, createdAt: at, updatedAt: at };
    }), { timestamps: false });
  }

  // Audit history from the prototype, so the admin audit page has realistic entries from day one
  await AuditLog.insertMany(auditLogs.map((l) => ({ at: new Date(`${l.at.replace(' ', 'T')}:00+05:00`), actorName: l.actor, actorRole: l.role, action: l.action, target: l.target, ip: l.ip === '—' ? undefined : l.ip, meta: { seeded: true } })));

  // Notifications from the prototype go to the demo account of each panel; saved jobs to the demo student.
  const demo = { student: userId['cand-001'], recruiter: (await User.findOne({ email: 'bilal.ahmed@nexora.example.com' }))._id, admin: (await User.findOne({ role: 'admin' }))._id };
  await Notification.insertMany(Object.entries(notifications).flatMap(([role, list]) => list.map((n) => ({
    userId: demo[role], type: n.type, title: n.title, body: n.body, to: n.to, read: n.read, createdAt: toDate(n.at), updatedAt: toDate(n.at),
  }))), { timestamps: false });
  await User.updateOne({ _id: demo.student }, { savedJobs: ['job-208', 'job-206', 'job-102'].map((k) => jobId[k]).filter(Boolean) });

  // The demo student's resume history from the prototype (no original files: these are demo records).
  await Resume.insertMany(demoResumes.map((r) => ({
    userId: demo.student, name: r.name, version: r.version, isDefault: r.isDefault, pages: r.pages, status: 'parsed',
    size: Math.round(parseFloat(r.size) * 1024), scores: { overall: r.overall, ats: r.ats }, seedKey: r.id,
    createdAt: toDate(r.uploaded), updatedAt: toDate(r.uploaded),
  })), { timestamps: false });

  const trust = await seedTrust({ passwordHash });

  const counts = { ...trust };
  for (const M of [Company, User, StudentProfile, Job, Application, Interview, Thread, Message, AuditLog, Notification, Resume]) counts[M.collection.name] = await M.countDocuments();
  return counts;
}

// CLI
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  connectDb()
    .then(() => seed({ reset: true }))
    .then((counts) => { console.log('Seed complete:', counts, `\nDemo password for every account: ${DEMO_PASSWORD}`); return disconnectDb(); })
    .catch(async (err) => { console.error('Seed failed:', err.message); await mongoose.disconnect(); process.exit(1); });
}
