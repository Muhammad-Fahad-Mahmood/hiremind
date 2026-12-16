// Runs against a real MongoDB-compatible database when MONGODB_URI_TEST is set (FerretDB in Claude's sessions, Atlas or local Mongo for you).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connectDb, disconnectDb } from '../src/db.js';
import { seed } from '../src/scripts/seed.js';
import { User, Job, Application, StudentProfile, Company } from '../src/models/index.js';

const uri = process.env.MONGODB_URI_TEST;
describe.skipIf(!uri)('seed (database)', () => {
  beforeAll(async () => { await connectDb(uri); });
  afterAll(async () => { await disconnectDb(); });

  it('loads the prototype data with relations intact, and is repeatable', async () => {
    const first = await seed({ reset: true });
    const second = await seed({ reset: true });
    expect(second).toEqual(first);
    expect(first.companies).toBe(11);
    expect(first.jobs).toBe(15); // 13 prototype jobs + 2 held Brightpath scam posts (Phase 9)
    expect(first.studentprofiles).toBe(15);
    expect(first.applications).toBe(23);

    const ayesha = await User.findOne({ email: 'ayesha.khan@mail.example.com' });
    const backendJob = await Job.findOne({ seedKey: 'job-101' });
    const app = await Application.findOne({ candidateId: ayesha._id, jobId: backendJob._id });
    expect(app.stage).toBe('Screening');
    const profile = await StudentProfile.findById(app.profileId);
    expect(profile.skills).toContain('MongoDB');
    const nexora = await Company.findById(backendJob.companyId);
    expect(nexora.name).toBe('Nexora Technologies');
    expect(await User.countDocuments({ companyId: nexora._id })).toBe(6);
    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
  });
});
