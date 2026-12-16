import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Resume, File } from '../../models/index.js';
import { storage } from '../../lib/storage.js';
import { TYPES, ALLOWED, detect } from '../../lib/uploads.js';
import { byPublicId } from '../../lib/ids.js';
import { audit } from '../../lib/audit.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { profilePatch, applyProfilePatch } from '../profiles/profiles.routes.js';
import { findApplication } from '../applications/applications.service.js';
import { findJob, sameCompany } from '../jobs/jobs.service.js';
import { toResumeDto, enqueueParse } from './resumes.service.js';
import { isBlind } from '../../lib/blind.js';

const router = Router();
const MAX_VERSIONS = 10;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
router.use(authenticate);

async function mine(req) {
  const r = await Resume.findOne({ ...byPublicId(req.params.id), userId: req.user._id });
  if (!r) throw notFound('Resume not found');
  return r;
}

router.get('/', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const list = await Resume.find({ userId: req.user._id }).sort({ version: -1 });
  res.json({ resumes: list.map((r) => toResumeDto(r)) });
}));

// Upload a new version: validated by content, stored privately, then parsed in the background.
router.post('/', authorize('profile.manage'), (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Resumes must be 5 MB or smaller.'));
  return next(err);
}), asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Attach your resume in the "file" field.');
  const kind = detect(req.file.buffer, ALLOWED.resume);
  if (!kind) throw badRequest('Upload a PDF or DOCX file.');
  const count = await Resume.countDocuments({ userId: req.user._id });
  if (count >= MAX_VERSIONS) throw badRequest(`You can keep up to ${MAX_VERSIONS} resume versions. Delete an old one first.`);
  const key = `resume/${req.user._id}/${randomUUID()}.${kind}`;
  await storage.put(key, req.file.buffer, TYPES[kind].mime);
  const name = req.file.originalname.replace(/[\\/]/g, '_').slice(0, 200) || `resume.${kind}`;
  const file = await File.create({ ownerId: req.user._id, purpose: 'resume', originalName: name, mimeType: TYPES[kind].mime, size: req.file.size, storageKey: key });
  const last = await Resume.findOne({ userId: req.user._id }).sort({ version: -1 });
  const resume = await Resume.create({ userId: req.user._id, fileId: file._id, name, size: req.file.size, version: (last?.version || 0) + 1, isDefault: count === 0 });
  await enqueueParse(resume);
  res.status(201).json({ resume: toResumeDto(resume) });
}));

router.get('/:id', authorize('profile.manage'), asyncHandler(async (req, res) => {
  res.json({ resume: toResumeDto(await mine(req), { full: true }) });
}));

router.post('/:id/reparse', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const r = await mine(req);
  if (!r.fileId) throw badRequest('This resume has no original file to parse.');
  if (['queued', 'parsing'].includes(r.status)) throw badRequest('This resume is already being parsed.');
  r.status = 'queued'; r.error = null; r.progress = { step: 'uploaded', at: new Date() };
  await r.save();
  await enqueueParse(r);
  res.json({ resume: toResumeDto(r) });
}));

router.patch('/:id/default', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const r = await mine(req);
  await Resume.updateMany({ userId: req.user._id }, { isDefault: false });
  r.isDefault = true;
  await r.save();
  res.json({ resume: toResumeDto(r) });
}));

router.delete('/:id', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const r = await mine(req);
  const file = r.fileId && await File.findById(r.fileId);
  if (file) { await storage.remove(file.storageKey); await file.deleteOne(); }
  await r.deleteOne();
  if (r.isDefault) {
    const next = await Resume.findOne({ userId: req.user._id }).sort({ version: -1 });
    if (next) { next.isDefault = true; await next.save(); }
  }
  res.status(204).end();
}));

router.get('/:id/file', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const r = await mine(req);
  const file = r.fileId && await File.findById(r.fileId);
  if (!file) throw notFound('The original file isn’t available for this resume (demo data).');
  res.json({ url: await storage.signedUrl(String(file._id), file.storageKey), expiresIn: 300, name: file.originalName });
}));

// The student confirms (and corrects) what the AI extracted; the chosen fields are written to their profile.
// What they changed is stored as corrections, which become evaluation data for the parser.
router.post('/:id/confirm', authorize('profile.manage'), validate({ body: profilePatch }), asyncHandler(async (req, res) => {
  const r = await mine(req);
  if (r.status !== 'parsed') throw badRequest('This resume hasn’t been parsed yet.');
  const result = await applyProfilePatch(req.user, req.body, req.id);
  r.corrections = { fields: Object.keys(req.body), submitted: req.body, at: new Date() };
  r.confirmedAt = new Date();
  await r.save();
  await audit(req, 'resume.confirm', { targetType: 'resume', targetId: r._id, target: r.name, meta: { fields: Object.keys(req.body) } });
  res.json({ ...result, resume: toResumeDto(r) });
}));

export default router;

// Recruiters: the resume an applicant applied with (their company's applications only). Mounted under /api/applications.
export const applicationResume = asyncHandler(async (req, res) => {
  const app = await findApplication(req.params.id);
  const job = await findJob(String(app.jobId));
  if (!sameCompany(req.user, job)) throw notFound('Application not found');
  const resume = (app.resumeId && await Resume.findById(app.resumeId))
    || await Resume.findOne({ userId: app.candidateId, name: app.resumeName })
    || await Resume.findOne({ userId: app.candidateId, isDefault: true });
  if (!resume) return res.json({ resume: null, url: null });
  const dto = toResumeDto(resume, { full: true });
  // Blind review: the original file and the parsed contact details show who the candidate is, so they're withheld.
  if (await isBlind(req.user)) {
    return res.json({ resume: { ...dto, name: 'Resume (hidden in blind review)', parsed: dto.parsed && { ...dto.parsed, contact: { name: null, email: null, phone: null, location: null, links: [] } } }, url: null, blind: true });
  }
  const file = resume.fileId && await File.findById(resume.fileId);
  res.json({ resume: dto, url: file ? await storage.signedUrl(String(file._id), file.storageKey) : null });
});
