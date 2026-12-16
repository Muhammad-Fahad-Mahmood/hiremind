import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { routes } from './routes';
import { signInAs, go } from './helpers';

// Phase 11 quality gates, on every page of every panel:
//  - accessibility: no serious or critical WCAG 2.1 A/AA violations (axe-core)
//  - responsive: nothing wider than a 360 px phone screen (wide tables scroll inside their own container)
const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

async function audit(page, where) {
  await page.mouse.move(0, 0); // no chart tooltip left open under the pointer
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.recharts-tooltip-wrapper').analyze();
  return r.violations.filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => `${where}: ${v.id} (${v.nodes.length}) ${v.help} — ${v.nodes[0].target.join(' ')}`);
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const panel of ['student', 'recruiter', 'admin']) {
  test(`${panel}: every page is accessible and fits a 360 px screen`, async ({ page }) => {
    test.setTimeout(300_000);
    const problems = [];
    await signInAs(page, panel);
    for (const r of routes[panel]) {
      const where = `/${panel}${r}`;
      await page.setViewportSize(DESKTOP);
      await go(page, where);
      await page.waitForTimeout(500);
      problems.push(...await audit(page, where));
      await page.setViewportSize(PHONE);
      await page.waitForTimeout(300);
      const extra = await overflow(page);
      if (extra > 1) problems.push(`${where}: ${extra}px wider than a 360 px screen`);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
}

test('public pages are accessible and fit a 360 px screen', async ({ page }) => {
  const problems = [];
  for (const r of ['/', '/login', '/register', '/forgot-password']) {
    await page.setViewportSize(DESKTOP);
    await page.goto(`/#${r}`);
    await page.waitForTimeout(400);
    problems.push(...await audit(page, r));
    await page.setViewportSize(PHONE);
    await page.waitForTimeout(200);
    if (await overflow(page) > 1) problems.push(`${r}: wider than a 360 px screen`);
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('pipeline cards can be moved with the keyboard', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/pipeline?job=job-101'); // 13 seeded applicants across the stages
  await expect(page.locator('[data-testid^="card-"]').first()).toBeVisible();
  // Columns in board order; use the first non-empty one before Rejected (moving into Rejected asks for a reason).
  const cols = await page.locator('section[data-testid^="col-"]').evaluateAll((els) => els.map((e) => ({ key: e.dataset.testid, cards: e.querySelectorAll('[data-testid^="card-"]').length })));
  const from = cols.findIndex((c, i) => c.cards > 0 && i < cols.length - 2);
  expect(from, 'a column with a card to move').toBeGreaterThanOrEqual(0);
  const card = page.getByTestId(cols[from].key).locator('[data-testid^="card-"]').first();
  const id = await card.getAttribute('data-testid');
  await card.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByTestId(cols[from + 1].key).getByTestId(id)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '→' })).toBeVisible(); // announced to screen readers
  // the stage menu on the card is reachable from the keyboard on desktop too
  const menu = page.getByTestId(cols[from + 1].key).getByTestId(id).getByRole('combobox');
  await menu.focus();
  await expect(menu).toBeVisible();
  if (from > 0) { // and back, unless it came from Applied (applications can't return to Applied)
    await page.getByTestId(cols[from + 1].key).getByTestId(id).focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(page.getByTestId(cols[from].key).getByTestId(id)).toBeVisible();
  }
});

test('data that fails to load says so and can be retried, instead of looking empty', async ({ page }) => {
  await signInAs(page, 'student');
  let fail = true;
  await page.route(/\/api\/companies\/comp-001$/, (r) => (fail ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"UNAVAILABLE","message":"down"}}' }) : r.continue()));
  await go(page, '/student/companies/comp-001');
  await expect(page.getByTestId('load-error')).toBeVisible({ timeout: 15_000 });
  fail = false;
  await page.getByTestId('load-error').getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('load-error')).toHaveCount(0, { timeout: 15_000 });
});

test('a missing page is not reported as a connection problem', async ({ page }) => {
  await signInAs(page, 'student');
  await page.route(/\/api\/companies\/comp-001$/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"NOT_FOUND","message":"no"}}' }));
  await go(page, '/student/companies/comp-001');
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('load-error')).toHaveCount(0);
});
