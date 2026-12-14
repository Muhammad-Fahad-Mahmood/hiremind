// Recruiter analytics and reports (Phase 10).
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { Company, User } from '../../models/index.js';
import { audit } from '../../lib/audit.js';
import { sendMail } from '../../lib/mailer.js';
import { logger } from '../../lib/logger.js';
import { config } from '../../config.js';
import { notFound } from '../../lib/errors.js';
import { can } from '../../lib/permissions.js';
import { recruiterAnalytics, fairnessReport, recruiterReport, RECRUITER_REPORTS, toCsv } from './analytics.service.js';

const weeks = z.coerce.number().int().min(1).max(52).default(12);

export const analyticsRoutes = Router();
analyticsRoutes.use(authenticate, authorize('applicant.view'));

analyticsRoutes.get('/recruiter', validate({ query: z.object({ weeks, jobId: z.string().max(40).optional() }) }), asyncHandler(async (req, res) => {
  res.json(await recruiterAnalytics(req.user, req.query));
}));

analyticsRoutes.get('/recruiter/fairness', validate({ query: z.object({ weeks, jobId: z.string().max(40).optional(), dimension: z.enum(['gender', 'disability', 'firstGeneration']).default('gender') }) }), asyncHandler(async (req, res) => {
  res.json(await fairnessReport(req.user.companyId, req.query));
}));

export const reportRoutes = Router();
reportRoutes.use(authenticate, authorize('applicant.view'));

reportRoutes.get('/', asyncHandler(async (req, res) => {
  const c = await Company.findById(req.user.companyId).select('reportSchedules').lean();
  const sched = Object.fromEntries((c?.reportSchedules || []).map((s) => [s.type, s.frequency]));
  res.json({ reports: Object.entries(RECRUITER_REPORTS).map(([type, r]) => ({ type, ...r, schedule: sched[type] || null })), canSchedule: can(req.user, 'company.manage') });
}));

reportRoutes.get('/:type', validate({ params: z.object({ type: z.string().max(40) }), query: z.object({ weeks, format: z.enum(['csv', 'json']).default('csv') }) }), asyncHandler(async (req, res) => {
  if (!RECRUITER_REPORTS[req.params.type]) throw notFound('Unknown report');
  const rows = await recruiterReport(req.user, req.params.type, req.query);
  await audit(req, 'report.export', { targetType: 'report', target: RECRUITER_REPORTS[req.params.type].name, meta: { format: req.query.format, weeks: req.query.weeks } });
  if (req.query.format === 'json') return res.json({ type: req.params.type, header: rows[0], rows: rows.slice(1) });
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="hiremind-${req.params.type}.csv"`).send(toCsv(rows));
}));

reportRoutes.put('/:type/schedule', authorize('company.manage'), validate({ params: z.object({ type: z.string().max(40) }), body: z.object({ frequency: z.enum(['weekly', 'monthly']).nullable() }).strict() }), asyncHandler(async (req, res) => {
  if (!RECRUITER_REPORTS[req.params.type]) throw notFound('Unknown report');
  const c = await Company.findById(req.user.companyId);
  const list = (c.reportSchedules || []).filter((s) => s.type !== req.params.type);
  if (req.body.frequency) list.push({ type: req.params.type, frequency: req.body.frequency, createdBy: req.user._id });
  c.reportSchedules = list;
  await c.save();
  await audit(req, 'report.schedule', { targetType: 'report', target: RECRUITER_REPORTS[req.params.type].name, meta: { frequency: req.body.frequency } });
  res.json({ type: req.params.type, schedule: req.body.frequency });
}));

// ---------- scheduled reports ----------
// Weekly reports go out on Mondays, monthly ones on the 1st, after 09:00 APP_TIMEZONE, by email (CSV attached) to the
// company's owners and recruiters. lastSentAt keeps each to one send per period.
const zoned = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: config.APP_TIMEZONE, weekday: 'short', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d).map((p) => [p.type, p.value]));

export async function runScheduledReports(now = new Date(), { force = false } = {}) {
  const z = zoned(now);
  const due = { weekly: force || (z.weekday === 'Mon' && Number(z.hour) >= 9), monthly: force || (Number(z.day) === 1 && Number(z.hour) >= 9) };
  const minGap = { weekly: 6 * 864e5, monthly: 27 * 864e5 };
  const companies = await Company.find({ 'reportSchedules.0': { $exists: true }, status: 'active' });
  let sent = 0;
  for (const c of companies) {
    const recipients = await User.find({ companyId: c._id, status: 'active', companyRole: { $in: ['owner', 'recruiter'] } }).select('email name companyRole companyId role');
    if (!recipients.length) continue;
    for (const s of c.reportSchedules) {
      if (!due[s.frequency] || (s.lastSentAt && now - s.lastSentAt < minGap[s.frequency])) continue;
      try {
        const rows = await recruiterReport(recipients[0], s.type, { weeks: s.frequency === 'weekly' ? 1 : 5, now });
        const name = RECRUITER_REPORTS[s.type]?.name || s.type;
        for (const r of recipients) {
          await sendMail({ kind: 'report.scheduled', to: r.email, subject: `${name} · ${c.name}`, title: name,
            body: `Your ${s.frequency} ${name.toLowerCase()} for ${c.name} is attached (CSV). Change or stop it in Reports.`,
            attachments: [{ filename: `hiremind-${s.type}.csv`, content: toCsv(rows), contentType: 'text/csv' }] });
        }
        s.lastSentAt = now; sent += 1;
      } catch (err) { logger.warn({ err: err.message, company: c.name, type: s.type }, 'Scheduled report failed'); }
    }
    await c.save();
  }
  return { sent };
}

export function startReportScheduler() {
  const tick = () => runScheduledReports().catch((err) => logger.warn({ err: err.message }, 'Report scheduler tick failed'));
  const t = setInterval(tick, 60 * 60 * 1000);
  t.unref?.();
  return t;
}
