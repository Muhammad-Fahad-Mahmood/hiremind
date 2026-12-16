import { test, expect } from '@playwright/test';
import { routes } from './routes';
import { signInAs, go } from './helpers';

// Signs in once per panel, then opens every page of that panel. Fails on any uncaught error, an empty render, a server
// error from the API, or anything that says the page is a demo or prototype (M4: every page runs on real data).
const DEMO_WORDS = /demo page|prototype|demo data|isn’t saved yet|aren’t saved yet|not saved yet/i;
for (const panel of ['student', 'recruiter', 'admin']) {
  test(`every ${panel} page renders from the live API`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) errors.push(`${page.url()}: ${r.status()} ${r.url()}`); });
    await signInAs(page, panel);
    for (const r of routes[panel]) {
      await go(page, `/${panel}${r}`);
      await page.waitForTimeout(400);
      const text = await page.locator('main').innerText();
      expect(text.trim().length, `/${panel}${r} rendered almost nothing`).toBeGreaterThan(40);
      expect(text, `/${panel}${r} still shows demo or prototype wording`).not.toMatch(DEMO_WORDS);
      await expect(page.getByTestId('demo-banner')).toHaveCount(0);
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
