// Match scores (C4) from the AI service, cached per (profile version, job version). If the AI service is down,
// missing scores come back as null and the web app falls back to its identical local formula.
import { MatchResult, StudentProfile, User, Job, Application } from '../../models/index.js';
import { aiClient } from '../../lib/aiClient.js';
import { logger } from '../../lib/logger.js';
import { emitToUser } from '../../lib/realtime.js';
import { getQueue } from '../../lib/queue.js';
import { toCandidate } from '../profiles/profiles.routes.js';
import { withCompanies, publicJobFilter } from '../jobs/jobs.service.js';
import { publicId } from '../../lib/ids.js';

export const ENGINE = '2.1.0'; // must match the AI service's ENGINE_VERSION: a change re-scores every cached match
const CHUNK = 400;
// Pairs being scored right now, so concurrent requests for the same student or job wait for one answer instead of
// each asking the AI service (seen in the Phase 11 load test). Key includes both versions, so edits aren't merged.
const inflight = new Map();
const flightKey = (p, j) => `${p._id}:${p.profileVersion}|${j._id}:${j.version}`;

// Scores pairs of { profile, user, job } documents. Returns Map key `${profileId}|${jobId}` → result (or null).
export async function scorePairs(pairs) {
  const out = new Map();
  if (!pairs.length) return out;
  const key = (p, j) => `${p._id}|${j._id}`;
  const cached = await MatchResult.find({ $or: pairs.map(({ profile, job }) => ({ profileId: profile._id, jobId: job._id })) });
  const fresh = new Map(cached.filter((c) => c.engineVersion === ENGINE).map((c) => [`${c.profileId}|${c.jobId}`, c]));
  const todo = [];
  const waits = [];
  for (const pr of pairs) {
    const c = fresh.get(key(pr.profile, pr.job));
    if (c && c.profileVersion === pr.profile.profileVersion && c.jobVersion === pr.job.version) out.set(key(pr.profile, pr.job), c.result);
    else if (inflight.has(flightKey(pr.profile, pr.job))) waits.push(inflight.get(flightKey(pr.profile, pr.job)).then((m) => out.set(key(pr.profile, pr.job), m)));
    else todo.push(pr);
  }
  const mine = new Map(todo.map((pr) => {
    let resolve;
    const p = new Promise((r) => { resolve = r; });
    inflight.set(flightKey(pr.profile, pr.job), p);
    return [flightKey(pr.profile, pr.job), resolve];
  }));
  try {
    await scoreTodo(todo, out, key);
  } finally {
    for (const pr of todo) {
      const k = flightKey(pr.profile, pr.job);
      mine.get(k)(out.get(key(pr.profile, pr.job)) ?? null);
      inflight.delete(k);
    }
  }
  await Promise.all(waits);
  return out;
}

async function scoreTodo(todo, out, key) {
  for (let i = 0; i < todo.length; i += CHUNK) {
    const chunk = todo.slice(i, i + CHUNK);
    const cands = [...new Map(chunk.map(({ profile, user }) => [String(profile._id), toCandidate(profile, user)])).values()];
    const jobDocs = [...new Map(chunk.map(({ job }) => [String(job._id), job])).values()];
    const jobs = await withCompanies(jobDocs);
    const ci = new Map(cands.map((c, n) => [c.profileId, n]));
    const ji = new Map(jobDocs.map((j, n) => [String(j._id), n]));
    let results;
    try {
      ({ results } = await aiClient.call('/v1/match/batch', {
        method: 'POST', timeoutMs: 30000,
        body: { candidates: cands, jobs, pairs: chunk.map(({ profile, job }) => [ci.get(String(profile._id)), ji.get(String(job._id))]) },
      }));
    } catch (err) {
      logger.warn({ code: err.code, err: err.message, pairs: chunk.length }, 'Match scoring unavailable; clients fall back to local scoring');
      chunk.forEach((pr) => out.set(key(pr.profile, pr.job), null));
      continue;
    }
    const ops = [];
    results.forEach((r, n) => {
      const { profile, job } = chunk[n];
      out.set(key(profile, job), r.match);
      ops.push({ updateOne: { filter: { profileId: profile._id, jobId: job._id }, upsert: true,
        update: { $set: { profileVersion: profile.profileVersion, jobVersion: job.version, engineVersion: ENGINE, total: r.match.total, tier: r.match.tier, result: r.match } } } });
    });
    if (ops.length) await MatchResult.bulkWrite(ops, { ordered: false }).catch((err) => logger.warn({ err: err.message }, 'Match cache write failed'));
  }
}

// One student against many jobs (default: every open job plus jobs they applied to).
export async function matchesForStudent(user, jobIds) {
  const profile = await StudentProfile.findOne({ userId: user._id });
  if (!profile) return { profile: null, matches: [] };
  let jobs;
  if (jobIds?.length) jobs = await Job.find({ $or: [{ _id: { $in: jobIds.filter((x) => /^[a-f\d]{24}$/i.test(x)) } }, { seedKey: { $in: jobIds } }] });
  else {
    const applied = (await Application.find({ candidateId: user._id }).select('jobId')).map((a) => a.jobId);
    jobs = await Job.find({ $or: [publicJobFilter(), { _id: { $in: applied } }] });
  }
  const scored = await scorePairs(jobs.map((job) => ({ profile, user, job })));
  return { profile, matches: jobs.map((job) => ({ jobId: publicId(job), jobVersion: job.version, match: scored.get(`${profile._id}|${job._id}`) ?? null })) };
}

// Applicants of the given applications, scored against their jobs. Returns { [applicationPublicId]: match|null }.
export async function matchesForApplications(apps) {
  if (!apps.length) return {};
  const [profiles, users, jobs] = await Promise.all([
    StudentProfile.find({ _id: { $in: apps.map((a) => a.profileId) } }),
    User.find({ _id: { $in: apps.map((a) => a.candidateId) } }),
    Job.find({ _id: { $in: apps.map((a) => a.jobId) } }),
  ]);
  const P = new Map(profiles.map((p) => [String(p._id), p]));
  const U = new Map(users.map((u) => [String(u._id), u]));
  const J = new Map(jobs.map((j) => [String(j._id), j]));
  const pairs = apps.map((a) => ({ app: a, profile: P.get(String(a.profileId)), user: U.get(String(a.candidateId)), job: J.get(String(a.jobId)) })).filter((x) => x.profile && x.user && x.job);
  const scored = await scorePairs(pairs);
  return Object.fromEntries(pairs.map((x) => [publicId(x.app), scored.get(`${x.profile._id}|${x.job._id}`) ?? null]));
}

// Background re-scoring after edits, so scores are ready (and open tabs refresh) without waiting for a page load.
export const RESCORE = 'rescore';
export async function enqueueRescore(data) {
  try { await (await getQueue(RESCORE)).add(data, { attempts: 2 }); } catch (err) { logger.warn({ err: err.message }, 'Could not queue re-scoring'); }
}

export async function processRescore(job) {
  if (job.data.userId) {
    const user = await User.findById(job.data.userId);
    if (!user) return;
    const { matches } = await matchesForStudent(user);
    if (matches.some((m) => m.match)) emitToUser(user._id, 'matches.updated', { scope: 'me' });
  } else if (job.data.jobId) {
    const j = await Job.findById(job.data.jobId);
    if (!j) return;
    const apps = await Application.find({ jobId: j._id });
    await matchesForApplications(apps);
    const reviewers = await User.find({ companyId: j.companyId, role: 'recruiter', status: 'active' }).select('_id');
    reviewers.forEach((u) => emitToUser(u._id, 'matches.updated', { scope: 'job', jobId: publicId(j) }));
  }
}

export async function startRescoreWorker() {
  const q = await getQueue(RESCORE);
  q.process(processRescore, { concurrency: 1 });
  return q;
}
