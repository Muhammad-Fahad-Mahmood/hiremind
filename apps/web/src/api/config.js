// Which backend modules use the live API instead of mock data.
// Set VITE_LIVE_MODULES in apps/web/.env, e.g. "auth,profiles,jobs" or "*" for everything.
// Each phase adds its modules here as they go live (see docs/PROGRESS.md).
const raw = import.meta.env.VITE_LIVE_MODULES || '';
const LIVE = new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));

export const isLive = (module) => LIVE.has('*') || LIVE.has(module);
export const API_BASE = import.meta.env.VITE_API_BASE || '/api';

export const MODULES = [
  'auth', 'profiles', 'companies', 'resumes', 'jobs', 'applications', 'matching', 'search',
  'pipeline', 'interviews', 'messages', 'notifications', 'analytics', 'moderation', 'support', 'admin',
];
