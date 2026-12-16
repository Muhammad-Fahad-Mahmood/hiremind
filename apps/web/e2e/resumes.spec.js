import path from 'node:path';
import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

const FIXTURES = path.resolve(import.meta.dirname, '../../../services/ai/tests/fixtures/resumes');

test('Phase 4: a new student uploads a resume, watches it parse, corrects a field and fills their profile', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Zainab Ali', unique('zainab.cv'));
  await go(page, '/student/resumes');
  await expect(page.getByText('No resumes yet')).toBeVisible();

  await page.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '02_two_column.pdf'));
  // Live progress from the server, then the review opens on its own.
  await expect(page.getByText('Reading text and layout')).toBeVisible();
  const review = page.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review).toBeVisible({ timeout: 30_000 });
  await expect(review.getByText('Two-column layout')).toBeVisible();
  await expect(review.getByLabel('Role 1 company')).toHaveValue('Cloudline Systems');
  await expect(review.getByLabel('Role 2 title')).toHaveValue('Junior Developer');
  await expect(review.getByLabel('School 1')).toHaveValue('University of the Punjab');

  // Correct a field, drop a skill, then confirm.
  await review.getByLabel('Headline').fill('Full Stack Developer (MERN)');
  await review.getByRole('button', { name: 'Remove Amazon S3' }).click();
  await review.getByRole('button', { name: 'Confirm & update profile' }).click();
  await expect(page.getByText('Profile updated from your resume')).toBeVisible();
  await expect(page.locator('main')).toContainText('Confirmed');

  await go(page, '/student/profile');
  const main = page.locator('main');
  await expect(main).toContainText('Full Stack Developer (MERN)');
  await expect(main).toContainText('Filled from 02_two_column.pdf');
  await expect(main).toContainText('Cloudline Systems');
  await page.getByRole('button', { name: /Skills & certifications/ }).click();
  await expect(main).toContainText('MongoDB');
  await expect(main).not.toContainText('Amazon S3');

  // Download the original file through a signed link.
  await go(page, '/student/resumes');
  await page.getByRole('button', { name: 'Actions for 02_two_column.pdf' }).click();
  const download = page.context().waitForEvent('response', (r) => /\/api\/files\/.+\/download\?exp=\d+&sig=/.test(r.url()));
  await page.getByRole('button', { name: 'Download' }).click();
  const res = await download;
  expect(res.status()).toBe(200);
  expect(res.headers()['content-disposition']).toMatch(/attachment; filename="02_two_column.pdf"/);
});

test('a DOCX laid out in tables and a scanned PDF both parse; an unreadable file fails clearly and can be retried', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Talha Butt', unique('talha.cv'));
  await go(page, '/student/resumes');
  await page.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '04_tables.docx'));
  let review = page.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review.getByLabel('Role 1 company')).toHaveValue('Nexora Technologies', { timeout: 30_000 });
  await review.getByRole('button', { name: 'Review later' }).click();

  await page.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '05_scanned.pdf'));
  review = page.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review.getByText('Scanned · read with OCR')).toBeVisible({ timeout: 60_000 });
  await expect(review.getByLabel('Role 1 company')).toHaveValue('WebCrest');
  await review.getByRole('button', { name: 'Review later' }).click();

  // A PDF header with garbage behind it passes the upload check but can't be read.
  await page.getByTestId('resume-input').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nthis is not really a pdf') });
  await expect(page.locator('main')).toContainText('Failed', { timeout: 30_000 });
  await expect(page.locator('main')).toContainText('couldn’t read this file');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('the recruiter sees the resume an applicant applied with', async ({ browser }) => {
  const student = await newPage(browser);
  const name = 'Hira Javed';
  await registerStudent(student, name, unique('hira.cv'));
  await go(student, '/student/resumes');
  await student.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '09_dates_variety.pdf'));
  const review = student.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review).toBeVisible({ timeout: 30_000 });
  await review.getByRole('button', { name: 'Confirm & update profile' }).click();
  await expect(student.getByText('Profile updated from your resume')).toBeVisible();
  await go(student, '/student/jobs/job-102');
  await student.getByRole('button', { name: 'Apply now' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByText('Application submitted')).toBeVisible();

  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/jobs/job-102');
  await recruiter.getByText(name).first().click(); // expands the applicant row
  await recruiter.getByRole('button', { name: 'Open full profile' }).click();
  await expect(recruiter).toHaveURL(/#\/recruiter\/candidates\//);
  await recruiter.getByRole('button', { name: 'Resume' }).click();
  await expect(recruiter.locator('main')).toContainText('Applied with 09_dates_variety.pdf');
  await expect(recruiter.locator('main')).toContainText('confirmed by the candidate');
  await expect(recruiter.getByRole('button', { name: 'Download original' })).toBeEnabled();
});
