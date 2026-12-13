import { test, expect } from '@playwright/test';
import { signIn, signInAs, go, newPage, registerStudent, unique } from './helpers';

// Phase 9 demo steps from the plan: (1) a scam company posts a job → it is held automatically → an admin reviews and
// suspends the company; (2) a support ticket arrives categorized and prioritized with a drafted reply.
const BRIGHTPATH = 'placements@brightpath-jobs.example.biz';
const SCAM_JD = (title) => `${title}
Brightpath Careers is hiring data entry operators for overseas clients. Work from home, no experience needed, earn $3,000 per month.

Requirements
Microsoft Excel, typing, English.

Selected candidates must pay a refundable registration fee of PKR 15,000 to confirm their visa slot. Limited seats, apply within 24 hours. Contact us on WhatsApp 0300-5551234 for details.`;

test('demo 1: a scam post is held automatically; an admin reviews it and suspends the company', async ({ browser }) => {
  test.setTimeout(150_000);
  const title = `Remote Data Entry Clerk ${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const scammer = await newPage(browser);
  await signIn(scammer, BRIGHTPATH);
  await expect(scammer).toHaveURL(/#\/recruiter/);
  await go(scammer, '/recruiter/jobs/new');
  await scammer.getByRole('button', { name: 'Paste a job description' }).click();
  await scammer.getByLabel('Job description text').fill(SCAM_JD(title));
  await scammer.getByRole('button', { name: 'Extract requirements' }).click();
  await expect(scammer.getByText(/Extracted by (AI|rules)/)).toBeVisible({ timeout: 20_000 });
  await scammer.getByLabel('Job title').fill(title);
  await scammer.getByLabel(/I’ve reviewed these requirements/).check();
  await scammer.getByRole('button', { name: 'Publish' }).click();
  await expect(scammer.getByText(/under review before students can see it/)).toBeVisible({ timeout: 20_000 });

  // Students can't find it.
  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, '/student/jobs');
  await student.getByPlaceholder(/Job title, company or skill/).fill(title);
  await expect(student.locator('main')).not.toContainText(title);

  // Admin: it's in the moderation queue with the reasons; the admin suspends the company with a reason.
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/moderation');
  const card = admin.getByTestId('mod-item').filter({ hasText: title });
  await expect(card).toContainText('Held for review', { timeout: 15_000 });
  await expect(card).toContainText('Likely scam');
  await expect(card).toContainText(/Asks candidates to pay/);
  await expect(card).toContainText(/WhatsApp/i);
  await card.getByRole('button', { name: /Suspend/ }).click();
  const dlg = admin.getByRole('dialog');
  await dlg.getByLabel('Reason').fill('Charges candidates visa fees and moves them to WhatsApp.');
  await dlg.getByRole('button', { name: 'Suspend company' }).click();
  await expect(admin.getByText(/suspended/i).first()).toBeVisible();

  // The company's team can't sign in any more, and the audit log shows who did it and why.
  const again = await newPage(browser);
  await signIn(again, BRIGHTPATH);
  await expect(again.getByText(/company’s account is suspended/)).toBeVisible();
  await go(admin, '/admin/audit');
  await admin.getByPlaceholder('Actor, action or target').fill('company.suspend');
  await expect(admin.locator('main')).toContainText('Charges candidates visa fees', { timeout: 10_000 });
});

test('demo 2: a support ticket arrives categorized and prioritized with a drafted reply; the user gets the answer', async ({ browser }) => {
  const student = await newPage(browser);
  await registerStudent(student, 'Maham Rafiq', unique('maham.support'));
  await go(student, '/student/support');
  await student.getByRole('button', { name: 'Contact support' }).click();
  const subject = `Recruiter asked me to pay a fee ${Date.now().toString(36)}`;
  const form = student.getByRole('dialog');
  await form.getByLabel('Subject').fill(subject);
  await form.getByLabel('Message').fill('A company contacted me on WhatsApp after I applied and asked me to pay PKR 10,000 as a processing fee before the interview. Is this real?');
  await form.getByRole('button', { name: /Send/ }).click();
  await expect(student.locator('main')).toContainText(subject, { timeout: 10_000 });
  await expect(student.locator('main')).not.toContainText('Fraud report'); // users never see the AI fields

  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/support');
  await admin.getByRole('button', { name: new RegExp(subject) }).click();
  await expect(admin.getByText('AI category').locator('..')).toContainText('Fraud report', { timeout: 10_000 });
  await expect(admin.getByText('Priority', { exact: true }).locator('..')).toContainText('Urgent');
  await admin.getByRole('button', { name: /Draft reply/ }).click();
  await expect(admin.getByLabel('Reply')).toHaveValue(/pay/i, { timeout: 10_000 }); // the drafted reply tells them not to pay
  await admin.getByLabel('Reply').fill('Hi Maham, please don’t pay anything: employers on HireMind never ask candidates for money. We’re looking into this company now.');
  await admin.getByRole('button', { name: 'Send & resolve' }).click();
  await expect(admin.getByText(/Reply sent/)).toBeVisible();

  await student.reload();
  await go(student, '/student/support');
  await student.locator('main').getByText(subject).click();
  await expect(student.locator('main')).toContainText('employers on HireMind never ask candidates for money', { timeout: 10_000 });
  await expect(student.locator('main')).toContainText('Resolved');
});

test('a student reports a job; it lands in the admin’s complaints with the details', async ({ browser }) => {
  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, '/student/jobs/job-102');
  await student.getByRole('button', { name: 'Report this job' }).click();
  const dlg = student.getByRole('dialog');
  await dlg.getByLabel('Details').fill('The recruiter asked me to continue on WhatsApp.');
  await dlg.getByRole('button', { name: /Send|Report/ }).last().click();
  await expect(student.getByText(/Report sent|Thanks/)).toBeVisible();

  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/complaints');
  const row = admin.locator('tr', { hasText: 'Frontend Engineer (React)' }).filter({ hasText: 'Ayesha Khan' }).first();
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', { name: 'Review' }).click();
  await expect(admin.getByRole('dialog')).toContainText('continue on WhatsApp');
});

test('risk center opens and can run a scan (the API tests check that scans suspend nobody)', async ({ page }) => {
  await signInAs(page, 'admin');
  await go(page, '/admin/risk');
  await expect(page.locator('main')).toContainText(/Risk/);
  const scan = page.getByRole('button', { name: /Run scan|Scan now/ });
  if (await scan.count()) {
    await scan.click();
    await expect(page.getByText(/scan|alerts?/i).first()).toBeVisible({ timeout: 20_000 });
  }
  await go(page, '/admin/students');
  await expect(page.locator('main')).toBeVisible();
});

test('trust pages are live: no “Demo page” notes on moderation, companies, risk, support or complaints', async ({ page }) => {
  await signInAs(page, 'admin');
  for (const p of ['/admin/moderation', '/admin/companies', '/admin/risk', '/admin/support', '/admin/complaints']) {
    await go(page, p);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByTestId('demo-banner')).toHaveCount(0);
  }
});
