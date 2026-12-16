// Transactional email. "log" prints messages to the console (dev without a mail server), "smtp" sends them,
// "memory" keeps them in an outbox for tests and the dev-only /api/dev/emails route.
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { logger } from './logger.js';
import { EmailLog } from '../models/Ops.js';
import { counters, recordEvent } from './ops.js';

export const outbox = [];
let transport = null;
const smtp = () => (transport ||= nodemailer.createTransport({
  host: config.SMTP_HOST, port: config.SMTP_PORT, secure: false,
  auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
}));

const layout = (title, body, cta) => `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;background:#f7f7f8;padding:24px">
<div style="max-width:520px;margin:auto;background:#fff;border:1px solid #dddde3;border-radius:12px;padding:28px">
<p style="font-weight:600;color:#1c625c;margin:0 0 16px">HireMind AI</p><h1 style="font-size:18px;margin:0 0 12px">${title}</h1>
<div style="color:#3f3f4b;font-size:14px;line-height:1.6">${body}</div>
${cta ? `<p style="margin:24px 0"><a href="${cta.url}" style="background:#1c625c;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${cta.label}</a></p><p style="font-size:12px;color:#71717f">Or open: ${cta.url}</p>` : ''}
</div></body></html>`;

// attachments: [{ filename, content, contentType }] (e.g. an .ics calendar invite)
// kind: which system email this is (see EMAIL_KINDS), for the delivery log in Notifications & email.
export async function sendMail({ kind = 'other', to, subject, title, body, cta, attachments }) {
  const msg = { from: config.MAIL_FROM, to, subject, ...(attachments?.length ? { attachments } : {}), html: layout(title || subject, body, cta), text: `${body.replace(/<[^>]+>/g, '')}${cta ? `\n\n${cta.label}: ${cta.url}` : ''}`, link: cta?.url };
  let ok = true;
  if (config.MAIL_DRIVER === 'memory') { outbox.push({ ...msg, kind, sentAt: new Date() }); if (outbox.length > 100) outbox.shift(); } else if (config.MAIL_DRIVER === 'log') { logger.info({ to, subject, link: cta?.url }, 'Email (MAIL_DRIVER=log, not sent)'); outbox.push({ ...msg, kind, sentAt: new Date() }); if (outbox.length > 100) outbox.shift(); } else {
    try { await smtp().sendMail(msg); } catch (err) { ok = false; logger.error({ err: err.message, to, subject }, 'Email failed'); recordEvent('error', 'email', `${kind} to ${to}: ${err.message}`); }
  }
  counters.emails += 1; if (!ok) counters.emailFailures += 1;
  EmailLog.create({ kind, to, ok, driver: config.MAIL_DRIVER }).catch(() => {});
}

// The system emails, for the admin's delivery overview.
export const EMAIL_KINDS = [
  { kind: 'auth.verify', name: 'Email verification', trigger: 'On sign-up' },
  { kind: 'auth.reset', name: 'Password reset', trigger: 'Forgot password' },
  { kind: 'team.invite', name: 'Team invitation', trigger: 'Owner invites a teammate' },
  { kind: 'account.status', name: 'Account status changed', trigger: 'Admin suspends or reactivates an account' },
  { kind: 'notify.status', name: 'Application status changed', trigger: 'A recruiter moves an application' },
  { kind: 'notify.interview', name: 'Interview invitation and reminder', trigger: 'Interview scheduled; the day before' },
  { kind: 'notify.ai', name: 'Weekly job digest', trigger: 'Mondays 09:00 (PKT)' },
  { kind: 'notify.verify', name: 'Company verification result', trigger: 'Admin decision' },
  { kind: 'notify.invitation', name: 'Invitation to apply', trigger: 'A recruiter invites a candidate' },
  { kind: 'notify.message', name: 'New message', trigger: 'A recruiter sends a message' },
  { kind: 'support.reply', name: 'Support reply', trigger: 'Admin replies to a ticket' },
  { kind: 'report.scheduled', name: 'Scheduled report', trigger: 'Weekly (Mondays) or monthly (the 1st), 09:00' },
  { kind: 'broadcast', name: 'Announcement', trigger: 'Admin sends an announcement' },
  { kind: 'test', name: 'Test email', trigger: 'Admin sends a test' },
];

const appLink = (path) => `${config.APP_URL}/#${path}`;
export const emails = {
  verify: (user, token) => sendMail({ kind: 'auth.verify', to: user.email, subject: 'Verify your email for HireMind', title: `Welcome, ${user.name.split(' ')[0]}`, body: 'Confirm your email address to finish setting up your account. The link expires in 24 hours.', cta: { label: 'Verify email', url: appLink(`/verify-email?token=${token}`) } }),
  reset: (user, token) => sendMail({ kind: 'auth.reset', to: user.email, subject: 'Reset your HireMind password', title: 'Reset your password', body: 'Someone (hopefully you) asked to reset your password. The link expires in 1 hour. If this wasn’t you, ignore this email.', cta: { label: 'Choose a new password', url: appLink(`/reset-password?token=${token}`) } }),
  invite: (email, company, inviter, role, token) => sendMail({ kind: 'team.invite', to: email, subject: `${inviter} invited you to ${company} on HireMind`, title: `Join ${company} on HireMind`, body: `${inviter} invited you to join the ${company} hiring team as <b>${role}</b>. The invitation expires in 7 days.`, cta: { label: 'Accept invitation', url: appLink(`/invite?token=${token}`) } }),
  statusChanged: (user, status, reason) => sendMail({ kind: 'account.status', to: user.email, subject: `Your HireMind account is ${status}`, title: `Account ${status}`, body: `Your account status changed to <b>${status}</b>.${reason ? ` Reason: ${reason}.` : ''} Contact support if you think this is a mistake.` }),
};
