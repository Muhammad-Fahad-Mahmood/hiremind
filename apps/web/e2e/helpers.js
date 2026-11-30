import { expect } from '@playwright/test';

export const DEMO_PASSWORD = 'Demo@12345';
export const ACCOUNTS = { student: 'ayesha.khan@mail.example.com', recruiter: 'bilal.ahmed@nexora.example.com', admin: 'sana.mirza@hiremind.example.com' };
export const HOME = { student: '/student', recruiter: '/recruiter', admin: '/admin' };

export async function signIn(page, email, password = DEMO_PASSWORD, { stay = false } = {}) {
  if (!stay) await page.goto('/#/login');
  await page.getByLabel('Email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function signInAs(page, role) {
  await signIn(page, ACCOUNTS[role]);
  await expect(page).toHaveURL(new RegExp(`#${HOME[role]}`));
  await expect(page.locator('main')).toBeVisible();
}

// Reads the newest email sent to `to` (dev-only API route) and returns its link as an in-app hash path.
export async function emailLink(request, to) {
  for (let i = 0; i < 20; i++) {
    const res = await request.get(`/api/dev/emails?to=${encodeURIComponent(to)}`);
    const { emails } = await res.json();
    if (emails[0]?.link) return emails[0].link.slice(emails[0].link.indexOf('#') + 1);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email for ${to}`);
}

export const go = (page, hashPath) => page.evaluate((h) => { location.hash = h; }, hashPath);
export const unique = (prefix) => `${prefix}.${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@mail.example.com`;

// Registers a new student through the UI and lands on the student panel.
export async function registerStudent(page, name, email, password = 'Strong-pass-2026') {
  await page.goto('/#/register');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('#new-password').fill(password);
  await page.getByRole('button', { name: 'Create student account' }).click();
  await expect(page).toHaveURL(/#\/student/);
}

export const newPage = async (browser) => (await browser.newContext()).newPage();
