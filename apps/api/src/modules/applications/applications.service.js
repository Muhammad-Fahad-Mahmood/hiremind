import { Application, Job, Company, User, StudentProfile } from '../../models/index.js';
import { publicId, byPublicId, isoDate } from '../../lib/ids.js';
import { notFound } from '../../lib/errors.js';
import { toCandidate } from '../profiles/profiles.routes.js';

// Shape matches the web app's application objects. candidateId is the candidate's public id (same as profile ids).
function dto(a, job, user) {
  return {
    id: publicId(a), jobId: publicId(job), candidateId: user ? (user.seedKey || String(a.profileId)) : String(a.profileId),
    stage: a.stage, subStage: a.subStage || null, rejectionReason: a.rejectionReason || undefined, source: a.source, resume: a.resumeName || '', answers: a.answers || [],
    appliedAt: isoDate(a.appliedAt), updatedAt: isoDate(a.updatedAt),
    history: (a.history || []).map((h) => ({ stage: h.stage, subStage: h.subStage || undefined, at: h.at, by: h.by || null, reason: h.reason || undefined })),
  };
}

// Converts many applications at once (batched lookups). withCandidates adds the applicants' profiles.
async function many(apps, { withCandidates = false, withJobs = false } = {}) {
  const [jobs, users, profiles] = await Promise.all([
    Job.find({ _id: { $in: apps.map((a) => a.jobId) } }),
    User.find({ _id: { $in: apps.map((a) => a.candidateId) } }),
    withCandidates ? StudentProfile.find({ _id: { $in: apps.map((a) => a.profileId) } }) : [],
  ]);
  const jobBy = new Map(jobs.map((j) => [String(j._id), j]));
  const userBy = new Map(users.map((u) => [String(u._id), u]));
  const items = apps.map((a) => dto(a, jobBy.get(String(a.jobId)), userBy.get(String(a.candidateId))));
  const out = { items };
  if (withCandidates) out.candidates = profiles.map((p) => toCandidate(p, userBy.get(String(p.userId)))).filter((c) => c.userId);
  if (withJobs) out.jobs = jobs;
  return out;
}
export const toApplicationDto = Object.assign(async (a) => (await many([a])).items[0], { many });

export async function findApplication(id) {
  const app = await Application.findOne(byPublicId(id));
  if (!app) throw notFound('Application not found');
  return app;
}

// Everyone at the company who reviews applicants (gets "new applicant" notifications).
export async function companyReviewers(companyId) {
  const users = await User.find({ companyId, role: 'recruiter', status: 'active', companyRole: { $in: ['owner', 'recruiter', 'hiringManager'] } }).select('_id');
  return users.map((u) => u._id);
}

export const companyOf = (job) => Company.findById(job.companyId);
