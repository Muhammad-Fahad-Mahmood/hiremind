// Test helpers, mounted only when ENABLE_DEV_ROUTES=true (never in production). Used by Playwright to read
// verification / reset / invite links that would otherwise arrive by email.
import { Router } from 'express';
import { outbox } from '../../lib/mailer.js';

const router = Router();
router.get('/emails', (req, res) => {
  const to = String(req.query.to || '').toLowerCase();
  res.json({ emails: outbox.filter((m) => !to || m.to.toLowerCase() === to).slice(-10).reverse().map(({ to: t, subject, link, sentAt }) => ({ to: t, subject, link, sentAt })) });
});
export default router;
