// Demo data for the database seed (npm run seed). It started as the prototype's mock data set; the web app no longer
// contains any of it (Phase 10). Applications, interviews, notes, notifications, messages and team.
export const STAGES = ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Hired'];
export const studentStatus = { Applied: 'Applied', Screening: 'Under review', Shortlisted: 'Shortlisted', Interview: 'Interview', Offer: 'Offer', Hired: 'Hired', Rejected: 'Not selected' };
export const REJECTION_REASONS = ['Skills mismatch', 'Insufficient experience', 'Location / work mode', 'Salary expectations', 'Position filled', 'Candidate withdrew', 'Other'];

const app = (id, jobId, candidateId, stage, appliedAt, extra = {}) => ({ id, jobId, candidateId, stage, appliedAt, source: 'Platform', resume: 'Latest', updatedAt: appliedAt, ...extra });

export const applications = [
  // job-101 · Software Engineer – Backend (Nexora)
  app('app-1001', 'job-101', 'cand-002', 'Offer', '2026-11-06', { updatedAt: '2026-11-28', source: 'Referral' }),
  app('app-1002', 'job-101', 'cand-003', 'Interview', '2026-11-08', { updatedAt: '2026-11-26' }),
  app('app-1003', 'job-101', 'cand-004', 'Shortlisted', '2026-11-10', { updatedAt: '2026-11-22', source: 'LinkedIn' }),
  app('app-1004', 'job-101', 'cand-001', 'Screening', '2026-11-21', { updatedAt: '2026-11-24', resume: 'Ayesha_Khan_Backend_2026.pdf' }),
  app('app-1005', 'job-101', 'cand-005', 'Shortlisted', '2026-11-12', { updatedAt: '2026-11-20' }),
  app('app-1006', 'job-101', 'cand-006', 'Applied', '2026-11-25'),
  app('app-1007', 'job-101', 'cand-007', 'Rejected', '2026-11-09', { updatedAt: '2026-11-13', rejectionReason: 'Skills mismatch' }),
  app('app-1008', 'job-101', 'cand-008', 'Applied', '2026-11-27', { source: 'LinkedIn' }),
  app('app-1009', 'job-101', 'cand-009', 'Applied', '2026-11-28'),
  app('app-1010', 'job-101', 'cand-010', 'Applied', '2026-11-29'),
  app('app-1011', 'job-101', 'cand-011', 'Screening', '2026-11-15', { updatedAt: '2026-11-18', source: 'LinkedIn' }),
  app('app-1012', 'job-101', 'cand-012', 'Rejected', '2026-11-11', { updatedAt: '2026-11-14', rejectionReason: 'Skills mismatch' }),
  // job-102 · Frontend Engineer
  app('app-1021', 'job-102', 'cand-015', 'Interview', '2026-11-13', { updatedAt: '2026-11-25', source: 'Referral' }),
  app('app-1022', 'job-102', 'cand-009', 'Shortlisted', '2026-11-14', { updatedAt: '2026-11-21' }),
  app('app-1023', 'job-102', 'cand-004', 'Applied', '2026-11-26', { source: 'LinkedIn' }),
  // job-103 · Senior DevOps
  app('app-1031', 'job-103', 'cand-013', 'Interview', '2026-10-24', { updatedAt: '2026-11-20', source: 'Referral' }),
  app('app-1032', 'job-103', 'cand-002', 'Applied', '2026-11-19'),
  app('app-1033', 'job-103', 'cand-008', 'Screening', '2026-11-02', { updatedAt: '2026-11-10' }),
  app('app-1034', 'job-103', 'cand-011', 'Rejected', '2026-10-30', { updatedAt: '2026-11-04', rejectionReason: 'Skills mismatch' }),
  // job-105 · QA (closed)
  app('app-1051', 'job-105', 'cand-012', 'Hired', '2026-08-22', { updatedAt: '2026-09-28' }),
  // Ayesha's applications at other companies (student view only)
  app('app-2001', 'job-201', 'cand-001', 'Interview', '2026-11-19', { updatedAt: '2026-11-27', resume: 'Ayesha_Khan_Backend_2026.pdf' }),
  app('app-2002', 'job-203', 'cand-001', 'Rejected', '2026-10-30', { updatedAt: '2026-11-12', rejectionReason: 'Skills mismatch', resume: 'Ayesha_Khan_Resume_v2.pdf' }),
  app('app-2003', 'job-204', 'cand-001', 'Applied', '2026-11-26', { resume: 'Ayesha_Khan_Backend_2026.pdf' }),
];

export const interviews = [
  { id: 'int-1', applicationId: 'app-1002', date: '2026-12-03', time: '11:00', duration: 60, type: 'Technical', mode: 'Google Meet', link: 'meet.example.com/nxr-zab-301', interviewers: ['Faisal Rehman', 'Bilal Ahmed'], status: 'Scheduled' },
  { id: 'int-2', applicationId: 'app-1021', date: '2026-12-02', time: '15:00', duration: 45, type: 'Technical', mode: 'On-site · Nexora HQ, Gulberg', interviewers: ['Faisal Rehman'], status: 'Scheduled' },
  { id: 'int-3', applicationId: 'app-1031', date: '2026-12-01', time: '12:00', duration: 60, type: 'System design', mode: 'Google Meet', link: 'meet.example.com/nxr-ahm-118', interviewers: ['Imran Shah', 'Talha Butt'], status: 'Scheduled' },
  {
    id: 'int-4', applicationId: 'app-1001', date: '2026-11-24', time: '14:00', duration: 60, type: 'Technical', mode: 'On-site · Nexora HQ, Gulberg', interviewers: ['Faisal Rehman', 'Talha Butt'], status: 'Completed',
    scorecards: [
      { by: 'Faisal Rehman', recommendation: 'Strong yes', ratings: { 'Node.js depth': 5, 'System design': 4, 'Communication': 4, 'Testing': 5 }, notes: 'Explained the order-service split clearly, including how they handled distributed transactions. Strong testing habits.' },
      { by: 'Talha Butt', recommendation: 'Yes', ratings: { 'Node.js depth': 4, 'System design': 4, 'Communication': 4, 'Testing': 4 }, notes: 'Good Redis caching answer. Slightly vague on MongoDB indexing trade-offs.' },
    ],
  },
  { id: 'int-5', applicationId: 'app-2001', date: '2026-12-04', time: '14:00', duration: 60, type: 'Technical', mode: 'Zoom', link: 'zoom.example.com/j/88213', interviewers: ['Rehan Sheikh'], status: 'Scheduled' },
];

export const notes = {
  'app-1002': [
    { by: 'Bilal Ahmed', at: '2026-11-22', text: 'Phone screen done. Happy to relocate to Lahore by February. Salary expectation PKR 300k fits the band.' },
    { by: 'Faisal Rehman', at: '2026-11-24', text: '@Bilal GraphQL experience is a plus for the partner API work. Let’s do technical round next week.' },
  ],
  'app-1004': [{ by: 'Bilal Ahmed', at: '2026-11-24', text: 'Good Mongo aggregation work. Docker is the gap — ask in screen whether she has used it on side projects.' }],
  'app-1001': [{ by: 'Bilal Ahmed', at: '2026-11-28', text: 'Offer approved by Faisal at PKR 335k. Sending offer letter Monday.' }],
};

export const notifications = {
  student: [
    { id: 'ns1', at: '2026-11-27', type: 'interview', title: 'Interview invitation from Cloudline Systems', body: 'Technical interview for Full Stack Developer (MERN) on Dec 4 at 2:00 PM.', read: false, to: '/student/interviews' },
    { id: 'ns2', at: '2026-11-24', type: 'status', title: 'Your application is under review', body: 'Nexora Technologies moved your Software Engineer – Backend application to review.', read: false, to: '/student/applications' },
    { id: 'ns3', at: '2026-11-23', type: 'ai', title: '5 new jobs match your profile', body: 'Including Node.js Developer at Cloudline Systems (fit 62%).', read: false, to: '/student/jobs' },
    { id: 'ns4', at: '2026-11-18', type: 'ai', title: 'Resume analysis ready', body: 'Ayesha_Khan_Backend_2026.pdf scored 78 (+7 from your previous version).', read: true, to: '/student/resume-analysis' },
    { id: 'ns5', at: '2026-11-12', type: 'status', title: 'Update from Finlytic', body: 'Your application for Backend Developer (Python/Django) was not selected.', read: true, to: '/student/applications' },
  ],
  recruiter: [
    { id: 'nr1', at: '2026-11-29', type: 'ai', title: '3 new applicants ranked for Backend role', body: 'AI screening complete for Software Engineer – Backend. 0 Strong, 1 Possible, 2 Weak.', read: false, to: '/recruiter/jobs/job-101' },
    { id: 'nr2', at: '2026-11-28', type: 'status', title: 'Offer approved for Hamza Siddiqui', body: 'Faisal Rehman approved the offer at PKR 335k.', read: false, to: '/recruiter/candidates/app-1001' },
    { id: 'nr3', at: '2026-11-26', type: 'interview', title: 'Zainab Ali confirmed her interview', body: 'Technical interview on Dec 3, 11:00 AM.', read: false, to: '/recruiter/interviews' },
    { id: 'nr4', at: '2026-11-25', type: 'deadline', title: 'Senior DevOps Engineer closes in 5 days', body: '4 applicants so far; 1 in interview.', read: true, to: '/recruiter/jobs/job-103' },
  ],
  admin: [
    { id: 'na1', at: '2026-11-29', type: 'risk', title: '6 job posts flagged as high risk', body: 'All from Brightpath Careers Intl — upfront fee language detected.', read: false, to: '/admin/moderation' },
    { id: 'na2', at: '2026-11-29', type: 'verify', title: '3 companies awaiting verification', body: 'Oldest request: Saffron Digital (4 days).', read: false, to: '/admin/companies' },
    { id: 'na3', at: '2026-11-28', type: 'ticket', title: 'Spike in “resume parsing” tickets', body: '9 tickets in 48h, mostly two-column PDF layouts.', read: false, to: '/admin/support' },
  ],
};

export const team = [
  { id: 'u-r1', name: 'Bilal Ahmed', email: 'bilal.ahmed@nexora.example.com', role: 'Company Owner', title: 'Talent Acquisition Lead', jobs: 5, lastActive: 'Now' },
  { id: 'u-r2', name: 'Mehwish Anwar', email: 'mehwish.anwar@nexora.example.com', role: 'Recruiter', title: 'Senior Recruiter', jobs: 2, lastActive: '2 h ago' },
  { id: 'u-r3', name: 'Faisal Rehman', email: 'faisal.rehman@nexora.example.com', role: 'Hiring Manager', title: 'Engineering Manager', jobs: 3, lastActive: '1 h ago' },
  { id: 'u-r4', name: 'Imran Shah', email: 'imran.shah@nexora.example.com', role: 'Hiring Manager', title: 'Head of Platform', jobs: 1, lastActive: 'Yesterday' },
  { id: 'u-r5', name: 'Nadia Hussain', email: 'nadia.hussain@nexora.example.com', role: 'Hiring Manager', title: 'Operations Director', jobs: 1, lastActive: '3 days ago' },
  { id: 'u-r6', name: 'Talha Butt', email: 'talha.butt@nexora.example.com', role: 'Interviewer', title: 'Senior Software Engineer', jobs: 0, lastActive: 'Today' },
];

export const messageThreads = [
  { id: 'th-1', candidateId: 'cand-003', subject: 'Technical interview – Dec 3', unread: true, messages: [
    { from: 'Bilal Ahmed', at: '2026-11-25 10:12', text: 'Hi Zainab, we’d like to invite you to a technical interview on Dec 3 at 11:00 AM over Google Meet. Does that work?' },
    { from: 'Zainab Ali', at: '2026-11-26 09:40', text: 'Hi Bilal, yes that works. Thank you! Should I prepare anything specific?' },
  ] },
  { id: 'th-2', candidateId: 'cand-002', subject: 'Offer – Software Engineer, Backend', unread: false, messages: [
    { from: 'Bilal Ahmed', at: '2026-11-28 16:05', text: 'Hi Hamza, great news — we’re preparing an offer. I’ll share the letter on Monday.' },
    { from: 'Hamza Siddiqui', at: '2026-11-28 18:22', text: 'That’s great to hear, thank you Bilal. Looking forward to it.' },
  ] },
  { id: 'th-3', candidateId: 'cand-001', subject: 'Your application – Backend Engineer', unread: false, messages: [
    { from: 'Bilal Ahmed', at: '2026-11-24 12:30', text: 'Hi Ayesha, thanks for applying. We’re reviewing your profile and will be in touch about a short screening call.' },
  ] },
];

export const emailTemplates = [
  { id: 'tpl-1', name: 'Interview invitation', subject: 'Interview for {{job_title}} at {{company}}', body: 'Hi {{first_name}},\n\nThank you for applying for {{job_title}}. We would like to invite you to a {{interview_type}} interview on {{date}} at {{time}}.\n\nBest regards,\n{{recruiter_name}}' },
  { id: 'tpl-2', name: 'Application received', subject: 'We received your application', body: 'Hi {{first_name}},\n\nThanks for applying for {{job_title}}. Our team will review your profile within 5 working days.\n\n{{company}} Talent Team' },
  { id: 'tpl-3', name: 'Not selected', subject: 'Update on your application for {{job_title}}', body: 'Hi {{first_name}},\n\nThank you for your interest in {{company}}. After careful review we will not be moving forward with your application for {{job_title}} at this time.\n\nWe will keep your profile in our talent pool if you opted in.\n\nBest wishes,\n{{recruiter_name}}' },
];
