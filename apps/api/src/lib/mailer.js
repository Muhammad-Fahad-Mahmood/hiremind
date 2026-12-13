// Transactional email. "log" prints messages to the console (dev without a mail server), "smtp" sends them,
// "memory" keeps them in an outbox for tests and the dev-only /api/dev/emails route.
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { logger } from './logger.js';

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
export async function sendMail({ to, subject, title, body, cta, attachments }) {
  const msg = { from: config.MAIL_FROM, to, subject, ...(attachments?.length ? { attachments } : {}), html: layout(title || subject, body, cta), text: `${body.replace(/<[^>]+>/g, '')}${cta ? `\n\n${cta.label}: ${cta.url}` : ''}`, link: cta?.url };
  if (config.MAIL_DRIVER === 'memory') { outbox.push({ ...msg, sentAt: new Date() }); if (outbox.length > 100) outbox.shift(); return; }
  if (config.MAIL_DRIVER === 'log') { logger.info({ to, subject, link: cta?.url }, 'Email (MAIL_DRIVER=log, not sent)'); outbox.push({ ...msg, sentAt: new Date() }); return; }
  try { await smtp().sendMail(msg); } catch (err) { logger.error({ err: err.message, to, subject }, 'Email failed'); }
}

const appLink = (path) => `${config.APP_URL}/#${path}`;
export const emails = {
  verify: (user, token) => sendMail({ to: user.email, subject: 'Verify your email for HireMind', title: `Welcome, ${user.name.split(' ')[0]}`, body: 'Confirm your email address to finish setting up your account. The link expires in 24 hours.', cta: { label: 'Verify email', url: appLink(`/verify-email?token=${token}`) } }),
  reset: (user, token) => sendMail({ to: user.email, subject: 'Reset your HireMind password', title: 'Reset your password', body: 'Someone (hopefully you) asked to reset your password. The link expires in 1 hour. If this wasn’t you, ignore this email.', cta: { label: 'Choose a new password', url: appLink(`/reset-password?token=${token}`) } }),
  invite: (email, company, inviter, role, token) => sendMail({ to: email, subject: `${inviter} invited you to ${company} on HireMind`, title: `Join ${company} on HireMind`, body: `${inviter} invited you to join the ${company} hiring team as <b>${role}</b>. The invitation expires in 7 days.`, cta: { label: 'Accept invitation', url: appLink(`/invite?token=${token}`) } }),
  statusChanged: (user, status, reason) => sendMail({ to: user.email, subject: `Your HireMind account is ${status}`, title: `Account ${status}`, body: `Your account status changed to <b>${status}</b>.${reason ? ` Reason: ${reason}.` : ''} Contact support if you think this is a mistake.` }),
};
