// Blind review: while a recruiter has it on, every candidate the API sends them is stripped of identity
// (name, contact details, links, photo, location), so no page can show it. Matching and evaluations are computed
// before redaction; evaluation text never contains the candidate's name.
import { Company } from '../models/index.js';
import { settings } from './settings.js';

export async function isBlind(user) {
  if (user?.role !== 'recruiter') return false;
  if (user.recruiterPrefs?.blind === true || user.recruiterPrefs?.blind === false) return user.recruiterPrefs.blind;
  const c = await Company.findById(user.companyId).select('settings.blindByDefault');
  return c?.settings?.blindByDefault ?? settings().features.blindDefault;
}

export const blindLabel = (id) => `Candidate ${String(id).slice(-3).toUpperCase()}`;

export function redactCandidate(c) {
  if (!c) return c;
  return { ...c, name: blindLabel(c.id), email: null, phone: null, avatar: null, location: 'Hidden (blind review)', links: {}, blind: true,
    summary: c.summary ? c.summary.replaceAll(c.name, 'The candidate') : c.summary };
}

// Application history entries written by the student carry their name, and so do most résumé file names.
export function redactApplication(a, candName) {
  if (!a) return a;
  return { ...a, resume: a.resume ? 'Resume (name hidden)' : a.resume, history: (a.history || []).map((h) => (candName && h.by === candName ? { ...h, by: 'Candidate' } : h)) };
}

// Applies blind review to a list response: { applications, candidates }.
export async function forViewer(user, { applications = [], candidates = [] }) {
  if (!(await isBlind(user))) return { applications, candidates, blind: false };
  const names = new Map(candidates.map((c) => [c.id, c.name]));
  return { applications: applications.map((a) => redactApplication(a, names.get(a.candidateId))), candidates: candidates.map(redactCandidate), blind: true };
}
