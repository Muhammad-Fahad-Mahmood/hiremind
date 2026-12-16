import { test, expect } from '@playwright/test';
import { signIn, signInAs, emailLink, go, unique, HOME } from './helpers';

test('each role lands on its own panel and can’t open the others', async ({ browser }) => {
  for (const role of ['student', 'recruiter', 'admin']) {
    const page = await (await browser.newContext()).newPage();
    await signInAs(page, role);
    const other = role === 'admin' ? '/student' : '/admin';
    await go(page, other);
    await expect(page).toHaveURL(new RegExp(`#${HOME[role]}`));
    await page.context().close();
  }
});

test('signed-out visitors are sent to sign in and returned afterwards', async ({ page }) => {
  await page.goto('/#/student/settings');
  await expect(page).toHaveURL(/#\/login\?next=/);
  await signIn(page, 'ayesha.khan@mail.example.com', undefined, { stay: true });
  await expect(page).toHaveURL(/#\/student\/settings/);
});

test('a student registers, verifies their email and edits their profile with AI skill normalization', async ({ page, request }) => {
  const email = unique('new.student');
  await page.goto('/#/register');
  await page.getByLabel('Full name').fill('Hassan Raza');
  await page.getByLabel('Email').fill(email);
  await page.locator('#new-password').fill('Strong-pass-2026');
  await page.getByRole('button', { name: 'Create student account' }).click();
  await expect(page).toHaveURL(/#\/student/);
  await expect(page.getByText('Please verify your email')).toBeVisible();

  await go(page, await emailLink(request, email));
  await expect(page.getByText('Your email is verified.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Please verify your email')).toHaveCount(0);

  await go(page, '/student/profile');
  await page.getByRole('button', { name: /Skills & certifications/ }).click();
  await page.getByPlaceholder('Add a skill, e.g. docker, ReactJS, k8s').fill('k8s');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(page.getByText('AI normalized “k8s” → Kubernetes')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Skills & certifications/ }).click();
  await expect(page.locator('main')).toContainText('Kubernetes');
});

test('a recruiter invites a teammate who joins through the email link', async ({ page, browser, request }) => {
  const teammate = `Rida Kamal ${Date.now().toString(36)}`;
  const email = unique('teammate').replace('mail.example.com', 'nexora.example.com');
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/team');
  await page.getByRole('button', { name: 'Invite member' }).click();
  await page.getByPlaceholder('name@company.com').fill(email);
  await page.getByRole('button', { name: 'Send invite' }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();

  const invitee = await (await browser.newContext()).newPage();
  await invitee.goto(`/#${await emailLink(request, email)}`);
  await expect(invitee.getByText('Join Nexora Technologies')).toBeVisible();
  await invitee.getByLabel('Full name').fill(teammate);
  await invitee.locator('#new-password').fill('Strong-pass-2026');
  await invitee.getByRole('button', { name: 'Join team' }).click();
  await expect(invitee).toHaveURL(/#\/recruiter/);

  await page.reload();
  await expect(page.getByText(teammate)).toBeVisible();
});

test('an admin suspends a student with a reason; the student sees it at sign-in; the admin reactivates', async ({ page, browser }) => {
  await signInAs(page, 'admin');
  await go(page, '/admin/users');
  await page.getByPlaceholder('Name or email').fill('kamran');
  await page.getByRole('button', { name: 'Actions for Kamran Yousaf' }).click();
  await page.getByRole('button', { name: 'Suspend', exact: true }).click();
  await page.getByRole('button', { name: 'Suspend account' }).click();
  await expect(page.locator('main')).toContainText('Suspended');

  const student = await (await browser.newContext()).newPage();
  await signIn(student, 'kamran.yousaf@mail.example.com');
  await expect(student.getByRole('alert')).toContainText('suspended');

  await go(page, '/admin/audit');
  await expect(page.locator('main')).toContainText('user.suspended');
  await go(page, '/admin/users');
  await page.getByPlaceholder('Name or email').fill('kamran');
  await page.getByRole('button', { name: 'Actions for Kamran Yousaf' }).click();
  await page.getByRole('button', { name: 'Reactivate' }).click();
  await expect(page.locator('main')).toContainText('Active');
});

test('forgot password → reset link → sign in with the new password', async ({ page, request }) => {
  const email = 'hira.javed@mail.example.com';
  await page.goto('/#/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();
  await go(page, await emailLink(request, email));
  await page.locator('#new-password').fill('Brand-new-pass-7');
  await page.locator('#repeat-password').fill('Brand-new-pass-7');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();
  await signIn(page, email, 'Brand-new-pass-7');
  await expect(page).toHaveURL(/#\/student/);
});

test('protected-attribute candidate search is blocked', async ({ page }) => {
  await signInAs(page, 'recruiter');
  await go(page, '/recruiter/candidates');
  const box = page.getByPlaceholder('Describe who you’re looking for…');
  await box.fill('young male node developers');
  await box.press('Enter');
  await expect(page.getByText('Search blocked')).toBeVisible();
});

test('a recruiter at another company can’t open Nexora’s candidates, applicants or jobs', async ({ page }) => {
  await signIn(page, 'sobia.karim@datavine.example.com');
  await expect(page).toHaveURL(/#\/recruiter/);
  await go(page, '/recruiter/candidates/app-1004');
  await expect(page.locator('main')).toContainText('Application not found.');
  await go(page, '/recruiter/jobs/job-101');
  await expect(page.locator('main')).toContainText('Job not found.');
  await go(page, '/recruiter/jobs/job-101/edit');
  await expect(page.locator('main')).toContainText('Job not found.');
  await go(page, '/recruiter/jobs/new');
  await expect(page.getByLabel('Job title')).toBeVisible(); // creating a job still works
});
