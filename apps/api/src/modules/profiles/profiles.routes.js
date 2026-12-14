import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { StudentProfile, User, Application, Session, Demographic } from '../../models/index.js';
import { normalizeSkills } from '../../lib/skillsClient.js';
import { audit } from '../../lib/audit.js';
import { notFound, badRequest, forbidden } from '../../lib/errors.js';
import { publicUser } from '../auth/auth.service.js';
import { enqueueRescore } from '../matching/matching.service.js';

const router = Router();
router.use(authenticate);

// Shape matches the web app's candidate objects, so pages work unchanged when the module goes live.
export function toCandidate(profile, user) {
  return {
    id: user.seedKey || String(profile._id), profileId: String(profile._id), userId: String(user._id),
    name: user.name, email: user.email, phone: profile.phone || user.phone || '', location: profile.location || '', relocate: profile.relocate,
    talentPool: user.consent?.talentPool ?? false, source: 'Platform', headline: profile.headline || '', summary: profile.summary || '',
    focus: profile.focus || [], skills: profile.skills || [], education: profile.education || [], experience: profile.experience || [],
    projects: profile.projects || [], certifications: profile.certifications || [], links: profile.links || {}, expectedSalary: profile.expectedSalary,
    preferences: profile.preferences || {}, profileVersion: profile.profileVersion,
  };
}

const str = (max) => z.string().trim().max(max);
const experience = z.object({ title: str(120), company: str(120), location: str(120).optional().default(''), start: z.string().regex(/^\d{4}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional().default(null), bullets: z.array(str(400)).max(12).default([]) });
const education = z.object({ degree: str(40), field: str(120), school: str(160), start: str(10), end: str(10), cgpa: str(20).optional().default('') });
export const profilePatch = z.object({
  name: str(100).min(2).optional(), headline: str(160).optional(), summary: str(1200).optional(), location: str(100).optional(), phone: str(40).optional(),
  relocate: z.boolean().optional(), skills: z.array(str(60)).max(100).optional(), focus: z.array(str(40)).max(10).optional(),
  experience: z.array(experience).max(20).optional(), education: z.array(education).max(10).optional(),
  projects: z.array(z.object({ name: str(120), desc: str(600), tech: z.array(str(60)).max(15).default([]) })).max(20).optional(),
  certifications: z.array(z.object({ name: str(160), issuer: str(120), year: str(10) })).max(20).optional(),
  links: z.object({ portfolio: str(200).optional(), github: str(200).optional(), linkedin: str(200).optional() }).optional(),
  expectedSalary: z.number().int().min(0).max(10_000_000).optional(),
  preferences: z.object({ workModes: z.array(str(20)).max(3).optional(), cities: z.array(str(60)).max(10).optional(), minSalary: z.number().int().min(0).optional(),
    targetRoles: z.array(str(80)).max(10).optional(), availableFrom: str(80).optional() }).optional(),
}).strict();

router.get('/profile', authorize('profile.manage'), asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ userId: req.user._id });
  if (!profile) throw notFound('Profile not found');
  res.json({ profile: toCandidate(profile, req.user) });
}));

// Applies a validated profile patch (used by PATCH /me/profile and by confirming a parsed resume).
export async function applyProfilePatch(user, body, requestId) {
  const profile = await StudentProfile.findOne({ userId: user._id });
  if (!profile) throw notFound('Profile not found');
  const { name, ...rest } = body;
  let normalization = null;
  if (rest.skills) {
    normalization = await normalizeSkills(rest.skills, requestId);
    rest.skills = normalization.skills;
  }
  Object.assign(profile, rest);
  profile.profileVersion += 1; // invalidates cached match scores (Phase 5)
  await profile.save();
  if (name && name !== user.name) { user.name = name; await user.save(); }
  await enqueueRescore({ userId: String(user._id) });
  return { profile: toCandidate(profile, user), normalization: normalization && { available: normalization.available, results: normalization.results } };
}

router.patch('/profile', authorize('profile.manage'), validate({ body: profilePatch }), asyncHandler(async (req, res) => {
  res.json(await applyProfilePatch(req.user, req.body, req.id));
}));

router.patch('/settings', validate({ body: z.object({
  name: str(100).min(2).optional(), phone: str(40).optional(),
  consent: z.object({ talentPool: z.boolean().optional(), aiProcessing: z.boolean().optional(), demographics: z.boolean().optional() }).optional(),
  notificationPrefs: z.object({ status: z.boolean(), interviews: z.boolean(), recommendations: z.boolean(), digest: z.boolean(), marketing: z.boolean() }).partial().optional(),
}).strict() }), asyncHandler(async (req, res) => {
  const { consent, notificationPrefs, ...basic } = req.body;
  Object.assign(req.user, basic);
  if (consent) {
    req.user.consent = { ...req.user.consent.toObject(), ...consent };
    if (consent.demographics === false) await Demographic.deleteOne({ userId: req.user._id }); // withdrawing consent deletes the data
    await audit(req, 'privacy.consent_change', { targetType: 'user', targetId: req.user._id, meta: consent });
  }
  if (notificationPrefs) req.user.notificationPrefs = { ...req.user.notificationPrefs.toObject(), ...notificationPrefs };
  await req.user.save();
  res.json({ user: publicUser(req.user) });
}));

// Optional diversity data (A5): only with consent, stored apart from the profile, used only in aggregate fairness reports.
const demoBody = z.object({ gender: z.enum(['Woman', 'Man', 'Non-binary', 'Prefer not to say']), disability: z.enum(['Yes', 'No', 'Prefer not to say']), firstGeneration: z.enum(['Yes', 'No', 'Prefer not to say']) }).partial().strict();
const demoDto = (d) => ({ gender: d?.gender || 'Prefer not to say', disability: d?.disability || 'Prefer not to say', firstGeneration: d?.firstGeneration || 'Prefer not to say' });
router.get('/demographics', asyncHandler(async (req, res) => {
  res.json({ consent: !!req.user.consent?.demographics, demographics: req.user.consent?.demographics ? demoDto(await Demographic.findOne({ userId: req.user._id }).lean()) : null });
}));
router.put('/demographics', validate({ body: demoBody }), asyncHandler(async (req, res) => {
  if (req.user.role !== 'student') throw forbidden('Only students can share diversity data.');
  if (!req.user.consent?.demographics) throw badRequest('Turn on “Share optional diversity data” first.');
  const d = await Demographic.findOneAndUpdate({ userId: req.user._id }, { $set: req.body }, { upsert: true, new: true }).lean();
  res.json({ consent: true, demographics: demoDto(d) });
}));

// Data export (blueprint privacy rights): everything we hold about the user, as JSON.
router.get('/export', asyncHandler(async (req, res) => {
  const [profile, applications, demographics] = await Promise.all([StudentProfile.findOne({ userId: req.user._id }).lean(), Application.find({ candidateId: req.user._id }).lean(), Demographic.findOne({ userId: req.user._id }).select('-_id gender disability firstGeneration').lean()]);
  await audit(req, 'privacy.export', { targetType: 'user', targetId: req.user._id });
  res.setHeader('Content-Disposition', 'attachment; filename="hiremind-my-data.json"');
  res.json({ exportedAt: new Date(), user: publicUser(req.user), profile, applications, ...(demographics ? { demographics } : {}) });
}));

// Account deletion request: the account is disabled now; data is erased by the retention job within 30 days (Phase 12).
router.delete('/', validate({ body: z.object({ confirm: z.literal('DELETE') }) }), asyncHandler(async (req, res) => {
  if (req.user.role === 'admin') throw badRequest('Admin accounts cannot be deleted here.');
  req.user.status = 'deleted'; req.user.deletionRequestedAt = new Date();
  await req.user.save();
  await Session.updateMany({ userId: req.user._id, revokedAt: null }, { revokedAt: new Date() });
  await Demographic.deleteOne({ userId: req.user._id }); // diversity data goes at once, not after 30 days
  await audit(req, 'privacy.delete_request', { targetType: 'user', targetId: req.user._id });
  res.status(202).json({ message: 'Your account is closed and your data will be deleted within 30 days.' });
}));

export { User };
export default router;
