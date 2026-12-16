// Role-based access control. Routes check permissions, never role names (blueprint section 9).
// A user's role key: "student", "admin", or "recruiter:<companyRole>".
export const PERMISSIONS = {
  'profile.manage': 'Manage own profile and resumes',
  'job.apply': 'Apply to jobs',
  'company.view': 'View own company and team',
  'company.manage': 'Edit company profile and request verification',
  'team.manage': 'Invite, change and remove team members',
  'job.create': 'Create and edit jobs',
  'job.publish': 'Publish and close jobs',
  'applicant.view': 'View applicants and AI summaries',
  'applicant.decide': 'Shortlist, reject and move stages',
  'scorecard.submit': 'Submit interview scorecards',
  'talent.search': 'Search the talent pool',
  'user.manage': 'View and manage all user accounts',
  'company.verify': 'Verify companies',
  'job.moderate': 'Moderate job posts',
  'platform.config': 'Change platform configuration',
  'audit.view': 'View audit logs',
  'support.manage': 'Handle support tickets and complaints',
};

export const ROLE_PERMISSIONS = {
  student: ['profile.manage', 'job.apply'],
  'recruiter:interviewer': ['company.view', 'scorecard.submit'],
  'recruiter:hiringManager': ['company.view', 'job.create', 'applicant.view', 'applicant.decide', 'scorecard.submit'],
  'recruiter:recruiter': ['company.view', 'job.create', 'job.publish', 'applicant.view', 'applicant.decide', 'scorecard.submit', 'talent.search'],
  'recruiter:owner': ['company.view', 'company.manage', 'team.manage', 'job.create', 'job.publish', 'applicant.view', 'applicant.decide', 'scorecard.submit', 'talent.search', 'audit.view'],
  admin: ['user.manage', 'company.verify', 'job.moderate', 'platform.config', 'audit.view', 'support.manage'],
};

export const roleKey = (user) => (user.role === 'recruiter' ? `recruiter:${user.companyRole || 'recruiter'}` : user.role);
export const permissionsFor = (user) => ROLE_PERMISSIONS[roleKey(user)] || [];
export const can = (user, permission) => permissionsFor(user).includes(permission);
