import { settings } from './settings.js';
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
// Admins can edit role permissions (Roles & permissions); saved overrides replace the built-in list for that role.
export const permissionsFor = (user) => { const key = roleKey(user); return settings().roles?.[key] || ROLE_PERMISSIONS[key] || []; };

// Which permissions each panel's roles may be given: a company role can't be granted platform powers and vice versa.
export const ROLE_SCOPE = {
  student: ['profile.manage', 'job.apply'],
  recruiter: ['company.view', 'company.manage', 'team.manage', 'job.create', 'job.publish', 'applicant.view', 'applicant.decide', 'scorecard.submit', 'talent.search', 'audit.view'],
  admin: ['user.manage', 'company.verify', 'job.moderate', 'platform.config', 'audit.view', 'support.manage'],
};
export const ROLE_LABELS = { student: 'Student', 'recruiter:interviewer': 'Interviewer', 'recruiter:hiringManager': 'Hiring Manager', 'recruiter:recruiter': 'Recruiter', 'recruiter:owner': 'Company Owner', admin: 'Super Admin' };
// Permissions a role must always keep, so nobody can lock the platform or a company out of its own settings.
export const LOCKED = { admin: ['platform.config', 'user.manage'], 'recruiter:owner': ['company.view', 'company.manage', 'team.manage'], student: ['profile.manage'] };
export const can = (user, permission) => permissionsFor(user).includes(permission);
