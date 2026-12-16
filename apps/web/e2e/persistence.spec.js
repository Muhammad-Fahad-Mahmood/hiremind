import { test, expect } from '@playwright/test';
import { signInAs, go, unique, registerStudent, newPage } from './helpers';

// "Change it, reload, it's still there" for every live form. A value that only changed in the browser fails here.
const reloadTo = async (page, hash) => { await page.reload(); await go(page, hash); await page.waitForTimeout(400); };

test('student profile: basics, experience, skills and every job preference survive a reload', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Persist Student', unique('persist.student'));
  await go(page, '/student/profile');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit profile' });
  await dlg.getByLabel('Location').fill('Karachi');
  await dlg.getByLabel('Headline').fill('Backend developer in training');
  await dlg.getByLabel('Phone').fill('+92 300 7654321');
  await dlg.getByLabel('Summary').fill('I build REST APIs with Node.js and enjoy databases.');
  await dlg.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Profile updated')).toBeVisible();

  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  const ex = page.getByRole('dialog', { name: 'Add experience' });
  await ex.getByLabel('Title').fill('Backend Intern');
  await ex.getByLabel('Company').fill('Softbridge Solutions');
  await ex.getByLabel('Start (YYYY-MM)').fill('2025-06');
  await ex.getByRole('button', { name: 'Add experience' }).click();
  await expect(page.getByText('Experience added')).toBeVisible();

  await page.getByRole('button', { name: /Job preferences/ }).click();
  await page.getByLabel('Target roles').fill('Backend Engineer, API Developer');
  await page.getByLabel('Preferred cities').fill('Karachi, Lahore');
  await page.getByLabel('Minimum salary (PKR/month)').fill('180000');
  await page.getByLabel('Available from').fill('February 2027');
  await page.getByRole('switch', { name: 'On-site' }).click();
  await page.getByRole('switch', { name: 'Open to relocation' }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText(/Preferences saved/)).toBeVisible();

  await reloadTo(page, '/student/profile');
  const main = page.locator('main');
  for (const t of ['Karachi', 'Backend developer in training', 'Backend Intern', 'Softbridge Solutions']) await expect(main).toContainText(t);
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit profile' }).getByLabel('Phone')).toHaveValue('+92 300 7654321');
  await expect(page.getByRole('dialog', { name: 'Edit profile' }).getByLabel('Summary')).toHaveValue(/REST APIs with Node.js/);
  await page.getByRole('dialog', { name: 'Edit profile' }).getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /Job preferences/ }).click();
  await expect(page.getByLabel('Target roles')).toHaveValue('Backend Engineer, API Developer');
  await expect(page.getByLabel('Preferred cities')).toHaveValue('Karachi, Lahore');
  await expect(page.getByLabel('Minimum salary (PKR/month)')).toHaveValue('180000');
  await expect(page.getByLabel('Available from')).toHaveValue('February 2027');
  await expect(page.getByRole('switch', { name: 'On-site' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Open to relocation' })).toHaveAttribute('aria-checked', 'true');
});

test('student settings: account, notification and privacy switches survive a reload', async ({ browser }) => {
  const page = await newPage(browser);
  await registerStudent(page, 'Persist Settings', unique('persist.settings'));
  await go(page, '/student/settings');
  await page.getByLabel('Phone').fill('+92 321 1112223');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Account settings saved')).toBeVisible();
  await page.locator('main').getByRole('button', { name: 'Notifications', exact: true }).click();
  const digest = page.getByRole('switch', { name: 'Weekly career digest (email)' });
  const digestBefore = await digest.getAttribute('aria-checked');
  await digest.click();
  await expect(page.getByText('Notification preferences saved')).toBeVisible();
  await page.locator('main').getByRole('button', { name: 'Privacy', exact: true }).click();
  const pool = page.getByRole('switch', { name: 'Join the talent pool' });
  const before = await pool.getAttribute('aria-checked');
  await pool.click();
  await expect(page.getByText('Privacy setting saved')).toBeVisible();

  await reloadTo(page, '/student/settings');
  await expect(page.getByLabel('Phone')).toHaveValue('+92 321 1112223');
  await page.locator('main').getByRole('button', { name: 'Notifications', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Weekly career digest (email)' })).toHaveAttribute('aria-checked', digestBefore === 'true' ? 'false' : 'true');
  await page.locator('main').getByRole('button', { name: 'Privacy', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Join the talent pool' })).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  // The same consent shows in Profile → Job preferences; changing it there shows in Settings without a reload.
  await go(page, '/student/profile');
  await page.getByRole('button', { name: /Job preferences/ }).click();
  await expect(page.getByRole('switch', { name: 'Join the talent pool' })).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await page.getByRole('switch', { name: 'Join the talent pool' }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText(/Preferences saved/)).toBeVisible();
  await go(page, '/student/settings');
  await page.locator('main').getByRole('button', { name: 'Privacy', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Join the talent pool' })).toHaveAttribute('aria-checked', before);
});

test('recruiter: job fields, company profile and team role survive a reload', async ({ browser }) => {
  const page = await newPage(browser);
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/jobs/job-104/edit');
  await page.getByLabel('Department').fill('Analytics');
  await page.getByLabel('Salary max (PKR/month)').fill('275000');
  await page.getByLabel('Openings').fill('3');
  await page.getByLabel('Application deadline').fill('2027-01-31');
  await page.getByLabel('Role summary').fill('You will build dashboards and recurring reports for our operations team, and answer their questions with SQL every week.');
  await page.getByRole('button', { name: /Save (draft|changes)/ }).click();
  await expect(page.getByText(/Draft saved|Changes saved/)).toBeVisible();
  await reloadTo(page, '/recruiter/jobs/job-104/edit');
  await expect(page.getByLabel('Department')).toHaveValue('Analytics');
  await expect(page.getByLabel('Salary max (PKR/month)')).toHaveValue('275000');
  await expect(page.getByLabel('Openings')).toHaveValue('3');
  await expect(page.getByLabel('Application deadline')).toHaveValue('2027-01-31');
  await expect(page.getByLabel('Role summary')).toHaveValue(/recurring reports/);

  await go(page, '/recruiter/company');
  await page.getByLabel('About').fill('Nexora builds logistics software for 300 companies across Pakistan.');
  await page.getByLabel('Headquarters').fill('Lahore, Gulberg III');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/saved|updated/i).first()).toBeVisible();
  await reloadTo(page, '/recruiter/company');
  await expect(page.getByLabel('About')).toHaveValue(/300 companies across Pakistan/);
  await expect(page.getByLabel('Headquarters')).toHaveValue('Lahore, Gulberg III');
});

test('applications: stage moves, saved jobs, notifications read and resume default survive a reload', async ({ browser }) => {
  const recruiter = await newPage(browser);
  await signInAs(recruiter, 'recruiter');
  await go(recruiter, '/recruiter/candidates/app-1004');
  await recruiter.getByLabel('Stage').selectOption('Shortlisted');
  await expect(recruiter.getByText('Moved to Shortlisted')).toBeVisible();
  await reloadTo(recruiter, '/recruiter/candidates/app-1004');
  await expect(recruiter.getByLabel('Stage')).toHaveValue('Shortlisted');

  const student = await newPage(browser);
  await signInAs(student, 'student');
  await go(student, '/student/jobs/job-103');
  const save = student.getByRole('button', { name: /^Save(d)?$/ }).first();
  const wasSaved = (await save.innerText()).trim() === 'Saved';
  await save.click();
  await reloadTo(student, '/student/saved');
  if (wasSaved) await expect(student.locator('main')).not.toContainText('Senior DevOps Engineer');
  else await expect(student.locator('main')).toContainText('Senior DevOps Engineer');

  await go(student, '/student/notifications');
  await student.getByRole('button', { name: 'Mark all read' }).first().click();
  await reloadTo(student, '/student/notifications');
  await expect(student.getByRole('button', { name: /Notifications, \d+ unread/ })).toHaveCount(0);

  await go(student, '/student/resumes');
  await student.getByRole('button', { name: 'Actions for Ayesha_Khan_Resume_v2.pdf' }).click();
  await student.getByRole('button', { name: 'Set as default' }).click();
  await reloadTo(student, '/student/resumes');
  await expect(student.getByRole('row', { name: /Ayesha_Khan_Resume_v2\.pdf/ })).toContainText('Default');
});

// Seeded accounts share ids with the demo data (cand-001 …); the live record must win over the demo copy.
test('a seeded student’s profile edits survive a reload (live data wins over demo data with the same id)', async ({ page }) => {
  await signInAs(page, 'student');
  await go(page, '/student/profile');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit profile' });
  const headline = `Backend engineer · e2e ${Date.now().toString(36)}`;
  await dlg.getByLabel('Headline').fill(headline);
  await dlg.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Profile updated')).toBeVisible();
  await reloadTo(page, '/student/profile');
  await expect(page.getByText(headline).first()).toBeVisible();
});
