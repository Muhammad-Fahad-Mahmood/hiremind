// Explainable hybrid matching engine (blueprint feature C4) — frontend simulation.
// The real system runs this in the Python AI service; the formula and outputs are the same,
// so every score in the prototype is computed from data, never hard-coded.
import { TODAY } from './format.js';

// Related-skill pairs earn partial credit (0.5). In production these come from the skill taxonomy (C3).
const RELATED = [
  ['JavaScript', 'TypeScript'], ['Express.js', 'NestJS'], ['Express.js', 'Fastify'], ['MongoDB', 'Firebase'],
  ['PostgreSQL', 'MySQL'], ['SQL', 'MySQL'], ['SQL', 'PostgreSQL'], ['Docker', 'Kubernetes'], ['AWS', 'Azure'],
  ['AWS', 'GCP'], ['Jest', 'Mocha'], ['React', 'Vue.js'], ['React', 'Next.js'], ['Redux', 'Zustand'], ['Django', 'Flask'],
  ['REST APIs', 'GraphQL'], ['CI/CD', 'GitHub Actions'], ['Selenium', 'Cypress'], ['Power BI', 'Tableau'],
  ['Microservices', 'Docker'], ['Python', 'Pandas'], ['Node.js', 'NestJS'],
];
const relatedTo = (a, b) => RELATED.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function skillStatus(skill, candSkills) {
  if (candSkills.includes(skill)) return { status: 'match', credit: 1, via: skill };
  const rel = candSkills.find((s) => relatedTo(s, skill));
  if (rel) return { status: 'related', credit: 0.5, via: rel };
  return { status: 'missing', credit: 0, via: null };
}

const monthsBetween = (start, end) => {
  const [sy, sm] = start.split('-').map(Number);
  const [ey, em] = (end || TODAY.slice(0, 7)).split('-').map(Number);
  return Math.max(0, (ey - sy) * 12 + (em - sm) + 1);
};

// Internships count at half weight.
export function yearsOfExperience(cand) {
  const months = cand.experience.reduce((sum, e) => {
    const m = monthsBetween(e.start, e.end);
    return sum + (/intern/i.test(e.title) ? m * 0.5 : m);
  }, 0);
  return Math.round((months / 12) * 10) / 10;
}

// Find where in the resume a skill is evidenced (experience bullet or project), for explainability.
export function findEvidence(cand, skill) {
  const needle = skill.toLowerCase().replace('.js', '');
  for (const e of cand.experience) {
    const b = e.bullets.find((x) => x.toLowerCase().includes(needle));
    if (b) return { where: `${e.title}, ${e.company}`, text: b };
  }
  for (const p of cand.projects || []) {
    if (p.tech.includes(skill) || p.desc.toLowerCase().includes(needle)) return { where: `Project: ${p.name}`, text: p.desc };
  }
  return { where: 'Skills section', text: 'Listed under skills; no supporting experience line found.' };
}

const EDU_RELATED = ['Computer Science', 'Software Engineering', 'Information Technology', 'Computer Engineering', 'Data Science'];

export function matchCandidateToJob(cand, job) {
  const req = job.requirements;
  const w = job.weights;
  const must = req.mustHave.map((s) => ({ skill: s, ...skillStatus(s, cand.skills), must: true }));
  const nice = req.niceToHave.map((s) => ({ skill: s, ...skillStatus(s, cand.skills), must: false }));
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b.credit, 0) / arr.length : 1);
  const skills = Math.round(100 * (0.7 * avg(must) + 0.3 * avg(nice)));

  // Semantic fit: stand-in for embedding cosine similarity between experience text and JD (focus-area overlap).
  const overlap = job.focus.filter((f) => cand.focus.includes(f)).length;
  const semantic = Math.round(Math.min(97, 48 + (46 * overlap) / Math.max(1, job.focus.length) + Math.min(cand.experience.length, 2) * 2));

  const years = yearsOfExperience(cand);
  const gap = req.minYears - years;
  let experience = gap <= 0 ? 100 : Math.max(10, Math.round(100 - 40 * gap));
  // Seniority fit: experienced candidates are a poor fit for internships / entry-level roles.
  let overqualified = false;
  if ((job.type === 'Internship' && years >= 1) || (job.seniority === 'Entry-level' && years >= 3)) { experience = 45; overqualified = true; }

  const ed = cand.education[0] || { degree: '', field: 'Not provided', school: '', end: '' };
  const education = req.educationFields.includes(ed.field) ? 100 : EDU_RELATED.includes(ed.field) ? 80 : 55;

  const locationOk = job.workMode === 'Remote' || cand.location === job.location || cand.relocate;
  const constraints = locationOk ? 100 : 45;

  const components = [
    { key: 'skills', label: 'Skill coverage', score: skills, weight: w.skills },
    { key: 'semantic', label: 'Semantic fit', score: semantic, weight: w.semantic },
    { key: 'experience', label: 'Experience', score: experience, weight: w.experience },
    { key: 'education', label: 'Education', score: education, weight: w.education },
    { key: 'constraints', label: 'Location & availability', score: constraints, weight: w.constraints },
  ];
  const totalW = components.reduce((a, c) => a + c.weight, 0);
  let total = Math.round(components.reduce((a, c) => a + c.score * c.weight, 0) / totalW);

  const missingMust = must.filter((m) => m.status === 'missing');
  let cap = null;
  if (missingMust.length >= 2 && total > 69) { total = 69; cap = `Capped at 69: missing ${missingMust.length} must-have skills`; }
  else if (missingMust.length === 1 && total > 84) { total = 84; cap = 'Capped at 84: missing 1 must-have skill'; }

  const tier = total >= 80 ? 'Strong' : total >= 65 ? 'Possible' : 'Weak';
  const skillRows = [...must, ...nice].map((s) => ({ ...s, evidence: s.status !== 'missing' ? findEvidence(cand, s.via) : null }));

  return {
    total, tier, cap, components, years, locationOk, overqualified,
    skills: skillRows,
    matched: skillRows.filter((s) => s.status === 'match').map((s) => s.skill),
    related: skillRows.filter((s) => s.status === 'related'),
    missing: skillRows.filter((s) => s.status === 'missing').map((s) => s.skill),
    missingMust: missingMust.map((m) => m.skill),
    education: ed,
  };
}

export const tierStyle = {
  Strong: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Possible: 'bg-amber-50 text-amber-700 ring-amber-200',
  Weak: 'bg-ink-100 text-ink-600 ring-ink-200',
};

export const scoreColor = (s) => (s >= 80 ? 'text-emerald-600' : s >= 65 ? 'text-amber-600' : 'text-ink-500');
export const scoreBg = (s) => (s >= 80 ? 'bg-emerald-500' : s >= 65 ? 'bg-amber-500' : 'bg-ink-400');
