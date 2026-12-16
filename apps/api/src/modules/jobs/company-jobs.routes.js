// Recruiter-side lists for the signed-in user's company: every job (any status) and every application.
import { Router } from 'express';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Job, Application } from '../../models/index.js';
import { withCompanies } from './jobs.service.js';
import { toApplicationDto } from '../applications/applications.service.js';
import { matchesForApplications } from '../matching/matching.service.js';
import { forViewer } from '../../lib/blind.js';

const router = Router();
// Mounted in front of the company routes, so authenticate per route: the public invitation routes must stay public.

router.get('/me/jobs', authenticate, authorize('company.view'), asyncHandler(async (req, res) => {
  const jobs = await Job.find({ companyId: req.user.companyId }).sort({ updatedAt: -1 });
  const counts = await Application.aggregate([{ $match: { jobId: { $in: jobs.map((j) => j._id) } } }, { $group: { _id: '$jobId', n: { $sum: 1 } } }]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ jobs: await withCompanies(jobs, (j) => ({ applicants: n.get(String(j._id)) || 0 })) });
}));

router.get('/me/applications', authenticate, authorize('applicant.view'), asyncHandler(async (req, res) => {
  const jobIds = (await Job.find({ companyId: req.user.companyId }).select('_id')).map((j) => j._id);
  const apps = await Application.find({ jobId: { $in: jobIds } }).sort({ appliedAt: -1 });
  const [{ items, candidates }, matches] = await Promise.all([toApplicationDto.many(apps, { withCandidates: true }), matchesForApplications(apps)]);
  res.json({ ...(await forViewer(req.user, { applications: items, candidates })), matches });
}));

export default router;
