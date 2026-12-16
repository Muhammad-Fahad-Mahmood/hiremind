// Plans and limits (Phase 10). Plans live in platform settings; each company has a plan and a subscription status that
// an admin sets by hand (no payment provider: see docs/PROGRESS.md for the Stripe extension). Limits are enforced when
// a job is published (active jobs) and when a teammate is invited (seats). AI screenings are counted and shown, never
// blocked, so a student's application is never refused because of a company's plan.
import { Company, Job, User, OneTimeToken, Application } from '../models/index.js';
import { AppError } from './errors.js';
import { planFor } from './settings.js';

// A cancelled subscription falls back to the Free plan's limits.
export const effectivePlan = (company) => planFor(company?.subscription?.status === 'cancelled' ? 'Free' : company?.plan || 'Free');

const limitError = (company, plan, what, n) => new AppError(402, 'PLAN_LIMIT',
  `${company.name}’s ${plan.id} plan allows ${n} ${what}. ${what === 'active jobs' ? 'Close or pause a job, or' : 'Remove a member or revoke an invitation, or'} ask HireMind support to upgrade your plan.`);

export async function assertCanPublish(companyId, exceptJobId) {
  const company = await Company.findById(companyId);
  const plan = effectivePlan(company);
  const open = await Job.countDocuments({ companyId, status: 'Open', ...(exceptJobId ? { _id: { $ne: exceptJobId } } : {}) });
  if (open >= plan.jobs) throw limitError(company, plan, 'active jobs', plan.jobs);
}

export async function assertSeatAvailable(companyId) {
  const company = await Company.findById(companyId);
  const plan = effectivePlan(company);
  const [members, invites] = await Promise.all([
    User.countDocuments({ companyId, status: { $ne: 'deleted' } }),
    OneTimeToken.countDocuments({ type: 'invite', companyId, usedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  if (members + invites >= plan.seats) throw limitError(company, plan, 'team seats', plan.seats);
}

// Usage this calendar month (UTC): every application is screened by the AI once.
export async function usageFor(companies, now = new Date()) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const ids = companies.map((c) => c._id);
  const [open, members, jobs] = await Promise.all([
    Job.aggregate([{ $match: { companyId: { $in: ids }, status: 'Open' } }, { $group: { _id: '$companyId', n: { $sum: 1 } } }]),
    User.aggregate([{ $match: { companyId: { $in: ids }, status: { $ne: 'deleted' } } }, { $group: { _id: '$companyId', n: { $sum: 1 } } }]),
    Job.find({ companyId: { $in: ids } }).select('companyId').lean(),
  ]);
  const jobCompany = new Map(jobs.map((j) => [String(j._id), String(j.companyId)]));
  const apps = await Application.aggregate([{ $match: { jobId: { $in: jobs.map((j) => j._id) }, appliedAt: { $gte: monthStart } } }, { $group: { _id: '$jobId', n: { $sum: 1 } } }]);
  const screens = {};
  for (const a of apps) { const c = jobCompany.get(String(a._id)); screens[c] = (screens[c] || 0) + a.n; }
  const m = (rows) => Object.fromEntries(rows.map((r) => [String(r._id), r.n]));
  const O = m(open); const M = m(members);
  return Object.fromEntries(companies.map((c) => [String(c._id), { activeJobs: O[String(c._id)] || 0, seats: M[String(c._id)] || 0, aiScreens: screens[String(c._id)] || 0 }]));
}
