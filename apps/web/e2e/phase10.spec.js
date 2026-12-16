import { test, expect } from '@playwright/test';
import { signIn, signInAs, go, newPage } from './helpers';

// Phase 10 (M4): analytics, fairness, reports and admin operations, all on live data. Every test restores what it
// changes (tests run one at a time against the same database).

test('W6: admin overview: KPIs, briefing and queues come from the API', async ({ page }) => {
  await signInAs(page, 'admin');
  await expect(page.getByTestId('admin-kpis')).toContainText('Students');
  await expect(page.getByTestId('admin-kpis')).not.toContainText('—', { timeout: 15_000 });
  await expect(page.getByTestId('briefing')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Job posts held for review')).toBeVisible();
});

test('recruiter analytics: KPIs, funnel, insights and the fairness report', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/analytics');
  await page.getByLabel('Period').selectOption('52');
  const kpis = page.getByTestId('analytics-kpis');
  await expect(kpis).toContainText('Applications');
  const applied = Number((await page.getByTestId('funnel').locator('div').filter({ hasText: /^Applied/ }).first().innerText()).match(/\d+/)[0]);
  expect(applied).toBeGreaterThan(5);
  await expect(kpis.getByText(String(applied), { exact: true })).toBeVisible();
  await expect(page.getByTestId('recruiter-insights')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Fairness report/ }).click();
  const f = page.getByTestId('fairness');
  await expect(f).toContainText('Selection rate by self-declared gender');
  await expect(f).toContainText('Not disclosed');
  await expect(f).toContainText(/Within the four-fifths rule|Review needed|Not enough declared data/);
  await page.getByLabel('Dimension').selectOption('firstGeneration');
  await expect(f).toContainText('first-generation graduate');
});

test('reports: CSV download and a weekly schedule', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/reports');
  const row = page.getByTestId('report-funnel');
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('hiremind-funnel.csv');
  const csv = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  expect(csv).toContain('Job,Status,Applied');
  await row.getByLabel('Schedule Hiring funnel by job').selectOption('weekly');
  await expect(page.getByText('Hiring funnel by job: emailed weekly')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('report-funnel').getByLabel('Schedule Hiring funnel by job')).toHaveValue('weekly');
  await page.getByTestId('report-funnel').getByLabel('Schedule Hiring funnel by job').selectOption('');
  await expect(page.getByText('schedule stopped')).toBeVisible();
});

test('a feature turned off in Configuration disappears for users, and comes back', async ({ browser }) => {
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/config');
  const flag = admin.getByRole('switch', { name: 'Natural-language talent search' });
  await expect(flag).toHaveAttribute('aria-checked', 'true');
  await flag.click();
  await admin.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin.getByText('Configuration saved')).toBeVisible();

  const rec = await newPage(browser);
  await signInAs(rec, 'recruiter');
  await go(rec, '/recruiter/candidates');
  await expect(rec.getByTestId('feature-off')).toContainText('AI talent search is turned off');

  await admin.reload();
  await admin.getByRole('switch', { name: 'Natural-language talent search' }).click();
  await admin.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin.getByText('Configuration saved')).toBeVisible();
  await go(admin, '/admin/audit');
  await expect(admin.locator('main')).toContainText('config.update');

  await rec.reload();
  await go(rec, '/recruiter/candidates');
  await expect(rec.getByTestId('feature-off')).toHaveCount(0);
});

test('subscriptions: a cancelled plan limits publishing until reactivated', async ({ browser }) => {
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/subscriptions');
  const row = admin.getByTestId('subscription-row').filter({ hasText: 'Nexora Technologies' });
  await row.getByRole('button', { name: 'Edit' }).click();
  await admin.getByLabel('Status').selectOption('cancelled');
  await admin.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(admin.getByText('Nexora Technologies: Growth · Cancelled')).toBeVisible();

  const rec = await newPage(browser);
  await signInAs(rec, 'recruiter');
  await go(rec, '/recruiter/settings');
  await rec.getByRole('button', { name: /AI & plan/ }).click();
  await expect(rec.getByTestId('plan-usage')).toContainText('cancelled');
  await go(rec, '/recruiter/jobs');
  const draft = rec.locator('tr', { hasText: 'Draft' }).first();
  await draft.getByRole('button', { name: /Actions/ }).click();
  await rec.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(rec.getByText(/Free plan allows 3 active jobs/)).toBeVisible();

  await admin.reload();
  await admin.getByTestId('subscription-row').filter({ hasText: 'Nexora Technologies' }).getByRole('button', { name: 'Edit' }).click();
  await admin.getByLabel('Status').selectOption('active');
  await admin.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(admin.getByText('Nexora Technologies: Growth · Active')).toBeVisible();
});

test('roles editor: change a permission, then reset all', async ({ page }) => {
  await signInAs(page, 'admin');
  await go(page, '/admin/roles');
  const box = page.getByLabel('Interviewer: applicant.view');
  await expect(box).not.toBeChecked();
  await expect(page.getByLabel('Super Admin: platform.config')).toBeDisabled();
  await box.check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Permissions saved')).toBeVisible();
  await expect(page.getByTestId('roles-matrix')).toContainText('custom');
  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect(page.getByText('All roles reset')).toBeVisible();
  await expect(page.getByLabel('Interviewer: applicant.view')).not.toBeChecked();
});

test('announcement reaches students in-app; email delivery is listed', async ({ browser }) => {
  const title = `Maintenance ${Date.now().toString(36)}`;
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/notifications');
  await admin.getByLabel('Audience').selectOption('students');
  await admin.getByLabel('Channel').selectOption('inapp');
  await admin.getByLabel('Title').fill(title);
  await admin.getByLabel('Message').fill('HireMind will be unavailable on Sunday 02:00–02:30 PKT.');
  await admin.getByRole('button', { name: 'Send', exact: true }).click();
  await admin.getByRole('button', { name: /^Send to \d+/ }).click();
  await expect(admin.getByText(/Announcement sent to \d+ people/)).toBeVisible();
  await expect(admin.locator('main')).toContainText(title);
  await admin.getByRole('button', { name: 'System emails' }).click();
  await expect(admin.locator('main')).toContainText('Application status changed');

  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, '/student/notifications');
  await expect(student.locator('main')).toContainText(title);
});

test('student diversity data: only with consent, saved, deleted when consent is withdrawn', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/settings');
  await page.getByRole('button', { name: 'Privacy' }).click();
  const toggle = page.getByRole('switch', { name: 'Share optional diversity data for fairness monitoring' });
  await expect(page.getByTestId('diversity-data')).toHaveCount(0);
  await toggle.click();
  await expect(page.getByTestId('diversity-data')).toBeVisible();
  await page.getByLabel('Gender').selectOption('Woman');
  await expect(page.getByText('Saved').last()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Privacy' }).click();
  await expect(page.getByLabel('Gender')).toHaveValue('Woman');
  await page.getByRole('switch', { name: 'Share optional diversity data for fairness monitoring' }).click();
  await expect(page.getByTestId('diversity-data')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Share optional diversity data for fairness monitoring' }).click();
  await expect(page.getByLabel('Gender')).toHaveValue('Prefer not to say'); // the old answer was deleted
  await page.getByRole('switch', { name: 'Share optional diversity data for fairness monitoring' }).click();
});

test('AI operations, system activity and security pages show live state', async ({ page }) => {
  await signInAs(page, 'admin');
  await go(page, '/admin/ai-ops');
  await expect(page.getByTestId('ai-ops-stats')).toContainText('AI calls this month');
  await expect(page.locator('main')).toContainText('Component versions');
  await expect(page.locator('main')).toContainText('matching: 2.1.0');
  await expect(page.getByTestId('ai-evaluation')).toContainText('Ranking (C4)'); // Phase 11 evaluation results
  await go(page, '/admin/activity');
  const health = page.getByTestId('service-health');
  await expect(health).toContainText('MongoDB');
  await expect(health).toContainText('AI service');
  await go(page, '/admin/security');
  await page.getByLabel('Lock after failed sign-ins in a row').fill('6');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Security settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Lock after failed sign-ins in a row')).toHaveValue('6');
  await page.getByLabel('Lock after failed sign-ins in a row').fill('5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Security settings saved')).toBeVisible();
});

test('locked account: too many wrong passwords, then an admin unlocks it', async ({ browser }) => {
  const email = 'hamza.siddiqui@mail.example.com';
  const p = await newPage(browser);
  for (let i = 0; i < 5; i += 1) await signIn(p, email, 'Wrong-password-1');
  await expect(p.getByText(/Too many failed sign-ins/)).toBeVisible();
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/users');
  await admin.getByPlaceholder('Name or email').fill('hamza');
  const row = admin.locator('tr', { hasText: email });
  await expect(row).toContainText('Locked');
  await row.getByRole('button', { name: /Actions for/ }).click();
  await admin.getByText('Unlock sign-in').click();
  await expect(admin.getByText(/can sign in again/)).toBeVisible();
  await signIn(p, email);
  await expect(p).toHaveURL(/#\/student/);
});
