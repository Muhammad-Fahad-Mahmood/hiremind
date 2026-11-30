// Company-level recruitment analytics for Nexora (last 12 weeks, all jobs incl. closed ones).
export const weeklyApplications = [
  { week: 'Sep 8', applications: 38, avgMatch: 58, strong: 5 },
  { week: 'Sep 15', applications: 44, avgMatch: 57, strong: 6 },
  { week: 'Sep 22', applications: 41, avgMatch: 60, strong: 7 },
  { week: 'Sep 29', applications: 29, avgMatch: 59, strong: 4 },
  { week: 'Oct 6', applications: 33, avgMatch: 61, strong: 6 },
  { week: 'Oct 13', applications: 47, avgMatch: 62, strong: 9 },
  { week: 'Oct 20', applications: 52, avgMatch: 63, strong: 10 },
  { week: 'Oct 27', applications: 58, avgMatch: 64, strong: 12 },
  { week: 'Nov 3', applications: 64, avgMatch: 66, strong: 14 },
  { week: 'Nov 10', applications: 71, avgMatch: 65, strong: 15 },
  { week: 'Nov 17', applications: 66, avgMatch: 67, strong: 16 },
  { week: 'Nov 24', applications: 59, avgMatch: 68, strong: 15 },
];

export const funnel = [
  { stage: 'Applied', count: 602 },
  { stage: 'AI screened', count: 602 },
  { stage: 'Reviewed', count: 318 },
  { stage: 'Shortlisted', count: 96 },
  { stage: 'Interviewed', count: 41 },
  { stage: 'Offer', count: 9 },
  { stage: 'Hired', count: 7 },
];

export const timeToShortlist = [
  { month: 'Jun', beforeAI: 9.4, days: 9.4 },
  { month: 'Jul', beforeAI: 9.1, days: 8.8 },
  { month: 'Aug', beforeAI: 9.6, days: 5.2 },
  { month: 'Sep', beforeAI: 9.3, days: 3.9 },
  { month: 'Oct', beforeAI: 9.5, days: 3.1 },
  { month: 'Nov', beforeAI: 9.2, days: 2.6 },
];

export const sources = [
  { name: 'HireMind job board', value: 341 },
  { name: 'AI recommendations', value: 128 },
  { name: 'LinkedIn', value: 77 },
  { name: 'Referrals', value: 38 },
  { name: 'Talent pool rediscovery', value: 18 },
];

// How often recruiters agreed with the AI tier when they made a decision.
export const aiAgreement = { shortlistedFromStrong: 71, shortlistedFromPossible: 24, shortlistedFromWeak: 5, overridesThisMonth: 11 };

export const insights = [
  { tone: 'good', title: 'Time to shortlist fell from 9.2 to 2.6 days', body: 'Since AI ranking was turned on in August. Recruiters now review the Strong tier first and clear it within 2 days on average.' },
  { tone: 'warn', title: 'Senior DevOps pipeline is thin', body: 'Only 4 applicants in 40 days and 1 Strong match. 3 past candidates in the talent pool score above 75. Consider inviting them or widening to “Mid-senior”.' },
  { tone: 'info', title: 'Docker is the most common gap for the Backend role', body: '7 of 12 applicants lack Docker. If it can be learned on the job, moving it to nice-to-have would lift 4 candidates into the Possible tier.' },
  { tone: 'info', title: 'Applicant quality is rising', body: 'Average match score of new applicants rose from 58 to 68 over 12 weeks, mostly from AI-recommended applicants (avg 74).' },
];

export const fairness = [
  { group: 'Group A', applied: 214, shortlisted: 36, rate: 16.8 },
  { group: 'Group B', applied: 141, shortlisted: 22, rate: 15.6 },
  { group: 'Not disclosed', applied: 247, shortlisted: 38, rate: 15.4 },
];
