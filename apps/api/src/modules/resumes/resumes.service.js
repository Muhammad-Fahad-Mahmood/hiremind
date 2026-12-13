// Resume parsing job (C1): reads the stored file, sends it to the AI service, saves the result and reports
// progress to the student's open tabs. Runs in the API process or in the separate worker (see lib/queue.js).
import { Resume, File, UnmappedSkill } from '../../models/index.js';
import { storage } from '../../lib/storage.js';
import { aiClient } from '../../lib/aiClient.js';
import { emitToUser } from '../../lib/realtime.js';
import { getQueue, Unrecoverable } from '../../lib/queue.js';
import { config } from '../../config.js';
import { logger } from '../../lib/logger.js';
import { humanSize } from '../../lib/uploads.js';
import { isoDate } from '../../lib/ids.js';
import { flagResumeIntegrity } from '../trust/trust.service.js';

export const QUEUE = 'parse-resume';

// MongoDB field names can't contain "." or start with "$": make any key from the AI service safe to store.
export const safeKeys = (v) => (Array.isArray(v) ? v.map(safeKeys) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/\./g, '_').replace(/^\$/, '_'), safeKeys(x)])) : v);
export const STEPS = ['uploaded', 'extracting', 'structuring', 'validating', 'done'];
const STATUS_LABEL = { queued: 'Queued', parsing: 'Parsing', parsed: 'Parsed', failed: 'Failed' };

// Shape matches the web app's resume objects (prototype) plus the parsing details.
export function toResumeDto(r, { full = false } = {}) {
  const p = r.parsed;
  return {
    id: r.seedKey || String(r._id), name: r.name, version: r.version, uploaded: isoDate(r.createdAt), size: r.size ? humanSize(r.size) : '—',
    pages: r.pages || p?.meta?.pages || 1, isDefault: r.isDefault, status: STATUS_LABEL[r.status], state: r.status, step: r.progress?.step || null,
    error: r.error || null, hasFile: !!r.fileId, overall: r.scores?.overall ?? null, ats: r.scores?.ats ?? null,
    parse: p ? { method: p.meta?.method, provider: p.meta?.provider || null, fields: p.fields, confidence: p.overallConfidence, fieldConfidence: p.confidence || null, warnings: p.warnings || [], ms: p.meta?.ms } : null,
    confirmedAt: r.confirmedAt || null,
    ...(full ? { parsed: p } : {}),
  };
}

const progress = async (resume, step, extra = {}) => {
  resume.progress = { step, at: new Date() };
  await Resume.updateOne({ _id: resume._id }, { progress: resume.progress, ...extra });
  emitToUser(resume.userId, 'resume.progress', { resumeId: resume.seedKey || String(resume._id), step, ...('status' in extra ? { state: extra.status } : {}) });
};

export async function processParse(job) {
  const resume = await Resume.findById(job.data.resumeId);
  if (!resume) return; // deleted while queued
  const file = await File.findById(resume.fileId);
  if (!file) throw new Unrecoverable('The resume file is missing.');
  await progress(resume, 'extracting', { status: 'parsing', $inc: { attempts: 1 }, error: null });
  const buffer = await storage.read(file.storageKey);
  let parsed;
  try {
    parsed = safeKeys(await aiClient.call('/v1/parse/resume', { method: 'POST', body: { filename: file.originalName, contentBase64: buffer.toString('base64') }, timeoutMs: config.PARSE_TIMEOUT_MS }));
  } catch (err) {
    if (err.status === 422 || err.status === 413) throw new Unrecoverable(err.message);
    if (err.status === 503) throw new Unrecoverable(err.message); // parser not set up on the server: retrying won't help
    throw err; // AI service down or timed out: retried with backoff
  }
  await progress(resume, 'structuring');
  await progress(resume, 'validating');
  if (parsed.unmappedSkills?.length) {
    await Promise.all(parsed.unmappedSkills.map((raw) => UnmappedSkill.updateOne({ raw }, { $inc: { count: 1 }, $set: { lastSeenAt: new Date() } }, { upsert: true })));
  }
  await flagResumeIntegrity(resume, parsed).catch((err) => logger.warn({ err: err.message }, 'Resume integrity flag failed'));
  const done = await Resume.findByIdAndUpdate(resume._id, { status: 'parsed', parsed, parsedAt: new Date(), pages: parsed.meta?.pages, progress: { step: 'done', at: new Date() }, error: null }, { new: true });
  emitToUser(resume.userId, 'resume', toResumeDto(done));
  emitToUser(resume.userId, 'resume.progress', { resumeId: done.seedKey || String(done._id), step: 'done', state: 'parsed' });
}

export async function onParseFailed(job, err) {
  const unrecoverable = err instanceof Unrecoverable || err?.name === 'UnrecoverableError';
  const message = unrecoverable ? err.message
    : err?.code === 'AI_UNREACHABLE' ? 'The resume reader (AI service) isn’t running, so your resume couldn’t be parsed. Try again once it’s back.'
      : err?.code === 'AI_TIMEOUT' ? 'Parsing took too long. Try again; large scanned PDFs can be slow.'
        : 'We couldn’t parse your resume right now. Try again in a minute.';
  const r = await Resume.findByIdAndUpdate(job.data.resumeId, { status: 'failed', error: message, progress: { step: 'failed', at: new Date() } }, { new: true });
  if (r) {
    emitToUser(r.userId, 'resume', toResumeDto(r));
    emitToUser(r.userId, 'resume.progress', { resumeId: r.seedKey || String(r._id), step: 'failed', state: 'failed', error: message });
  }
  logger.warn({ resumeId: job.data.resumeId, code: err?.code, err: err?.message }, 'Resume parsing failed');
}

export async function enqueueParse(resume) {
  const q = await getQueue(QUEUE);
  await q.add({ resumeId: String(resume._id) });
}

export async function startResumeWorker() {
  const q = await getQueue(QUEUE);
  q.process(processParse, { concurrency: 2, onFailed: onParseFailed });
  logger.info({ driver: q.driver }, 'Resume parsing worker started');
  return q;
}
