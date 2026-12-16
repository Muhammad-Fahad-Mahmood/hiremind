// Platform settings (Phase 10): one document that admins edit in Configuration, Roles & permissions, Subscriptions and
// Security. Code reads them synchronously through settings(); the copy in memory is refreshed from MongoDB at most every
// 15 seconds (on every request in tests), so a change made through one API instance reaches the others quickly.
import mongoose from 'mongoose';
import { config, isTest } from '../config.js';

const ttlMinutes = (s) => { const m = /^(\d+)\s*m$/.exec(String(s).trim()); return m ? Number(m[1]) : 15; };

export const PLAN_IDS = ['Free', 'Starter', 'Growth', 'Enterprise'];
export const DEFAULT_SETTINGS = {
  matching: { weights: { skills: 40, semantic: 25, experience: 20, education: 10, constraints: 5 } },
  features: {
    recommendations: true, // student job recommendations and the weekly digest
    nlSearch: true, // recruiter natural-language talent search
    resumeRewrite: true, // student AI rewrite of summary and bullets
    interviewKits: true, // AI interview kits
    fraudHold: true, // hold risky job posts for review (off: posts go live, risky ones are only listed for review)
    blindDefault: false, // new jobs start in blind review
  },
  moderation: { holdThreshold: 50, reviewThreshold: 40 },
  ai: { monthlyBudgetUsd: 50, usdToPkr: 280 },
  security: { lockoutAttempts: 5, lockoutMinutes: 15, minPasswordLength: 10, accessTokenMinutes: ttlMinutes(config.ACCESS_TOKEN_TTL), apiRatePerMinute: Number(process.env.API_RATE_LIMIT || 600) },
  // null = the built-in permissions in lib/permissions.js; otherwise { roleKey: [permission, ...] }
  roles: null,
  plans: [
    { id: 'Free', price: 0, jobs: 3, seats: 3, aiScreens: 100, features: ['3 active jobs', 'AI ranking and summaries', 'Standard pipeline'] },
    { id: 'Starter', price: 9900, jobs: 10, seats: 5, aiScreens: 500, features: ['10 active jobs', 'Custom pipelines', 'Email templates'] },
    { id: 'Growth', price: 24900, jobs: 30, seats: 15, aiScreens: 2000, features: ['30 active jobs', 'Talent search', 'Analytics and reports'] },
    { id: 'Enterprise', price: 59900, jobs: 200, seats: 100, aiScreens: 10000, features: ['200 active jobs', 'Fairness reports', 'Priority support'] },
  ],
};

const Setting = mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({
  _id: String, data: mongoose.Schema.Types.Mixed, version: { type: Number, default: 0 }, updatedBy: String,
}, { timestamps: true }));

const clone = (v) => JSON.parse(JSON.stringify(v));
// Saved values over defaults, section by section, so settings added in a later version get their defaults.
function merged(data = {}) {
  const out = clone(DEFAULT_SETTINGS);
  for (const [k, v] of Object.entries(data || {})) {
    if (v == null) continue;
    if (Array.isArray(v) || typeof v !== 'object' || !out[k] || Array.isArray(out[k])) out[k] = v;
    else out[k] = { ...out[k], ...v, ...(k === 'matching' ? { weights: { ...out.matching.weights, ...v.weights } } : {}) };
  }
  return out;
}

let cache = { value: merged(), version: 0, at: 0, updatedAt: null, updatedBy: null };
const TTL_MS = isTest ? 0 : 15_000;

export const settings = () => cache.value;
export const settingsMeta = () => ({ version: cache.version, updatedAt: cache.updatedAt, updatedBy: cache.updatedBy });

export async function refreshSettings(force = false) {
  if (!force && Date.now() - cache.at < TTL_MS) return cache.value;
  if (mongoose.connection.readyState !== 1) return cache.value;
  const doc = await Setting.findById('platform').lean();
  cache = { value: merged(doc?.data), version: doc?.version || 0, at: Date.now(), updatedAt: doc?.updatedAt || null, updatedBy: doc?.updatedBy || null };
  return cache.value;
}

// Express middleware: keeps the in-memory copy fresh. Never fails a request because settings couldn't be read.
export const settingsMiddleware = (_req, _res, next) => { refreshSettings().then(() => next(), () => next()); };

// Writes one or more sections. Returns { before, after } of the changed sections, for the audit log.
export async function saveSettings(patch, actorName) {
  const doc = await Setting.findById('platform').lean();
  const data = { ...(doc?.data || {}), ...patch };
  const next = await Setting.findOneAndUpdate({ _id: 'platform' }, { $set: { data, updatedBy: actorName }, $inc: { version: 1 } }, { upsert: true, new: true }).lean();
  const before = merged(doc?.data); const after = merged(next.data);
  cache = { value: after, version: next.version, at: Date.now(), updatedAt: next.updatedAt, updatedBy: actorName };
  return { before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])), after: Object.fromEntries(Object.keys(patch).map((k) => [k, after[k]])) };
}

export const planFor = (planId) => settings().plans.find((p) => p.id === planId) || settings().plans[0];
export const feature = (name) => settings().features[name] !== false;
