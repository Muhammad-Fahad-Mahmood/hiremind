import rateLimit from 'express-rate-limit';
import { isTest } from '../config.js';
import { settings } from '../lib/settings.js';

const handler = (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes and try again.', requestId: req.id } });

// Sign-in, registration and password-reset endpoints: 20 attempts per 15 minutes per IP.
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 1000 : Number(process.env.AUTH_RATE_LIMIT || 20), standardHeaders: true, legacyHeaders: false, handler });
// Everything else: 600 requests per minute per IP by default (API_RATE_LIMIT, then Security settings). Users behind one network address
// (a university lab, an office) share this budget, so keep it generous.
export const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: () => (isTest ? 100000 : Number(settings().security.apiRatePerMinute || 600)), standardHeaders: true, legacyHeaders: false, handler });
