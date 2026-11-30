import { test, expect } from '@playwright/test';

const go = (page, r) => page.evaluate((h) => { location.hash = h; }, r);

// Cross-panel journey carried over from the prototype; becomes a live-API test in Phase 3.
test('student applies and the recruiter sees the applicant', async ({ page }) => {
  await page.goto('/#/student/jobs/job-102');
  await page.getByRole('button', { name: 'Apply now' }).click();
  await page.getByRole('button', { name: 'Submit application' }).click();
  await go(page, '/recruiter/jobs/job-102');
  await expect(page.locator('main')).toContainText('Ayesha Khan');
});

test('protected-attribute search is blocked', async ({ page }) => {
  await page.goto('/#/recruiter/candidates');
  const box = page.getByPlaceholder('Describe who you’re looking for…');
  await box.fill('young male node developers');
  await box.press('Enter');
  await expect(page.getByText('Search blocked')).toBeVisible();
});
