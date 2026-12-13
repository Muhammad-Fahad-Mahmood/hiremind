// Cited evaluations (C5) from the AI service, cached per profile version × job version. Generated lazily (when a
// recruiter opens a candidate) and pre-warmed in the background for Strong and Possible applicants.
import { Evaluation, StudentProfile, User, Job } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { logger } from '../../lib/logger.js';
import { getQueue } from '../../lib/queue.js';
import { toCandidate } from '../profiles/profiles.routes.js';
import { withCompanies } from '../jobs/jobs.service.js';
import { scorePairs } from '../matching/matching.service.js';

export const EVAL_VERSION = '1.0.0';

export async function evaluationFor(profile, user, job, { generate = true } = {}) {
  const cached = await Evaluation.findOne({ profileId: profile._id, jobId: job._id });
  if (cached && cached.profileVersion === profile.profileVersion && cached.jobVersion === job.version && cached.version === EVAL_VERSION) return cached.result;
  if (!generate) return null;
  const match = (await scorePairs([{ profile, user, job }])).get(`${profile._id}|${job._id}`);
  const [jobDto] = await withCompanies([job]);
  const result = await aiClient.call('/v1/evaluate', { method: 'POST', timeoutMs: 45000, body: { candidate: toCandidate(profile, user), job: jobDto, ...(match ? { match } : {}) } });
  await Evaluation.updateOne({ profileId: profile._id, jobId: job._id },
    { $set: { profileVersion: profile.profileVersion, jobVersion: job.version, version: EVAL_VERSION, result } }, { upsert: true });
  return result;
}

export const EVALUATE = 'evaluate';
export async function enqueueEvaluations(items) {
  if (!items.length) return;
  try { const q = await getQueue(EVALUATE); for (const it of items) await q.add(it, { attempts: 2 }); } catch (err) { logger.warn({ err: err.message }, 'Could not queue evaluations'); }
}

export async function startEvaluationWorker() {
  const q = await getQueue(EVALUATE);
  q.process(async (job) => {
    const [profile, j] = await Promise.all([StudentProfile.findById(job.data.profileId), Job.findById(job.data.jobId)]);
    if (!profile || !j) return;
    const user = await User.findById(profile.userId);
    await evaluationFor(profile, user, j);
  }, { concurrency: 1 });
  return q;
}
