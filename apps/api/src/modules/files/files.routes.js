import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import { File } from '../../models/index.js';
import { storage } from '../../lib/storage.js';
import { can } from '../../lib/permissions.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { config } from '../../config.js';

const router = Router();
const MAX = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } });

const TYPES = {
  pdf: { mime: 'application/pdf', magic: (b) => b.subarray(0, 4).toString() === '%PDF' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  png: { mime: 'image/png', magic: (b) => b[0] === 0x89 && b.subarray(1, 4).toString() === 'PNG' },
  jpg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
};
const ALLOWED = { resume: ['pdf', 'docx'], 'verification-document': ['pdf', 'png', 'jpg'], avatar: ['png', 'jpg'], attachment: ['pdf', 'docx', 'png', 'jpg'] };

// Checks the real file content (magic bytes), not just the extension or the browser's claimed MIME type.
const detect = (buffer, allowed) => allowed.find((t) => TYPES[t].magic(buffer));

function canRead(user, file) {
  if (String(file.ownerId) === String(user._id)) return true;
  if (file.companyId && String(file.companyId) === String(user.companyId) && can(user, 'company.view')) return true;
  if (file.purpose === 'verification-document' && can(user, 'company.verify')) return true;
  return false; // resumes become readable by recruiters of jobs the student applied to in Phase 4
}

// Signed download link (local storage driver). No session needed: the signature and expiry are the permission.
router.get('/:id/download', validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }) }), asyncHandler(async (req, res) => {
  const file = await File.findById(req.params.id);
  if (!file || config.STORAGE_DRIVER !== 'local' || !storage.verifyLocalSignature(file.storageKey, req.query.exp, req.query.sig)) throw forbidden('This download link is invalid or has expired.');
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.originalName)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(await storage.read(file.storageKey));
}));

router.use(authenticate);

router.post('/', (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Files must be 5 MB or smaller.'));
  return next(err);
}), asyncHandler(async (req, res) => {
  const purpose = req.body.purpose;
  if (!ALLOWED[purpose]) throw badRequest('Unknown file purpose');
  if (!req.file) throw badRequest('Attach a file in the "file" field.');
  if (purpose === 'verification-document' && !can(req.user, 'company.manage')) throw forbidden();
  if (purpose === 'resume' && req.user.role !== 'student') throw forbidden();
  const kind = detect(req.file.buffer, ALLOWED[purpose]);
  if (!kind) throw badRequest(`Unsupported file. Allowed: ${ALLOWED[purpose].map((t) => t.toUpperCase()).join(', ')}.`);
  const key = `${purpose}/${req.user._id}/${randomUUID()}.${kind}`;
  await storage.put(key, req.file.buffer, TYPES[kind].mime);
  const file = await File.create({ ownerId: req.user._id, companyId: purpose === 'verification-document' ? req.user.companyId : null, purpose, originalName: req.file.originalname.slice(0, 200), mimeType: TYPES[kind].mime, size: req.file.size, storageKey: key });
  res.status(201).json({ file: { id: String(file._id), name: file.originalName, size: file.size, mimeType: file.mimeType, purpose } });
}));

router.get('/:id/url', validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }) }), asyncHandler(async (req, res) => {
  const file = await File.findById(req.params.id);
  if (!file) throw notFound('File not found');
  if (!canRead(req.user, file)) throw forbidden();
  res.json({ url: await storage.signedUrl(String(file._id), file.storageKey), expiresIn: 300 });
}));

router.delete('/:id', validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }) }), asyncHandler(async (req, res) => {
  const file = await File.findById(req.params.id);
  if (!file) throw notFound('File not found');
  if (String(file.ownerId) !== String(req.user._id)) throw forbidden();
  await storage.remove(file.storageKey);
  await file.deleteOne();
  res.status(204).end();
}));

export default router;
