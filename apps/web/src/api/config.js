// Which backend modules use the live API instead of mock data.
// By default, every module that has been built so far is live (DEFAULT_LIVE, updated each phase).
// Override with VITE_LIVE_MODULES in apps/web/.env: a comma list, "*" for all, or "none" for a fully mocked UI.
export const DEFAULT_LIVE = ['auth', 'profiles', 'companies', 'admin-users', 'audit', 'jobs', 'applications', 'notifications', 'resumes', 'matching', 'pipeline', 'student-ai', 'hiring', 'moderation', 'support'];

const raw = (import.meta.env.VITE_LIVE_MODULES ?? '').trim();
const LIVE = new Set(raw === '' ? DEFAULT_LIVE : raw === 'none' ? [] : raw.split(',').map((s) => s.trim()).filter(Boolean));

export const isLive = (module) => LIVE.has('*') || LIVE.has(module);
export const API_BASE = import.meta.env.VITE_API_BASE || '/api';

export const MODULES = [
  'auth', 'profiles', 'companies', 'admin-users', 'audit', 'resumes', 'jobs', 'applications', 'matching', 'search',
  'pipeline', 'student-ai', 'hiring', 'interviews', 'messages', 'notifications', 'analytics', 'moderation', 'support', 'admin-ops',
];
