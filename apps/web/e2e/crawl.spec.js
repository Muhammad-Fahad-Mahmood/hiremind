import { test, expect } from '@playwright/test';
import { routes } from './routes';
import { signInAs, go } from './helpers';

// Signs in once per panel, then opens every page of that panel and fails on any uncaught error or empty render.
for (const panel of ['student', 'recruiter', 'admin']) {
  test(`every ${panel} page renders`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    await signInAs(page, panel);
    for (const r of routes[panel]) {
      await go(page, `/${panel}${r}`);
      await page.waitForTimeout(350);
      const text = await page.locator('main').innerText();
      expect(text.trim().length, `/${panel}${r} rendered almost nothing`).toBeGreaterThan(40);
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('public pages render', async ({ page }) => {
  for (const r of ['/', '/login', '/register', '/forgot-password']) {
    await page.goto(`/#${r}`);
    await expect(page.locator('body')).toContainText('HireMind');
  }
});
