// Live adapters, one object per backend module. Paths match packages/contracts/openapi.json.
import { http, setAccessToken, refreshSession } from './http';

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null)).toString();

export const auth = {
  async login(email, password) { const r = await http('/auth/login', { method: 'POST', body: { email, password } }); setAccessToken(r.accessToken); return r; },
  async register(body) { const r = await http('/auth/register', { method: 'POST', body }); setAccessToken(r.accessToken); return r; },
  async restore() { const s = await refreshSession(); return s; },
  async logout() { await http('/auth/logout', { method: 'POST' }).catch(() => {}); setAccessToken(null); },
  async logoutAll() { await http('/auth/logout-all', { method: 'POST' }); setAccessToken(null); },
  me: () => http('/auth/me'),
  verifyEmail: (token) => http('/auth/verify-email', { method: 'POST', body: { token } }),
  resendVerification: () => http('/auth/resend-verification', { method: 'POST' }),
  forgotPassword: (email) => http('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token, password) => http('/auth/reset-password', { method: 'POST', body: { token, password } }),
  changePassword: (currentPassword, newPassword) => http('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
};

export const profiles = {
  get: () => http('/me/profile'),
  update: (patch) => http('/me/profile', { method: 'PATCH', body: patch }),
  settings: (patch) => http('/me/settings', { method: 'PATCH', body: patch }),
  async exportData() {
    const res = await http('/me/export', { raw: true });
    return res.blob();
  },
  deleteAccount: () => http('/me', { method: 'DELETE', body: { confirm: 'DELETE' } }),
  demographics: () => http('/me/demographics'),
  saveDemographics: (body) => http('/me/demographics', { method: 'PUT', body }),
};

export const skills = {
  normalize: (list) => http('/skills/normalize', { method: 'POST', body: { skills: list } }),
  search: (q) => http(`/skills/search?${qs({ q })}`),
};

export const companies = {
  mine: () => http('/companies/me'),
  plan: () => http('/companies/me/plan'),
  update: (patch) => http('/companies/me', { method: 'PATCH', body: patch }),
  submitVerification: (documentIds) => http('/companies/me/verification', { method: 'POST', body: { documentIds } }),
  members: () => http('/companies/me/members'),
  invite: (email, companyRole) => http('/companies/me/invitations', { method: 'POST', body: { email, companyRole } }),
  revokeInvite: (id) => http(`/companies/me/invitations/${id}`, { method: 'DELETE' }),
  setRole: (userId, companyRole) => http(`/companies/me/members/${userId}`, { method: 'PATCH', body: { companyRole } }),
  remove: (userId) => http(`/companies/me/members/${userId}`, { method: 'DELETE' }),
  invitation: (token) => http(`/companies/invitations/${encodeURIComponent(token)}`),
  get: (id) => http(`/companies/${id}`),
};

export const files = {
  upload(file, purpose) {
    const fd = new FormData();
    fd.append('purpose', purpose); fd.append('file', file);
    return http('/files', { method: 'POST', body: fd });
  },
  url: (id) => http(`/files/${id}/url`),
  remove: (id) => http(`/files/${id}`, { method: 'DELETE' }),
};

export const admin = {
  users: (params) => http(`/admin/users?${qs(params)}`),
  setStatus: (id, status, reason) => http(`/admin/users/${id}/status`, { method: 'PATCH', body: { status, reason } }),
  impersonate: (id, reason) => http(`/admin/users/${id}/impersonate`, { method: 'POST', body: { reason } }),
  audit: (params) => http(`/admin/audit?${qs(params)}`),
  metrics: (months) => http(`/admin/metrics?${qs({ months })}`),
  briefing: (refresh) => http(`/admin/briefing?${qs({ refresh: refresh ? 'true' : undefined })}`),
  aiServices: () => http('/admin/ai/services'),
  taxonomyQueue: () => http('/admin/taxonomy/queue'),
  decideSkill: (id, body) => http(`/admin/taxonomy/queue/${id}`, { method: 'POST', body }),
  plans: () => http('/admin/plans'),
  savePlan: (id, body) => http(`/admin/plans/${id}`, { method: 'PUT', body }),
  subscriptions: (params) => http(`/admin/subscriptions?${qs(params)}`),
  saveSubscription: (companyId, body) => http(`/admin/subscriptions/${companyId}`, { method: 'PATCH', body }),
  config: () => http('/admin/config'),
  saveConfig: (body) => http('/admin/config', { method: 'PUT', body }),
  roles: () => http('/admin/roles'),
  saveRoles: (roles) => http('/admin/roles', { method: 'PUT', body: { roles } }),
  broadcasts: () => http('/admin/broadcasts'),
  sendBroadcast: (body) => http('/admin/broadcasts', { method: 'POST', body }),
  emails: () => http('/admin/emails'),
  system: () => http('/admin/system'),
  security: () => http('/admin/security'),
  saveSecurity: (body) => http('/admin/security', { method: 'PUT', body }),
  unlock: (id) => http(`/admin/security/unlock/${id}`, { method: 'POST' }),
  // CSV report as a Blob (signed-in request, then a local download link).
  report: (type) => http(`/admin/reports/${type}`, { raw: true }).then((r) => r.blob()),
};

export const analytics = {
  recruiter: (params) => http(`/analytics/recruiter?${qs(params)}`),
  fairness: (params) => http(`/analytics/recruiter/fairness?${qs(params)}`),
  reports: () => http('/reports'),
  report: (type, weeks) => http(`/reports/${type}?${qs({ weeks })}`, { raw: true }).then((r) => r.blob()),
  schedule: (type, frequency) => http(`/reports/${type}/schedule`, { method: 'PUT', body: { frequency } }),
};

export const platform = {
  features: () => http('/config/public'),
};

export const jobs = {
  search: (params) => http(`/jobs?${qs(params)}`),
  // Every open job (follows pagination). Used to load the student's job list into the store.
  async allOpen() {
    const out = [];
    for (let page = 1; page <= 50; page++) {
      const r = await http(`/jobs?${qs({ page, pageSize: 100 })}`);
      out.push(...r.items);
      if (page >= r.pages) break;
    }
    return out;
  },
  get: (id) => http(`/jobs/${encodeURIComponent(id)}`),
  mine: () => http('/companies/me/jobs'),
  create: (body) => http('/jobs', { method: 'POST', body }),
  update: (id, body) => http(`/jobs/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  setStatus: (id, status) => http(`/jobs/${encodeURIComponent(id)}/status`, { method: 'POST', body: { status } }),
  remove: (id) => http(`/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  applicants: (id) => http(`/jobs/${encodeURIComponent(id)}/applicants`),
  ranking: (id, params) => http(`/jobs/${encodeURIComponent(id)}/ranking?${qs(params || {})}`),
  compare: (id, ids) => http(`/jobs/${encodeURIComponent(id)}/compare?${qs({ ids: ids.join(',') })}`),
};

export const applications = {
  mine: () => http('/me/applications'),
  company: () => http('/companies/me/applications'),
  get: (id) => http(`/applications/${encodeURIComponent(id)}`),
  apply: (jobId, resumeName, answers) => http('/applications', { method: 'POST', body: { jobId, resumeName, answers } }),
  withdraw: (id) => http(`/applications/${encodeURIComponent(id)}/withdraw`, { method: 'POST' }),
  resume: (id) => http(`/applications/${encodeURIComponent(id)}/resume`),
  move: (id, stage, rejectionReason, subStage) => http(`/applications/${encodeURIComponent(id)}/stage`, { method: 'PATCH', body: { ...(stage ? { stage } : {}), ...(subStage ? { subStage } : {}), ...(rejectionReason ? { rejectionReason } : {}) } }),
  evaluation: (id) => http(`/applications/${encodeURIComponent(id)}/evaluation`),
  notes: (id) => http(`/applications/${encodeURIComponent(id)}/notes`),
  addNote: (id, text) => http(`/applications/${encodeURIComponent(id)}/notes`, { method: 'POST', body: { text } }),
  activity: (id) => http(`/applications/${encodeURIComponent(id)}/activity`),
};

export const savedJobs = {
  list: () => http('/me/saved-jobs'),
  save: (jobId) => http(`/me/saved-jobs/${encodeURIComponent(jobId)}`, { method: 'PUT' }),
  unsave: (jobId) => http(`/me/saved-jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),
};

export const notifications = {
  list: () => http('/notifications'),
  read: (id) => http(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  readAll: () => http('/notifications/read-all', { method: 'POST' }),
};

export const resumes = {
  list: () => http('/resumes'),
  get: (id) => http(`/resumes/${encodeURIComponent(id)}`),
  upload(file) {
    const fd = new FormData();
    fd.append('file', file);
    return http('/resumes', { method: 'POST', body: fd });
  },
  setDefault: (id) => http(`/resumes/${encodeURIComponent(id)}/default`, { method: 'PATCH' }),
  remove: (id) => http(`/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  fileUrl: (id) => http(`/resumes/${encodeURIComponent(id)}/file`),
  reparse: (id) => http(`/resumes/${encodeURIComponent(id)}/reparse`, { method: 'POST' }),
  confirm: (id, patch) => http(`/resumes/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: patch }),
};

export const matching = {
  mine: (jobIds) => http('/me/matches', { method: 'POST', body: jobIds ? { jobIds } : {} }),
};

export const ai = {
  parseJd: (text, title) => http('/ai/jd/parse', { method: 'POST', body: { text, ...(title ? { title } : {}) } }),
  generateJd: (body) => http('/ai/jd/generate', { method: 'POST', body }),
  checkJd: (body) => http('/ai/jd/check', { method: 'POST', body }),
  pool: (body) => http('/ai/jd/pool', { method: 'POST', body }),
};

export const recruiting = {
  pipeline: () => http('/companies/me/pipeline'),
  savePipeline: (body) => http('/companies/me/pipeline', { method: 'PUT', body }),
  jobPipeline: (jobId) => http(`/companies/me/pipeline/jobs/${encodeURIComponent(jobId)}`),
  setBlind: (blind) => http('/me/recruiter-prefs', { method: 'PATCH', body: { blind } }),
};

export const studentAI = {
  analysis: (resumeId) => http(`/me/resume-analysis?${qs(resumeId ? { resumeId } : {})}`),
  history: () => http('/me/resume-analysis/history'),
  rewrites: (targetRole) => http('/me/rewrites', { method: 'POST', body: targetRole ? { targetRole } : {} }),
  applyRewrite: (body) => http('/me/rewrites/apply', { method: 'POST', body }),
  tailor: (jobId) => http('/me/tailor', { method: 'POST', body: { jobId } }),
  recommendations: (limit) => http(`/me/recommendations?${qs(limit ? { limit } : {})}`),
  feedback: (jobId, value) => http(`/me/recommendations/${encodeURIComponent(jobId)}/feedback`, { method: 'PUT', body: { value } }),
  career: (whatIf) => http(`/me/career?${qs(whatIf?.length ? { whatIf: whatIf.join(',') } : {})}`),
  external: (text) => http('/me/match-lab/external', { method: 'POST', body: { text } }),
  dashboard: () => http('/me/dashboard'),
};

export const hiring = {
  search: (body) => http('/talent/candidates', { method: 'POST', body }),
  invite: (body) => http('/talent/invitations', { method: 'POST', body }),
  invitations: () => http('/talent/invitations'),
  rediscovery: (jobId) => http(`/talent/rediscovery/${encodeURIComponent(jobId)}`),
  myInvitations: () => http('/me/invitations'),
  interviews: (params) => http(`/interviews?${qs(params || {})}`),
  interview: (id) => http(`/interviews/${encodeURIComponent(id)}`),
  schedule: (body) => http('/interviews', { method: 'POST', body }),
  updateInterview: (id, body) => http(`/interviews/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  confirm: (id) => http(`/interviews/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  requestReschedule: (id, body) => http(`/interviews/${encodeURIComponent(id)}/reschedule-request`, { method: 'POST', body }),
  scorecard: (id, body) => http(`/interviews/${encodeURIComponent(id)}/scorecards`, { method: 'POST', body }),
  prep: (id) => http(`/interviews/${encodeURIComponent(id)}/prep`),
  ics: (id) => http(`/interviews/${encodeURIComponent(id)}/ics`, { raw: true }),
  kit: (appId) => http(`/applications/${encodeURIComponent(appId)}/interview-kit`),
  threads: () => http('/messages/threads'),
  thread: (id) => http(`/messages/threads/${encodeURIComponent(id)}`),
  startThread: (body) => http('/messages/threads', { method: 'POST', body }),
  send: (id, text, aiDrafted) => http(`/messages/threads/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { text, aiDrafted: !!aiDrafted } }),
  unread: () => http('/messages/unread'),
  draft: (applicationId, kind) => http('/messages/draft', { method: 'POST', body: { applicationId, ...(kind ? { kind } : {}) } }),
  templates: () => http('/companies/me/email-templates'),
  saveTemplate: (t) => (t.id ? http(`/companies/me/email-templates/${t.id}`, { method: 'PUT', body: { name: t.name, subject: t.subject || '', body: t.body } }) : http('/companies/me/email-templates', { method: 'POST', body: { name: t.name, subject: t.subject || '', body: t.body } })),
  deleteTemplate: (id) => http(`/companies/me/email-templates/${id}`, { method: 'DELETE' }),
  dashboard: () => http('/recruiter/dashboard'),
};

// Trust & safety (Phase 9): admin moderation, verification, risk center, tickets, complaints.
const enc = encodeURIComponent;
export const trust = {
  moderation: (view = 'queue') => http(`/admin/moderation?${qs({ view })}`),
  decideJob: (id, decision, note) => http(`/admin/moderation/${enc(id)}`, { method: 'POST', body: { decision, ...(note ? { note } : {}) } }),
  recheckJob: (id) => http(`/admin/moderation/${enc(id)}/recheck`, { method: 'POST' }),
  companies: (params = {}) => http(`/admin/companies?${qs(params)}`),
  companyRisk: (id) => http(`/admin/companies/${enc(id)}/risk`, { method: 'POST' }),
  decideVerification: (id, decision, note) => http(`/admin/companies/${enc(id)}/verification`, { method: 'POST', body: { decision, ...(note ? { note } : {}) } }),
  setCompanyStatus: (id, status, reason) => http(`/admin/companies/${enc(id)}/status`, { method: 'POST', body: { status, ...(reason ? { reason } : {}) } }),
  risk: (status = 'All') => http(`/admin/risk?${qs({ status })}`),
  scan: () => http('/admin/risk/scan', { method: 'POST' }),
  decideFlag: (id, action, note) => http(`/admin/risk/${enc(id)}`, { method: 'POST', body: { action, ...(note ? { note } : {}) } }),
  tickets: (params = {}) => http(`/admin/tickets?${qs(params)}`),
  updateTicket: (id, patch) => http(`/admin/tickets/${enc(id)}`, { method: 'PATCH', body: patch }),
  draftReply: (id) => http(`/admin/tickets/${enc(id)}/draft`, { method: 'POST' }),
  reply: (id, text, status) => http(`/admin/tickets/${enc(id)}/reply`, { method: 'POST', body: { text, status } }),
  complaints: () => http('/admin/complaints'),
  updateComplaint: (id, status, note) => http(`/admin/complaints/${enc(id)}`, { method: 'PATCH', body: { status, ...(note ? { note } : {}) } }),
};

// Students and recruiters: contact support, report a job / company / user.
export const support = {
  mine: () => http('/support/tickets'),
  create: (body) => http('/support/tickets', { method: 'POST', body }),
  message: (id, text) => http(`/support/tickets/${enc(id)}/messages`, { method: 'POST', body: { text } }),
  report: (body) => http('/support/reports', { method: 'POST', body }),
};
