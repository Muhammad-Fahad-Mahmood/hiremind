import { test, expect } from '@playwright/test';
import { signInAs, go } from './helpers';

// Phase 6: ranked applicants with a screening summary, cited evaluations, team notes with @mentions, blind review
// (server-side) and company pipeline stages. Every change is checked again after a reload.
const reloadTo = async (page, hash) => { await page.reload(); await go(page, hash); await page.waitForTimeout(400); };

test('applicants page shows the server screening summary; the candidate page shows a cited evaluation', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/jobs/job-101');
  await expect(page.getByTestId('screening-summary')).toContainText(/\d+ applicants?: \d+ strong, \d+ possible, \d+ weaker fits/);
  await go(page, '/recruiter/candidates/app-1004');
  await expect(page.getByText('Candidate evaluation')).toBeVisible();
  const evidence = page.getByText(/Evidence used \(\d+ items\)/);
  await expect(evidence).toBeVisible({ timeout: 20_000 });
  await evidence.click();
  await expect(page.getByText(/every point must cite these items/)).toBeVisible();
  // advice only: the AI suggests, never rejects
  await expect(page.getByText(/Suggested: |Lower fit for this role/).first()).toBeVisible();
  await expect(page.getByText(/auto-?reject/i)).toHaveCount(0);
});

test('team notes are saved, @mentions notify the teammate, and the activity timeline shows them', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/candidates/app-1004');
  await page.getByRole('button', { name: /Notes & activity/ }).click();
  const text = `E2E note ${Date.now().toString(36)} @Mehwish please review`;
  await page.getByLabel('New note').fill(text);
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Note added · 1 teammate notified')).toBeVisible();
  await reloadTo(page, '/recruiter/candidates/app-1004');
  await page.getByRole('button', { name: /Notes & activity/ }).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.getByText(`Note: ${text}`.slice(0, 86))).toBeVisible();
});

test('blind review hides names everywhere, survives a reload, and switches back', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/jobs/job-101');
  await expect(page.getByText('Ayesha Khan').first()).toBeVisible();
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await expect(page.getByText(/Blind review on/)).toBeVisible();
  await expect(page.getByText('Ayesha Khan')).toHaveCount(0);
  await expect(page.getByText('Candidate 001').first()).toBeVisible();

  await reloadTo(page, '/recruiter/candidates/app-1004');
  await expect(page.getByText(/Blind review is on: name, contact details/)).toBeVisible();
  await expect(page.getByText('Ayesha Khan')).toHaveCount(0);
  await expect(page.getByText('ayesha.khan@mail.example.com')).toHaveCount(0);
  await go(page, '/recruiter/pipeline?job=job-101');
  await expect(page.getByText('Ayesha Khan')).toHaveCount(0);

  await go(page, '/recruiter/jobs/job-101');
  await page.getByRole('button', { name: 'Blind review: on' }).click();
  await expect(page.getByText('Blind review off')).toBeVisible();
  await expect(page.getByText('Ayesha Khan').first()).toBeVisible();
});

test('the owner defines a custom pipeline; the board uses its stages; it survives a reload', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/settings');
  await page.getByRole('button', { name: 'New pipeline' }).click();
  await page.getByLabel('Pipeline name').fill('Engineering E2E');
  await page.getByLabel('Stage 3 name').fill('Technical test');
  await page.getByRole('button', { name: 'Save pipelines' }).click();
  await expect(page.getByText('Pipelines saved')).toBeVisible();
  await page.getByLabel('Default for jobs').check();
  await page.getByRole('button', { name: 'Save pipelines' }).click();
  await expect(page.getByText('Pipelines saved').last()).toBeVisible();

  await reloadTo(page, '/recruiter/settings');
  await expect(page.getByLabel('Pipeline name')).toHaveValue('Engineering E2E');
  await expect(page.getByLabel('Stage 3 name')).toHaveValue('Technical test');
  await expect(page.getByLabel('Default for jobs')).toBeChecked();

  await go(page, '/recruiter/pipeline?job=job-101');
  await expect(page.getByTestId('col-technical-test')).toContainText('Technical test');
  await expect(page.getByText(/Pipeline: Engineering E2E/)).toBeVisible();

  // clean up so other tests see the standard pipeline
  await go(page, '/recruiter/settings');
  await page.getByRole('button', { name: 'Delete pipeline' }).click();
  await page.getByRole('button', { name: 'Save pipelines' }).click();
  await expect(page.getByText('Pipelines saved').last()).toBeVisible();
  await go(page, '/recruiter/pipeline?job=job-101');
  await expect(page.getByTestId('col-interview')).toBeVisible();
});

test('pages that aren’t saved yet say so', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/interviews');
  await expect(page.getByTestId('demo-banner')).toContainText('Demo page.');
  await go(page, '/recruiter/jobs/job-101');
  await expect(page.getByTestId('demo-banner')).toHaveCount(0);
});
