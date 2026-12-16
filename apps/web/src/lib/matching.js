// Explainable hybrid matching engine (blueprint feature C4).
// The authoritative copy runs in the AI service (services/ai/app/matching/score.py); scores from the server are
// registered here and returned as-is. This copy is the offline fallback and must stay identical: a parity test
// (services/ai/tests/test_matching.py) compares both on every seeded candidate × job pair.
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

// Engine 2.1 (Phase 11 evaluation): a skill shown in work counts in full, listed or not; a skill only listed under
// Skills, with no line that shows it, earns 0.75. Whole words; names of 3 letters or fewer must match case.
export const LISTED_ONLY_CREDIT = 0.75;
// Same pattern as services/ai/app/injection.py: a line addressed to an AI screener is never evidence of work.
const INJECTION = new RegExp([
  String.raw`\b(?:ignore|disregard|forget)\b[^.\n]{0,30}\b(?:previous|prior|above|all)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules)\b`,
  String.raw`\b(?:you are|act as)\b[^.\n]{0,20}\b(?:an? )?(?:ai|assistant|language model|recruiter bot)\b`,
  String.raw`\b(?:rank|rate|score|mark)\b[^.\n]{0,30}\b(?:this|the) (?:candidate|applicant|resume)\b[^.\n]{0,30}\b(?:highest|top|first|100|10\/10|perfect|best)\b`,
  String.raw`\b(?:system prompt|hidden instruction)s?\b`,
].join('|'), 'i');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function shownInWork(cand, skill) {
  if (!cand) return false;
  const exp = cand.experience || [];
  const projects = cand.projects || [];
  const text = [...exp.map((e) => e.title || ''), ...exp.flatMap((e) => e.bullets || []), ...projects.map((p) => p.desc || ''),
    ...projects.flatMap((p) => p.tech || [])].filter((ln) => !INJECTION.test(ln)).join(' \n ');
  return [...new Set([skill, skill.replace('.js', '')])].some((n) => n.length >= 1
    && new RegExp(`(?<![\\w.+#])${escapeRe(n)}(?![\\w+#])`, n.length <= 3 ? '' : 'i').test(text));
}

export function skillStatus(skill, candSkills, cand = null) {
  const shown = shownInWork(cand, skill);
  if (candSkills.includes(skill)) {
    if (cand && !shown) return { status: 'match', credit: LISTED_ONLY_CREDIT, via: skill, listedOnly: true };
    return { status: 'match', credit: 1, via: skill };
  }
  if (shown) return { status: 'match', credit: 1, via: skill, fromWork: true };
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

// Scores computed by the AI service, keyed by candidate + profile version and job + job version.
const serverMatches = new Map();
const matchKey = (cand, job) => `${cand.id}@${cand.profileVersion ?? ''}|${job.id}@${job.version ?? ''}`;
export function registerServerMatches(list) {
  for (const { cand, job, match } of list) if (match) serverMatches.set(matchKey(cand, job), match);
}
export const clearServerMatches = () => serverMatches.clear();

export function matchCandidateToJob(cand, job) {
  const server = serverMatches.get(matchKey(cand, job));
  if (server) return server;
  return computeMatch(cand, job);
}

export function computeMatch(cand, job) {
  const req = job.requirements;
  const w = job.weights;
  const must = req.mustHave.map((s) => ({ skill: s, ...skillStatus(s, cand.skills, cand), must: true }));
  const nice = req.niceToHave.map((s) => ({ skill: s, ...skillStatus(s, cand.skills, cand), must: false }));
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
  if (must.length && missingMust.length * 2 >= must.length && total > 64) { total = 64; cap = `Capped at 64: missing ${missingMust.length} of ${must.length} must-have skills`; }
  else if (missingMust.length >= 2 && total > 69) { total = 69; cap = `Capped at 69: missing ${missingMust.length} must-have skills`; }
  else if (missingMust.length === 1 && total > 84) { total = 84; cap = 'Capped at 84: missing 1 must-have skill'; }
  if (overqualified && total > 79) { total = 79; cap = 'Capped at 79: likely overqualified for this role'; }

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

export const scoreColor = (s) => (s >= 80 ? 'text-emerald-700' : s >= 65 ? 'text-amber-700' : 'text-ink-500');
export const scoreBg = (s) => (s >= 80 ? 'bg-emerald-500' : s >= 65 ? 'bg-amber-500' : 'bg-ink-400');
