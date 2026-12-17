// Creates the platform's super admin (the app has no sign-up for admins), or promotes an existing account.
//   npm run create-admin -w @hiremind/api -- --email admin@example.com --name "Platform Admin"
//   docker compose exec api node src/scripts/create-admin.js --email admin@example.com --name "Platform Admin"
// The password is asked for on the terminal and not shown (or read from ADMIN_PASSWORD, for automation).
// --promote turns an existing student account with that email into an admin instead of refusing.
import readline from 'node:readline';
import { connectDb, disconnectDb } from '../db.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { hashPassword, passwordSchema } from '../lib/password.js';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const has = (k) => process.argv.includes(`--${k}`);

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); else if (s.includes('\n')) rl.output.write('\n'); };
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
    muted = true;
  });
}

async function main() {
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim() || 'Platform Admin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Give a valid --email.');

  await connectDb();
  const existing = await User.findOne({ email });
  if (existing?.role === 'admin') { console.log(`${email} is already a super admin. Nothing changed.`); return; }
  if (existing && existing.role !== 'student') throw new Error(`${email} is a ${existing.role} account. Use a different email for the admin.`);
  if (existing && !has('promote')) throw new Error(`${email} already has a student account. Add --promote to make it the admin, or use another email.`);

  let password;
  if (!existing) {
    password = process.env.ADMIN_PASSWORD || await askHidden('Password for the admin (not shown): ');
    const again = process.env.ADMIN_PASSWORD || await askHidden('Repeat the password: ');
    if (password !== again) throw new Error('The passwords don’t match.');
    const ok = passwordSchema.safeParse(password);
    if (!ok.success) throw new Error(ok.error.issues.map((i) => i.message).join('; '));
  }

  const user = existing || new User({ email, name, passwordHash: await hashPassword(password), passwordChangedAt: new Date() });
  Object.assign(user, { role: 'admin', companyId: null, companyRole: null, emailVerified: true, status: 'active' });
  await user.save();
  await AuditLog.create({ actorId: null, actorName: 'System (create-admin)', actorRole: 'system', action: existing ? 'admin.promote' : 'admin.create',
    targetType: 'user', targetId: String(user._id), target: email });
  console.log(`${existing ? 'Promoted' : 'Created'} super admin ${email}. Sign in at the web app; you'll land on the admin panel.`);
}

main()
  .then(() => disconnectDb())
  .catch(async (e) => { console.error(`create-admin: ${e.message}`); await disconnectDb().catch(() => {}); process.exit(1); });
