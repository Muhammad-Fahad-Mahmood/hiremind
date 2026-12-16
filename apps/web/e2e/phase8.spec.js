import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

// Phase 8 / Milestone 3. Times are Pakistan time; the interview is set 10 minutes ahead so feedback can be given
// right away (scorecards open 15 minutes before the start).
const pkt = (ms) => { const d = new Date(Date.now() + ms); return { date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }), time: d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }; };

test('W1 (M3): apply → AI-ranked review → interview → confirm & prep → messages → scorecard → offer → hired → audit trail', async ({ browser }) => {
  test.setTimeout(180_000);
  const name = 'Hira Saleem';
  const student = await newPage(browser);
  await registerStudent(student, name, unique('hira.w1'));
  await go(student, '/student/jobs/job-102');
  await student.getByRole('button', { name: 'Apply now' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Submit application' }).click();
  await expect(student.getByText('Application submitted')).toBeVisible();

  // Recruiter: the applicant is in the AI-ranked list with a server screening summary; open the cited evaluation.
  const rec = await newPage(browser);
  await signInAs(rec, 'recruiter');
  await go(rec, '/recruiter/jobs/job-102');
  await expect(rec.getByTestId('screening-summary')).toBeVisible({ timeout: 20_000 });
  await expect(rec.locator('main')).toContainText(name, { timeout: 10_000 });
  await rec.locator('main').getByText(name).first().click();
  await rec.getByRole('button', { name: 'Open full profile' }).click();
  await expect(rec.getByText('Candidate evaluation')).toBeVisible({ timeout: 10_000 });

  // Schedule the interview (moves the application to Interview, emails an .ics invite).
  const when = pkt(10 * 60000);
  await rec.getByRole('button', { name: /Schedule interview/ }).first().click();
  const dlg = rec.getByRole('dialog');
  await dlg.getByLabel('Interview date').fill(when.date);
  await dlg.getByLabel('Interview time').fill(when.time);
  await dlg.getByRole('button', { name: 'Schedule & send invite' }).click();
  await expect(rec.getByText(/Interview scheduled/)).toBeVisible();

  // Student: notified; confirms; sees AI prep built from the job and their profile.
  await go(student, '/student/interviews');
  await expect(student.getByTestId('interview-detail')).toContainText('Frontend Engineer', { timeout: 10_000 });
  await expect(student.getByTestId('interview-detail')).toContainText(when.time);
  await student.getByRole('button', { name: 'Confirm attendance' }).click();
  await expect(student.getByText(/Attendance confirmed/)).toBeVisible();
  await expect(student.getByText(/Why it may come up:/).first()).toBeVisible({ timeout: 15_000 });

  // Messages: the recruiter sends an AI draft (edited), the student replies.
  await go(rec, '/recruiter/messages');
  await rec.getByRole('button', { name: 'New message' }).click();
  const nm = rec.getByRole('dialog');
  const value = await nm.locator('option', { hasText: name }).first().getAttribute('value');
  await nm.locator('select').selectOption(value);
  await nm.getByRole('button', { name: 'AI draft' }).click();
  await expect(nm.getByLabel('New message text')).toHaveValue(/^Hi Hira/, { timeout: 10_000 });
  await nm.getByLabel('New message text').fill('Hi Hira, looking forward to our interview today. See you on the call.\n\nBilal');
  await nm.getByRole('button', { name: 'Send' }).click();
  await expect(rec.getByText('Message sent')).toBeVisible();
  await go(student, '/student/messages');
  await expect(student.getByTestId('messages')).toContainText('looking forward to our interview today', { timeout: 15_000 });
  await student.getByLabel('Message', { exact: true }).fill('Thank you, see you then!');
  await student.getByRole('button', { name: 'Send message' }).click();
  await expect(student.getByTestId('messages')).toContainText('Thank you, see you then!');

  // Scorecard (criteria from the job's must-haves), then Offer → Hired.
  await go(rec, '/recruiter/interviews');
  const row = rec.locator('[data-testid^="iv-"]', { hasText: name }).first();
  await expect(row).toContainText('Confirmed', { timeout: 10_000 });
  await row.getByRole('button', { name: 'Submit feedback' }).click();
  const sc = rec.getByRole('dialog');
  await expect(sc.getByRole('button', { name: /: 4 of 5$/ }).first()).toBeVisible({ timeout: 15_000 });
  for (const b of await sc.getByRole('button', { name: /: 4 of 5$/ }).all()) await b.click();
  await sc.getByLabel('Scorecard notes').fill('Built a clear component structure and explained trade-offs well.');
  await sc.getByRole('button', { name: 'Submit scorecard' }).click();
  await expect(rec.getByText('Scorecard submitted')).toBeVisible();
  await go(rec, '/recruiter/jobs/job-102');
  await rec.getByLabel(`Stage for ${name}`).selectOption('Offer');
  await expect(rec.getByText('Moved to Offer')).toBeVisible();
  await rec.getByLabel(`Stage for ${name}`).selectOption('Hired');
  await expect(rec.getByText('Moved to Hired')).toBeVisible();

  // Student sees the outcome (after a reload: it's in the database).
  await student.reload();
  await go(student, '/student/applications');
  await student.getByRole('button', { name: 'Closed' }).click().catch(() => {});
  await expect(student.locator('main')).toContainText('Hired', { timeout: 10_000 });

  // Admin: the whole trail is in the audit log.
  const admin = await newPage(browser);
  await signInAs(admin, 'admin');
  await go(admin, '/admin/audit');
  for (const action of ['interview.schedule', 'scorecard.submit']) {
    await admin.getByPlaceholder('Actor, action or target').fill(action);
    await expect(admin.locator('main code', { hasText: action }).first()).toBeVisible({ timeout: 10_000 });
  }
});

test('W4: talent search: chips can be edited, protected searches are blocked, a talent-pool student is invited', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/candidates');
  const box = page.getByLabel('Describe who you’re looking for');
  await box.fill('young male developers');
  await box.press('Enter');
  await expect(page.getByTestId('search-blocked')).toContainText('protected characteristic');

  await box.fill('Node.js developers in Lahore');
  await box.press('Enter');
  const chips = page.getByTestId('search-chips');
  await expect(chips).toContainText('Skill: Node.js', { timeout: 20_000 });
  await expect(chips).toContainText('City: Lahore');
  const before = await page.getByTestId('search-result').count();
  await chips.getByText('City: Lahore').locator('button').click();
  await expect(chips).not.toContainText('City: Lahore');
  expect(await page.getByTestId('search-result').count()).toBeGreaterThanOrEqual(before);

  const invite = page.getByRole('button', { name: 'Invite to apply' }).first();
  if (await invite.count()) {
    await invite.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(/Invitation sent to/)).toBeVisible();
  }
});

test('rediscovery: talent-pool fits for a job, opened from the candidates page', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/candidates?job=job-101');
  await expect(page.getByText(/Talent-pool fits for/)).toBeVisible();
  await expect(page.getByText(/Checking the talent pool/)).toHaveCount(0, { timeout: 20_000 });
});

test('recruiter overview: priorities and numbers come from the live pipeline', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await expect(page.getByTestId('priorities')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('priorities')).toContainText(/awaiting review/);
  await expect(page.locator('main')).not.toContainText('Docker is the top gap for Backend'); // prototype text is gone unless it's true
  await expect(page.getByText('Median time to shortlist')).toBeVisible();
});

test('email templates are saved and survive a reload', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/settings');
  await page.getByRole('button', { name: /Email templates|Templates/ }).click();
  const first = page.getByTestId('template').first();
  const body = `Hi {{first_name}}, thanks for applying (${Date.now().toString(36)}).`;
  await first.getByLabel('Template body').fill(body);
  await first.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Template saved')).toBeVisible();
  await page.reload();
  await go(page, '/recruiter/settings');
  await page.getByRole('button', { name: /Email templates|Templates/ }).click();
  await expect(page.getByTestId('template').first().getByLabel('Template body')).toHaveValue(body);
});
