import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

// Milestone 1: the core hiring loop on the real API, across two browsers, with live (socket) updates — no reloads.
test('M1: a student applies → the recruiter sees it live and moves it → the student sees each update live', async ({ browser, request }) => {
  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/jobs/job-102');
  await expect(recruiter.locator('main')).toContainText('Frontend Engineer');

  const name = 'Zara Qureshi';
  const email = unique('zara.qureshi');
  const student = await newPage(browser);
  await registerStudent(student, name, email);
  await go(student, '/student/jobs/job-102');
  await student.getByRole('button', { name: 'Apply now' }).click();
  const form = student.getByRole('dialog');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByText('Application submitted')).toBeVisible();
  await expect(student.getByRole('button', { name: /Applied/ })).toBeVisible();

  // Recruiter: the applicant and a notification arrive without a reload.
  await expect(recruiter.locator('main')).toContainText(name, { timeout: 10_000 });
  await expect(recruiter.getByRole('button', { name: /Notifications, \d+ unread/ })).toBeVisible();
  await recruiter.getByLabel(`Stage for ${name}`).selectOption('Shortlisted');
  await expect(recruiter.getByText('Moved to Shortlisted')).toBeVisible();

  // Student: live notification, then the application page shows the new stage.
  await student.getByRole('button', { name: 'Notifications, 1 unread' }).click({ timeout: 10_000 });
  await expect(student.getByText('Application moved to Shortlisted')).toBeVisible();
  await student.keyboard.press('Escape');
  await go(student, '/student/applications');
  await expect(student.locator('main')).toContainText('Shortlisted');

  // …and by email.
  const { emails } = await (await request.get(`/api/dev/emails?to=${encodeURIComponent(email)}`)).json();
  expect(emails.map((m) => m.subject)).toContainEqual(expect.stringMatching(/moved to Shortlisted/));

  // Rejection needs a reason; the student only sees a neutral message.
  await recruiter.getByLabel(`Stage for ${name}`).selectOption('Rejected');
  const dialog = recruiter.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(recruiter.getByText(/1 candidate rejected/)).toBeVisible();
  await expect(student.locator('main')).toContainText('Nothing here yet', { timeout: 10_000 }); // left the Active tab live
  await student.getByRole('button', { name: 'Closed' }).click();
  await expect(student.locator('main')).toContainText('Not selected');
  await expect(student.locator('main')).not.toContainText('Skills mismatch');

  // Everything survives a reload (it's in the database, not just the browser).
  await student.reload();
  await student.getByRole('button', { name: 'Closed' }).click();
  await expect(student.locator('main')).toContainText('Not selected');
});

test('a recruiter duplicates a job and publishes it; a student finds it by keyword and saves it', async ({ browser }) => {
  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/jobs');
  await recruiter.getByRole('button', { name: 'Actions for Frontend Engineer (React)' }).first().click();
  await recruiter.getByRole('button', { name: 'Duplicate' }).click();
  await expect(recruiter.getByText('Draft copy created')).toBeVisible();
  // A copy is a new job: its requirements must be confirmed in the editor before it can go live.
  await recruiter.getByRole('button', { name: 'Actions for Frontend Engineer (React) (copy)' }).first().click();
  await recruiter.getByRole('button', { name: 'Edit job' }).click();
  await expect(recruiter.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await recruiter.getByLabel(/I’ve reviewed these requirements/).check();
  await recruiter.getByRole('button', { name: 'Publish' }).click();
  await expect(recruiter.getByText(/Job published/)).toBeVisible();

  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, '/student/jobs');
  await student.getByRole('button', { name: 'All jobs' }).click();
  await student.getByPlaceholder('Job title, company or skill (e.g. Node.js)').fill('Frontend Engineer (React) (copy)');
  await expect(student.locator('main')).toContainText('Frontend Engineer (React) (copy)', { timeout: 10_000 });
  await student.getByTitle('Save').first().click();
  await expect(student.getByText('Job saved')).toBeVisible();
  await student.reload();
  await go(student, '/student/saved');
  await expect(student.locator('main')).toContainText('Frontend Engineer (React) (copy)');
});

test('a hiring manager can’t publish: the server refuses with a clear message and the job stays a draft', async ({ browser }) => {
  const page = await newPage(browser);
  await page.goto('/#/login');
  await page.getByLabel('Email').fill('faisal.rehman@nexora.example.com');
  await page.locator('#password').fill('Demo@12345');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/#\/recruiter/);
  await go(page, '/recruiter/jobs');
  await page.getByRole('button', { name: /Actions for Data Analyst/ }).first().click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('You do not have permission to do this')).toBeVisible(); // permission is checked before anything else
  await expect(page.locator('main')).toContainText('Draft');
});
