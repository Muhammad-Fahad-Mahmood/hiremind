import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

// The six end-to-end workflows of the M5 acceptance (docs/reports/TEST-REPORT.md maps W1–W6 to tests).
// W2 and W3 live here; W1 is in phase8.spec.js, W4 in phase8.spec.js, W5 in phase9.spec.js, W6 in phase10.spec.js.
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../services/ai/tests/fixtures/resumes');

test('W2: a new student registers, uploads a resume, confirms the profile, sees an explained match, applies, and the recruiter sees them ranked', async ({ browser }) => {
  test.setTimeout(120_000);
  const name = 'Zainab Ali'; // the name on the fixture resume, which the confirmed profile takes
  const student = await newPage(browser);
  await registerStudent(student, name, unique('zainab.w2'));

  // Resume → AI extraction → confirm → profile
  await go(student, '/student/resumes');
  await student.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '02_two_column.pdf'));
  const review = student.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review).toBeVisible({ timeout: 30_000 });
  await review.getByRole('button', { name: 'Confirm & update profile' }).click();
  await expect(student.getByText('Profile updated from your resume')).toBeVisible();
  await go(student, '/student/profile');
  await expect(student.locator('main')).toContainText('Cloudline Systems');

  // An explained match: score, must-have skills with their status, and a readiness checklist
  await go(student, '/student/jobs/job-101');
  const main = student.locator('main');
  await expect(main).toContainText('Software Engineer – Backend (Node.js)');
  await expect(main).toContainText('match');
  await expect(main).toContainText(/All must-have|Missing must-have/);
  await expect(main).toContainText(/Location and work mode fit|Location \/ work mode mismatch/);

  // Apply
  await student.getByRole('button', { name: 'Apply now' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByText(/Application submitted/)).toBeVisible();
  await go(student, '/student/applications');
  await expect(student.locator('main')).toContainText('Software Engineer – Backend (Node.js)');

  // The recruiter sees the new applicant in the AI-ranked list
  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/jobs/job-101');
  await recruiter.getByPlaceholder('Name or skill').fill('Zainab');
  await expect(recruiter.locator('main')).toContainText(name, { timeout: 15_000 });
});

const JD = `QA Automation Engineer

We are hiring a QA Automation Engineer to own test automation for our logistics platform in Lahore. Hybrid.

Requirements
- 2+ years of test automation experience
- Selenium
- Java
- Postman

Nice to have
- Cypress
- JIRA`;

test('W3: a recruiter pastes a JD, fixes flagged wording, publishes; a student applies; the recruiter reviews the ranked applicant and rejects with a logged reason', async ({ browser }) => {
  test.setTimeout(120_000);
  const title = `QA Automation Engineer ${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/jobs/new');
  await recruiter.getByRole('button', { name: 'Paste a job description' }).click();
  await recruiter.getByLabel('Job description text').fill(JD);
  await recruiter.getByRole('button', { name: 'Extract requirements' }).click();
  await expect(recruiter.getByText(/Extracted by (AI|rules).*\d+ must-have and \d+ nice-to-have/)).toBeVisible({ timeout: 20_000 });
  const main = recruiter.locator('main');
  for (const s of ['Selenium', 'Java', 'Postman', 'Cypress', 'Jira']) await expect(main).toContainText(s);
  await recruiter.getByLabel('Job title').fill(title);

  // Biased wording blocks publishing until it's fixed
  const summary = recruiter.getByLabel('Role summary');
  await summary.fill('Looking for a young, energetic rockstar. Female candidates preferred. You will automate regression tests for our web and mobile apps.');
  await expect(recruiter.getByText('Not allowed').first()).toBeVisible({ timeout: 10_000 });
  await recruiter.getByLabel(/I’ve reviewed these requirements/).check();
  await expect(recruiter.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await summary.fill('You will automate regression tests for our web and mobile apps with Selenium and Postman, and own the release test plan.');
  await expect(recruiter.getByText('Not allowed')).toHaveCount(0, { timeout: 10_000 });
  await recruiter.getByRole('button', { name: 'Publish' }).click();
  await expect(recruiter.getByText(/Job published/)).toBeVisible();
  await main.getByText(title, { exact: true }).first().click();
  await expect(recruiter).toHaveURL(/#\/recruiter\/jobs\/[^/]+$/);
  const jobId = recruiter.url().split('/').pop();

  // A student applies
  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, `/student/jobs/${jobId}`);
  await expect(student.locator('main')).toContainText(title);
  await student.getByRole('button', { name: 'Apply now' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByText(/Application submitted/)).toBeVisible();

  // The recruiter sees the ranked applicant with a screening summary, then rejects with a reason (logged for audit)
  await go(recruiter, `/recruiter/jobs/${jobId}`);
  await expect(main).toContainText('Ayesha Khan', { timeout: 15_000 });
  await expect(recruiter.getByTestId('screening-summary')).toBeVisible({ timeout: 15_000 });
  await recruiter.getByLabel('Stage for Ayesha Khan').selectOption('Rejected');
  const dialog = recruiter.getByRole('dialog');
  await dialog.getByLabel(/Reason \(required/).selectOption('Skills mismatch');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(recruiter.getByText(/rejected · reason logged/)).toBeVisible();

  // The student's application shows the decision
  await go(student, '/student/applications');
  await student.getByRole('button', { name: 'Closed', exact: true }).click(); // decided applications move to Closed
  const row = student.locator('main').getByText(title).first();
  await expect(row).toBeVisible();
  await expect(student.locator('main')).toContainText(/Not selected|Rejected/);
});
