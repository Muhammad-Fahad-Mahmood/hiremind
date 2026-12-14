// AI resume analysis (C6) and resume improvement (A4) output for the logged-in student.
// Section scores come from the deterministic rubric; the suggestion text is what the LLM writes
// for the weakest rubric items only.
export const resumes = [
  { id: 'res-3', name: 'Ayesha_Khan_Backend_2026.pdf', version: 3, uploaded: '2026-11-18', size: '182 KB', pages: 1, isDefault: true, status: 'Parsed', overall: 78, ats: 84 },
  { id: 'res-2', name: 'Ayesha_Khan_Resume_v2.pdf', version: 2, uploaded: '2026-07-02', size: '205 KB', pages: 2, isDefault: false, status: 'Parsed', overall: 71, ats: 76 },
  { id: 'res-1', name: 'Ayesha_Khan_CV.docx', version: 1, uploaded: '2026-03-14', size: '96 KB', pages: 2, isDefault: false, status: 'Parsed', overall: 58, ats: 62 },
];

export const scoreHistory = [
  { version: 'v1 · Mar', overall: 58, ats: 62 },
  { version: 'v2 · Jul', overall: 71, ats: 76 },
  { version: 'v3 · Nov', overall: 78, ats: 84 },
];

export const resumeReport = {
  resumeId: 'res-3',
  overall: 78,
  ats: 84,
  readability: 'Clear, 1 page, 412 words',
  parsedFields: 31,
  parseConfidence: 0.94,
  summaryLine: 'Strong technical core with quantified backend work. Biggest gains available: a sharper summary, Docker/testing evidence, and grouping skills by category.',
  sections: [
    { key: 'contact', name: 'Contact & links', score: 95, status: 'good', checks: [
      { ok: true, text: 'Email, phone and city present' },
      { ok: true, text: 'Portfolio and GitHub links are clickable text, not icons' },
      { ok: false, text: 'No LinkedIn URL', severity: 'low', fix: 'Add your LinkedIn URL; 70% of recruiters on the platform open it before shortlisting.' },
    ] },
    { key: 'summary', name: 'Professional summary', score: 64, status: 'warn', checks: [
      { ok: true, text: 'Summary present and under 60 words' },
      { ok: false, text: 'Generic phrasing (“comfortable across the MERN stack”)', severity: 'medium', fix: 'Lead with your specialization and one measurable result. See the rewrite options in AI Resume Improvement.' },
      { ok: false, text: 'No target role stated', severity: 'medium', fix: 'Name the role you want, e.g. “Backend Engineer (Node.js)”, so the summary matches job titles.' },
    ] },
    { key: 'experience', name: 'Experience', score: 82, status: 'good', checks: [
      { ok: true, text: '4 of 5 bullets start with an action verb' },
      { ok: true, text: '2 of 5 bullets include a number (14 APIs, 9s → 2s)' },
      { ok: false, text: '“Worked on React dashboard components” is vague', severity: 'medium', fix: 'Say what you built and the result: which dashboard, for whom, what changed.' },
      { ok: true, text: 'Dates consistent (MMM YYYY) with no unexplained gaps' },
    ] },
    { key: 'projects', name: 'Projects', score: 80, status: 'good', checks: [
      { ok: true, text: 'FYP shows real usage (600+ students)' },
      { ok: false, text: 'No repository or demo link on projects', severity: 'low', fix: 'Add a GitHub link for CampusConnect.' },
    ] },
    { key: 'skills', name: 'Skills', score: 70, status: 'warn', checks: [
      { ok: true, text: '11 skills detected and mapped to the skill taxonomy' },
      { ok: false, text: 'Skills are a single flat list', severity: 'low', fix: 'Group as Languages · Backend · Databases · Tools so both ATS parsers and people scan them faster.' },
      { ok: false, text: 'Docker, Jest and AWS are in high demand for your target roles but missing', severity: 'high', fix: 'If you have used them, add them with a line of evidence. If not, see your Career Assistant learning plan.' },
    ] },
    { key: 'education', name: 'Education', score: 90, status: 'good', checks: [
      { ok: true, text: 'Degree, institution, dates and CGPA present' },
      { ok: true, text: 'Relevant field (Computer Science)' },
    ] },
    { key: 'formatting', name: 'Formatting & ATS parsing', score: 86, status: 'good', checks: [
      { ok: true, text: 'Single-column layout parsed in the right order' },
      { ok: true, text: 'Standard section headings detected' },
      { ok: true, text: 'No text inside images or tables' },
      { ok: false, text: 'Two different bullet symbols used', severity: 'low', fix: 'Use one bullet style throughout.' },
    ] },
  ],
};

export const summaryRewrites = [
  { tone: 'Backend-focused', text: 'Backend engineer with 1.5 years building Node.js and Express.js APIs for a logistics platform serving 40+ fleet operators. Designed MongoDB aggregation pipelines that cut report time from 9s to 2s. Looking for a Backend Engineer role on high-traffic systems.' },
  { tone: 'Full-stack', text: 'Full stack MERN engineer who ships end to end: 14 production REST APIs, React dashboards and a final-year project used by 600+ students. Strongest in Node.js and MongoDB performance; growing in Docker and cloud deployment.' },
  { tone: 'Concise', text: 'Node.js backend engineer · 1.5 years · 14 production APIs · MongoDB performance tuning (9s → 2s reports) · MERN full-stack projects.' },
];

export const bulletRewrites = [
  {
    section: 'Associate Software Engineer, Softbridge Solutions',
    before: 'Worked on React dashboard components and reviewed pull requests in Git with a team of 6',
    after: 'Built [number] React components for the dispatcher dashboard, including a live shipment table used by [number] operators daily; reviewed 10+ pull requests a week for a 6-person team',
    why: 'Replaces “worked on” with what you built and who used it. Fill the [number] placeholders with real figures; the AI does not invent metrics.',
  },
  {
    section: 'Associate Software Engineer, Softbridge Solutions',
    before: 'Built and maintained 14 REST APIs in Node.js and Express.js for a logistics dispatch platform used by 40+ fleet operators',
    after: 'Built and maintained 14 REST APIs in Node.js/Express.js for a dispatch platform used by 40+ fleet operators, handling [number] requests/day with [p95 latency]',
    why: 'Already strong. Adding scale (traffic or latency) makes it stand out for backend roles.',
  },
  {
    section: 'Backend Intern, Codexa Labs',
    before: 'Tested API endpoints with Postman and documented them',
    after: 'Wrote and documented Postman test collections for [number] API endpoints, catching [number] bugs before release',
    why: 'Shows outcome of testing rather than the activity.',
  },
];
