import { settings } from '../../lib/settings.js';
import { Job, Company } from '../../models/index.js';
import { publicId, byPublicId, isoDate } from '../../lib/ids.js';
import { notFound } from '../../lib/errors.js';
import { publicCompany } from '../companies/companies.routes.js';

// Shape matches the web app's job objects (prototype), so pages work unchanged when the module goes live.
export function toJobDto(job, company, extra = {}) {
  return {
    id: publicId(job), companyId: company ? publicId(company) : String(job.companyId), company: company ? publicCompany(company) : undefined,
    title: job.title, department: job.department || '', location: job.location || '', workMode: job.workMode, type: job.type, seniority: job.seniority || '',
    salary: { min: job.salary?.min ?? 0, max: job.salary?.max ?? 0, currency: job.salary?.currency || 'PKR' },
    posted: isoDate(job.postedAt), deadline: isoDate(job.deadline), status: job.status, openings: job.openings, views: job.views,
    hiringManager: job.hiringManager || '', recruiter: job.recruiter || '', summary: job.summary || '', responsibilities: job.responsibilities || [],
    focus: job.focus || [], requirements: {
      mustHave: job.requirements?.mustHave || [], niceToHave: job.requirements?.niceToHave || [], minYears: job.requirements?.minYears ?? 0,
      educationLevel: job.requirements?.educationLevel || '', educationFields: job.requirements?.educationFields || [],
    },
    weights: job.weights?.skills != null ? job.weights : settings().matching.weights,
    screening: job.screening || [], moderation: moderationDto(job), version: job.version, updatedAt: job.updatedAt, requirementsConfirmed: !!job.requirements?.confirmedAt, pipelineTemplateId: job.pipelineTemplateId || null, ...extra,
  };
}

// What a recruiter sees about moderation (risk signals are shown to admins only).
export const moderationDto = (job) => {
  const m = job.moderation || {};
  const status = m.companyHold ? 'suspended' : m.status || 'approved';
  const label = { approved: null, review: null, pending: 'Under review', hidden: 'Hidden: edit requested', removed: 'Removed by HireMind', suspended: 'Company suspended' }[status];
  return { status, label, note: ['hidden', 'removed'].includes(status) ? m.note || '' : '' };
};

export async function withCompanies(jobs, extra = () => ({})) {
  const companies = await Company.find({ _id: { $in: [...new Set(jobs.map((j) => String(j.companyId)))] } });
  const byId = new Map(companies.map((c) => [String(c._id), c]));
  return jobs.map((j) => toJobDto(j, byId.get(String(j.companyId)), extra(j)));
}

// A job a student may see: open (or one they already applied to — checked by the caller).
// Moderation: 'approved' and 'review' are public; held, hidden and removed jobs aren't, nor are a suspended company's.
export const PUBLIC_MODERATION = ['approved', 'review'];
export const publicJobFilter = () => ({ status: 'Open', 'moderation.status': { $in: [...PUBLIC_MODERATION, null] }, 'moderation.companyHold': { $ne: true } });
export const isPublic = (job) => job.status === 'Open' && PUBLIC_MODERATION.includes(job.moderation?.status || 'approved') && !job.moderation?.companyHold;

export async function findJob(id) {
  const job = await Job.findOne(byPublicId(id));
  if (!job) throw notFound('Job not found');
  return job;
}

export const sameCompany = (user, job) => user.companyId && String(user.companyId) === String(job.companyId);
