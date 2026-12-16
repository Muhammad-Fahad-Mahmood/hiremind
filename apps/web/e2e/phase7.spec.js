import path from 'node:path';
import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

// Phase 7 demo: upload → analysis → accept a rewrite → recommendations change. Every change is checked after a reload.
const FIXTURES = path.resolve(import.meta.dirname, '../../../services/ai/tests/fixtures/resumes');
const reloadTo = async (page, hash) => { await page.reload(); await go(page, hash); await page.waitForTimeout(400); };
const overall = async (page) => Number(await page.getByText('overall', { exact: true }).locator('..').innerText().then((t) => t.match(/\d+/)[0]));

test('an uploaded file gets an ATS score from its layout; the same resume always gets the same score', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Hamza Tariq', unique('hamza.ats'));
  await go(page, '/student/resumes');
  await page.getByTestId('resume-input').setInputFiles(path.join(FIXTURES, '01_single_column.pdf'));
  const review = page.getByRole('dialog', { name: 'Review what AI extracted' });
  await expect(review).toBeVisible({ timeout: 30_000 });
  await review.getByRole('button', { name: 'Confirm & update profile' }).click();
  await expect(page.getByText('Profile updated from your resume')).toBeVisible();

  await go(page, '/student/resume-analysis');
  await expect(page.getByText('ATS compatibility')).toBeVisible();
  await expect(page.getByText('ATS', { exact: true })).toBeVisible({ timeout: 20_000 }); // a real ATS score ring, not "—"
  await page.getByRole('button', { name: /Formatting & ATS parsing/ }).click();
  await expect(page.getByText(/can.t be read by parsing software/)).toBeVisible(); // this PDF's bullets use a symbol font
  const first = await overall(page);
  await reloadTo(page, '/student/resume-analysis');
  await expect(page.getByText('ATS compatibility')).toBeVisible();
  expect(await overall(page)).toBe(first);
});

test('accept a rewrite: placeholders must be filled, the profile changes, and the analysis improves', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/resume-analysis');
  await page.getByRole('button', { name: /Experience/ }).first().click();
  await expect(page.getByText(/Worked on React dashboard.*is vague/)).toBeVisible({ timeout: 20_000 });
  const before = await overall(page);

  await go(page, '/student/resume-improve');
  await page.getByRole('button', { name: /Experience & achievements/ }).click();
  // a suggestion with a [placeholder] can't be accepted until it's filled in
  const tested = page.locator('.card', { hasText: 'Tested API endpoints with Postman' });
  await expect(tested.getByRole('button', { name: 'Accept' })).toBeDisabled();
  await tested.getByRole('textbox').fill('Tested and documented 14 API endpoints with Postman');
  await expect(tested.getByRole('button', { name: 'Accept' })).toBeEnabled();

  const vague = page.locator('.card', { hasText: 'Worked on React dashboard components' });
  await expect(vague.getByRole('textbox')).toHaveValue(/^Built React dashboard components/);
  await vague.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText('Line updated on your profile')).toBeVisible();

  await reloadTo(page, '/student/profile');
  await expect(page.locator('main')).toContainText('Built React dashboard components and reviewed pull requests');
  await go(page, '/student/resume-analysis');
  await page.getByRole('button', { name: /Experience/ }).first().click();
  await expect(page.getByText(/No vague openers/)).toBeVisible({ timeout: 20_000 });
  expect(await overall(page)).toBeGreaterThan(before);
});

test('recommendations: reasons on each pick, thumbs down hides a job and survives a reload', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/jobs');
  await expect(page.getByTestId('reco-reasons').first()).toContainText(/must-have skills/, { timeout: 20_000 });
  const firstTitle = (await page.locator('main a[href*="/student/jobs/"]').first().innerText()).trim();
  await page.getByRole('button', { name: `Fewer like ${firstTitle}` }).first().click();
  await expect(page.getByText('Got it: we’ll show fewer jobs like this')).toBeVisible();
  await expect(page.getByRole('button', { name: `Fewer like ${firstTitle}` })).toHaveCount(0);
  await reloadTo(page, '/student/jobs');
  await expect(page.getByTestId('reco-reasons').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: `Fewer like ${firstTitle}` })).toHaveCount(0);
  // still listed under All jobs (thumbs down only affects recommendations)
  await page.getByRole('button', { name: 'All jobs' }).click();
  await expect(page.locator('main').getByText(firstTitle).first()).toBeVisible();
});

test('career assistant explains the direction with the student’s own evidence and simulates a skill', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/career');
  await expect(page.getByTestId('direction')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Evidence: /)).toBeVisible();
  const whatIf = page.getByRole('button', { name: /What if I add/ }).first();
  await whatIf.click();
  await expect(page.getByTestId('what-if')).toContainText(/your strong matches go from \d+ to \d+/, { timeout: 20_000 });
  await expect(page.getByTestId('what-if')).toContainText('→');
});

test('Job Match Lab reads a pasted job description on the server, including inline nice-to-haves', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/match-lab');
  await page.getByRole('button', { name: /Paste a job description/ }).click();
  await page.getByRole('button', { name: 'Use sample' }).click();
  await page.getByRole('button', { name: 'Analyze my fit' }).click();
  await expect(page.getByText('Requirements the AI extracted')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Redis · nice')).toBeVisible(); // "Kafka or Redis is a plus" is a nice-to-have, not a must-have
  await expect(page.getByText('AWS · nice')).toBeVisible();
});

test('the overview shows the live resume score and picks', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student');
  await expect(page.getByText('Resume score', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Rewrite your summary')).toHaveCount(0); // the prototype's fixed advice is gone
  await expect(page.getByText('Your career snapshot')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Summary is your lowest section (64)');
});
