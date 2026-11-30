// Student-side lists: my applications and saved jobs. Mounted at /api/me next to the profile routes.
import { Router } from 'express';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Application, Job } from '../../models/index.js';
import { publicId } from '../../lib/ids.js';
import { withCompanies, findJob, isPublic } from '../jobs/jobs.service.js';
import { toApplicationDto } from './applications.service.js';
import { badRequest } from '../../lib/errors.js';

const router = Router();
router.use(authenticate);

// Applications plus the jobs they belong to (a closed job still shows in the student's history).
router.get('/applications', authorize('job.apply'), asyncHandler(async (req, res) => {
  const apps = await Application.find({ candidateId: req.user._id }).sort({ updatedAt: -1 });
  const { items, jobs } = await toApplicationDto.many(apps, { withJobs: true });
  res.json({ applications: items, jobs: await withCompanies(jobs) });
}));

router.get('/saved-jobs', authorize('job.apply'), asyncHandler(async (req, res) => {
  const jobs = await Job.find({ _id: { $in: req.user.savedJobs || [] } });
  const order = new Map((req.user.savedJobs || []).map((id, i) => [String(id), i]));
  jobs.sort((a, b) => order.get(String(b._id)) - order.get(String(a._id))); // newest saved first
  res.json({ ids: jobs.map(publicId), jobs: await withCompanies(jobs) });
}));

router.put('/saved-jobs/:jobId', authorize('job.apply'), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  if (!isPublic(job)) throw badRequest('Only open jobs can be saved.');
  if (!req.user.savedJobs.some((id) => String(id) === String(job._id))) {
    if (req.user.savedJobs.length >= 200) throw badRequest('You can save up to 200 jobs.');
    req.user.savedJobs.push(job._id);
    await req.user.save();
  }
  res.json({ saved: true, jobId: publicId(job) });
}));

router.delete('/saved-jobs/:jobId', authorize('job.apply'), asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  req.user.savedJobs = req.user.savedJobs.filter((id) => String(id) !== String(job._id));
  await req.user.save();
  res.json({ saved: false, jobId: publicId(job) });
}));

export default router;
