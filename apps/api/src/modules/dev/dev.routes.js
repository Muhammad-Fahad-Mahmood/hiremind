// Test helpers, mounted only when ENABLE_DEV_ROUTES=true (never in production). Used by Playwright to read
// verification / reset / invite links that would otherwise arrive by email.
import { Router } from 'express';
import { outbox } from '../../lib/mailer.js';
import { runWeeklyDigest } from '../student-ai/student-ai.service.js';
import { sendInterviewReminders } from '../hiring/hiring.routes.js';

const router = Router();
router.get('/emails', (req, res) => {
  const to = String(req.query.to || '').toLowerCase();
  res.json({ emails: outbox.filter((m) => !to || m.to.toLowerCase() === to).slice(-10).reverse().map(({ to: t, subject, link, sentAt }) => ({ to: t, subject, link, sentAt })) });
});
// Runs the weekly recommendations digest now (normally Mondays 09:00).
router.post('/digest', async (req, res, next) => { try { res.json(await runWeeklyDigest()); } catch (e) { next(e); } });
// Sends interview reminders now (normally every 15 minutes for interviews in the next 24 hours).
router.post('/reminders', async (req, res, next) => { try { res.json(await sendInterviewReminders()); } catch (e) { next(e); } });
export default router;
