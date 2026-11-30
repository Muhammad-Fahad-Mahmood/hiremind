import { test, expect } from '@playwright/test';
import { allRoutes } from './routes';

// Loads every page and fails on any uncaught error or empty render.
for (const route of allRoutes) {
  test(`renders ${route}`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/#${route}`);
    await page.waitForSelector(route.startsWith('/student') || route.startsWith('/recruiter') || route.startsWith('/admin') ? 'main' : 'body');
    await page.waitForTimeout(300);
    const text = await page.locator(route.startsWith('/student') || route.startsWith('/recruiter') || route.startsWith('/admin') ? 'main' : 'body').innerText();
    expect(errors, errors.join('\n')).toEqual([]);
    expect(text.trim().length).toBeGreaterThan(40);
  });
}
