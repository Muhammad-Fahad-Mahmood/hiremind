import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

const JD = `Junior Data Analyst
Datavine is looking for a Junior Data Analyst to join our Islamabad analytics team.

What we're looking for
You are comfortable writing SQL and building dashboards in Power BI, and you use Excel every day. Some Python (Pandas) is required.

Bonus points
Tableau or Looker experience; a degree in Statistics or Computer Science.

This is a hybrid role.`;

test('M2: a recruiter pastes a JD, the AI extracts requirements, bias is caught, requirements are confirmed, the job is published', async ({ browser }) => {
  const page = await newPage(browser);
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/jobs/new');
  await page.getByRole('button', { name: 'Paste a job description' }).click();
  await page.getByLabel('Job description text').fill(JD);
  await page.getByRole('button', { name: 'Extract requirements' }).click();
  await expect(page.getByText(/Extracted by (AI|rules).*\d+ must-have and \d+ nice-to-have/)).toBeVisible({ timeout: 20_000 });
  const main = page.locator('main');
  for (const s of ['SQL', 'Power BI', 'Excel', 'Pandas', 'Tableau', 'Looker']) await expect(main).toContainText(s);
  await expect(page.getByLabel('Job title')).toHaveValue('Junior Data Analyst');

  // Bias checker (server lexicon): a blocking phrase disables publishing until it's removed.
  const summary = page.getByLabel('Role summary');
  await summary.fill('We need a young analyst. Male candidates only. You will build dashboards and reports for our operations managers every week.');
  await expect(page.getByText('Not allowed').first()).toBeVisible({ timeout: 10_000 });
  await expect(main).toContainText('“young”');
  await page.getByLabel(/I’ve reviewed these requirements/).check();
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await summary.fill('You will build dashboards and recurring reports in Power BI for our operations managers, and answer their questions with SQL.');
  await expect(page.getByText('Not allowed')).toHaveCount(0, { timeout: 10_000 });

  // Talent pool preview comes from the server (students who opted in).
  await expect(main).toContainText(/students who opted into the talent pool/, { timeout: 10_000 });

  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(/Job published/)).toBeVisible();
  await expect(page).toHaveURL(/#\/recruiter\/jobs$/);
  await expect(main).toContainText('Junior Data Analyst');
});

test('M2: "Generate with AI" drafts a clean job description (template without an AI key)', async ({ browser }) => {
  const page = await newPage(browser);
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/jobs/new');
  await page.getByRole('button', { name: 'Generate with AI' }).click();
  await page.getByRole('button', { name: 'Generate draft' }).click();
  await expect(page.getByLabel('Role summary')).toHaveValue(/Nexora Technologies is hiring/, { timeout: 20_000 });
  await expect(page.locator('main')).toContainText('PostgreSQL');
  await expect(page.getByText(/(Drafted by AI|Template draft)/)).toBeVisible();
  await expect(page.getByLabel(/I’ve reviewed these requirements/)).not.toBeChecked();
});

test('M2: a student adds Docker to their profile and the match score updates', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Ali Raza', unique('ali.match'));
  // Give the new student a backend profile, then compare the score for the Node.js backend job before and after Docker.
  await go(page, '/student/profile');
  await page.getByRole('button', { name: /Skills & certifications/ }).click();
  for (const s of ['Node.js', 'Express.js', 'MongoDB', 'REST APIs', 'Git']) {
    await page.getByPlaceholder('Add a skill, e.g. docker, ReactJS, k8s').fill(s);
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(page.locator('main')).toContainText(s);
  }
  await go(page, '/student/jobs/job-101');
  const score = page.getByTestId('match-score');
  await expect(score).toBeVisible();
  const before = Number(await score.getAttribute('data-total'));
  await expect(page.locator('main')).toContainText('Missing must-have: Docker');

  await go(page, '/student/profile');
  await page.getByRole('button', { name: /Skills & certifications/ }).click();
  await page.getByPlaceholder('Add a skill, e.g. docker, ReactJS, k8s').fill('docker');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(page.getByText('AI normalized “docker” → Docker')).toBeVisible();
  await go(page, '/student/jobs/job-101');
  await expect.poll(async () => Number(await page.getByTestId('match-score').getAttribute('data-total')), { timeout: 10_000 }).toBeGreaterThan(before);
  await expect(page.locator('main')).toContainText('All must-have skills covered');
});

test('M2: recruiters see server-scored applicants with evidence', async ({ browser }) => {
  const page = await newPage(browser);
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/candidates/app-1004');
  await page.getByRole('button', { name: 'Match breakdown' }).click();
  await expect(page.locator('main')).toContainText('Skill coverage');
  await expect(page.locator('main')).toContainText('Associate Software Engineer, Softbridge Solutions'); // evidence for a matched skill
});
