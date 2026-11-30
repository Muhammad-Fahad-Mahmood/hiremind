// Simulates the AI evaluation summaries (C5) and interview kits (A1).
// In production an LLM writes these from the structured match evidence and must cite it;
// here they are composed from the same evidence so the content stays faithful to the data.
import { matchCandidateToJob, findEvidence } from './matching.js';

const list = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} and ${arr.at(-1)}`);

export function evaluate(cand, job) {
  const m = matchCandidateToJob(cand, job);
  const cur = cand.experience[0] || { title: 'No work experience listed', company: 'no employer yet', start: '', end: null };
  const strengths = [];
  const mustMatched = m.skills.filter((s) => s.must && s.status === 'match');
  if (mustMatched.length) {
    const ev = findEvidence(cand, mustMatched[0].skill);
    strengths.push({ text: `Covers ${mustMatched.length} of ${job.requirements.mustHave.length} must-have skills (${list(mustMatched.map((s) => s.skill).slice(0, 4))}).`, cite: ev.text });
  }
  const firstCite = strengths[0]?.cite;
  const quantified = cand.experience.flatMap((e) => e.bullets).find((b) => /\d/.test(b) && b !== firstCite) || cand.experience.flatMap((e) => e.bullets).find((b) => /\d/.test(b));
  if (quantified) strengths.push({ text: 'Shows measurable impact in recent work.', cite: quantified });
  if (m.years >= job.requirements.minYears) strengths.push({ text: `${m.years} years of relevant experience against a ${job.requirements.minYears}-year minimum.`, cite: cur.start ? `${cur.title}, ${cur.company} (${cur.start.slice(0, 4)}–${cur.end ? cur.end.slice(0, 4) : 'present'})` : 'Computed from employment dates' });
  const niceMatched = m.skills.filter((s) => !s.must && s.status === 'match');
  if (niceMatched.length >= 2) strengths.push({ text: `Brings nice-to-have skills: ${list(niceMatched.map((s) => s.skill))}.`, cite: findEvidence(cand, niceMatched[0].skill).text });
  if (cand.certifications.length) strengths.push({ text: `Holds ${cand.certifications[0].name}.`, cite: `${cand.certifications[0].issuer}, ${cand.certifications[0].year}` });

  const weaknesses = [];
  if (m.missingMust.length) weaknesses.push({ text: `Missing must-have: ${list(m.missingMust)}.`, cite: 'Not found in skills, experience or projects.' });
  m.related.filter((r) => r.must).forEach((r) => weaknesses.push({ text: `${r.skill} not listed; has related ${r.via} (partial credit).`, cite: `Skills section: ${r.via}` }));
  const niceMissing = m.skills.filter((s) => !s.must && s.status === 'missing').map((s) => s.skill);
  if (niceMissing.length) weaknesses.push({ text: `No evidence of ${list(niceMissing.slice(0, 3))} (nice-to-have).`, cite: 'Not found in resume.' });
  if (m.years < job.requirements.minYears) weaknesses.push({ text: `Experience is ${m.years} years, below the ${job.requirements.minYears}-year minimum.`, cite: 'Computed from employment dates.' });
  if (!m.locationOk) weaknesses.push({ text: `Based in ${cand.location} and not open to relocation; role is ${job.workMode} in ${job.location}.`, cite: 'Candidate preferences' });

  const recommendation =
    m.tier === 'Strong' ? { label: 'Recommend: move to Shortlist', tone: 'good', reason: 'High coverage of must-have skills with evidence in recent work.' }
    : m.tier === 'Possible' ? { label: 'Consider: phone screen first', tone: 'warn', reason: m.missingMust.length ? `Verify ${list(m.missingMust)} in a short screen before shortlisting.` : 'Solid fit with some gaps worth probing.' }
    : { label: 'Low fit for this role', tone: 'muted', reason: m.missingMust.length >= 2 ? `Missing ${m.missingMust.length} must-have skills.` : 'Profile is aimed at a different specialization.' };

  const role = cand.headline.split('·')[0].trim().toLowerCase();
  const summary = `${cand.name.split(' ')[0]} is ${/^[aeiou]/.test(role) ? 'an' : 'a'} ${role} with ${m.years} years of experience, most recently at ${cur.company}. `
    + (mustMatched.length ? `The resume shows hands-on work with ${list(mustMatched.map((s) => s.skill).slice(0, 3))}${quantified ? ', including quantified results' : ''}. ` : '')
    + (m.missingMust.length ? `The main gap for this role is ${list(m.missingMust)}, which does not appear anywhere in the resume.` : 'All must-have skills are covered; the remaining questions are depth and seniority.');

  return { match: m, strengths: strengths.slice(0, 4), weaknesses: weaknesses.slice(0, 4), recommendation, summary };
}

export function interviewKit(cand, job) {
  const m = matchCandidateToJob(cand, job);
  const cur = cand.experience[0] || { title: 'No work experience listed', company: 'no employer yet', start: '', end: null };
  const technical = [];
  m.missingMust.forEach((s) => technical.push({ q: `${s} is a core requirement but isn't on your resume. How would you approach learning it in your first month, and have you used anything similar?`, why: `Gap: ${s} (must-have)`, rubric: 'Strong: names a concrete related experience and a realistic plan. Weak: generic answer.' }));
  m.skills.filter((s) => s.must && s.status === 'match').slice(0, 3).forEach((s) => {
    const ev = findEvidence(cand, s.skill);
    technical.push({ q: ev.where === 'Skills section' ? `Describe a production problem you solved using ${s.skill}.` : `Your resume says: “${ev.text}”. Walk me through the design decisions and what you would do differently.`, why: `Verify depth: ${s.skill}`, rubric: 'Strong: explains trade-offs, numbers and their own role. Weak: describes only the team’s work.' });
  });
  if (job.id === 'job-101') technical.push({ q: 'Design an endpoint that returns the live location of 5,000 delivery riders every 10 seconds. Where would you cache, and how would you model it in MongoDB?', why: 'Role scenario: dispatch platform', rubric: 'Strong: discusses caching (e.g. Redis), indexing, payload size and rate limits.' });
  const behavioral = [
    { q: `Tell me about a time a deadline at ${cur.company} slipped. What did you do?`, why: 'Ownership', rubric: 'Strong: specific situation, own actions, outcome.' },
    { q: 'Describe a code review comment you disagreed with. How was it resolved?', why: 'Collaboration', rubric: 'Strong: respectful disagreement backed by evidence.' },
    { q: 'What is something you learned in the last six months without being asked to?', why: 'Learning agility', rubric: 'Strong: concrete topic and how it was applied.' },
  ];
  return { technical: technical.slice(0, 6), behavioral };
}
