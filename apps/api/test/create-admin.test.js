// The deployment's create-admin command (apps/api/src/scripts/create-admin.js): an empty database gets its first
// super admin, who can then sign in; existing accounts are never silently changed.
import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { User } from '../src/models/User.js';

const run = promisify(execFile);
const script = fileURLToPath(new URL('../src/scripts/create-admin.js', import.meta.url));
const createAdmin = (args, password = 'Admin-Pass-123') => run('node', [script, ...args], {
  env: { ...process.env, MONGODB_URI: dbUri, ADMIN_PASSWORD: password, LOG_LEVEL: 'silent' } })
  .then((r) => ({ code: 0, out: r.stdout }), (e) => ({ code: e.code, out: e.stderr }));

describe.skipIf(!dbUri)('create-admin', () => {
  useDatabase();

  it('creates a verified, active admin who can sign in', async () => {
    const r = await createAdmin(['--email', 'Root@Example.TEST', '--name', 'Root Admin']);
    expect(r.code, r.out).toBe(0);
    const u = await User.findOne({ email: 'root@example.test' });
    expect(u).toMatchObject({ role: 'admin', emailVerified: true, status: 'active', name: 'Root Admin' });
    const { user } = await login('root@example.test', 'Admin-Pass-123');
    expect(user.role).toBe('admin');
  });

  it('refuses a weak password and changes nothing', async () => {
    const r = await createAdmin(['--email', 'weak@example.test'], 'short');
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/at least/);
    expect(await User.exists({ email: 'weak@example.test' })).toBeFalsy();
  });

  it('never turns a recruiter into an admin, and promotes a student only with --promote', async () => {
    expect((await createAdmin(['--email', ACCOUNTS.owner])).code).toBe(1);
    expect((await User.findOne({ email: ACCOUNTS.owner })).role).toBe('recruiter');
    expect((await createAdmin(['--email', ACCOUNTS.student])).out).toMatch(/--promote/);
    expect((await User.findOne({ email: ACCOUNTS.student })).role).toBe('student');
    expect((await createAdmin(['--email', ACCOUNTS.student, '--promote'])).code).toBe(0);
    expect((await User.findOne({ email: ACCOUNTS.student })).role).toBe('admin');
  });
});
