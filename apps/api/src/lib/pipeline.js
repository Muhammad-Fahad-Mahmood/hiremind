// Pipeline templates: a company's own stage names (e.g. "Technical test") mapped onto HireMind's fixed stages,
// which keep driving the rules (allowed moves, what the student sees, notifications).
import { badRequest } from './errors.js';

export const CUSTOMIZABLE_BASES = ['Screening', 'Shortlisted', 'Interview', 'Offer'];
export const STANDARD = {
  id: 'standard', name: 'Standard',
  stages: [
    { key: 'applied', label: 'Applied', base: 'Applied' },
    { key: 'screening', label: 'Screening', base: 'Screening' },
    { key: 'shortlisted', label: 'Shortlisted', base: 'Shortlisted' },
    { key: 'interview', label: 'Interview', base: 'Interview' },
    { key: 'offer', label: 'Offer', base: 'Offer' },
    { key: 'hired', label: 'Hired', base: 'Hired' },
  ],
};
const FIXED = { applied: 'Applied', hired: 'Hired' };

export const templatesFor = (company) => [STANDARD, ...((company?.settings?.pipelineTemplates || []).map((t) => (t.toObject ? t.toObject() : t)))];

export function templateForJob(job, company) {
  const all = templatesFor(company);
  return all.find((t) => t.id === job?.pipelineTemplateId) || all.find((t) => t.id === company?.settings?.defaultTemplateId) || STANDARD;
}

// The template stage for an application: its sub-stage when set, otherwise the first stage with its base.
export function stageOf(template, app) {
  return template.stages.find((s) => s.key === app.subStage && s.base === app.stage) || template.stages.find((s) => s.base === app.stage) || null;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// Validates a template sent by the client: Applied first, Hired last, custom stages in between on allowed bases,
// in pipeline order (a later stage can't map to an earlier base).
export function normalizeTemplate(input, existingIds = []) {
  const name = String(input.name || '').trim();
  if (name.length < 2) throw badRequest('Give the pipeline a name.');
  const middle = (input.stages || []).filter((s) => !['Applied', 'Hired'].includes(s.base));
  if (!middle.length) throw badRequest('Add at least one stage between Applied and Hired.');
  if (middle.length > 10) throw badRequest('A pipeline can have up to 10 custom stages.');
  let lastBase = -1;
  const seen = new Set();
  const stages = middle.map((s) => {
    const label = String(s.label || '').trim();
    if (!label || label.length > 40) throw badRequest('Every stage needs a name (up to 40 characters).');
    const b = CUSTOMIZABLE_BASES.indexOf(s.base);
    if (b < 0) throw badRequest(`“${label}” must count as Screening, Shortlisted, Interview or Offer.`);
    if (b < lastBase) throw badRequest(`“${label}” comes after a later stage; order stages from Screening to Offer.`);
    lastBase = b;
    let key = s.key && !FIXED[s.key] ? slug(s.key) : slug(label);
    while (seen.has(key) || FIXED[key]) key = `${key}-2`;
    seen.add(key);
    return { key, label, base: s.base };
  });
  let id = input.id && input.id !== 'standard' ? slug(input.id) : slug(name);
  if (!input.id) while (existingIds.includes(id) || id === 'standard') id = `${id}-2`;
  return { id, name, stages: [STANDARD.stages[0], ...stages, STANDARD.stages.at(-1)] };
}
