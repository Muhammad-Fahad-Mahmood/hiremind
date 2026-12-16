// Phase 11 security checklist, as tests: headers, CORS, rate limits, operator injection, uploads, error leakage.
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, dbUri, useDatabase, login as signIn, ACCOUNTS } from './helpers.js';

const login = async (_app, who) => (await signIn(ACCOUNTS[who])).token;

describe.skipIf(!dbUri)('HTTP hardening', () => {
  useDatabase();
  it('sends security headers and hides the framework', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(r.headers['strict-transport-security']).toMatch(/max-age=/);
    expect(r.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(r.headers['referrer-policy']).toBe('no-referrer');
  });
  it('allows the web origin and no other for credentialed requests', async () => {
    const ok = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('rate-limits with standard headers', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['ratelimit-limit'] || r.headers['ratelimit-policy']).toBeTruthy();
  });
  it('rejects oversized JSON bodies', async () => {
    const r = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(1_100_000) }));
    expect(r.status).toBe(413);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.js:\d+/); // no stack traces
  });
  it('malformed JSON is a 400 that doesn’t echo parser internals', async () => {
    const r = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('BAD_JSON');
    expect(r.body.error.message).not.toMatch(/position|JSON\.parse|Unexpected/);
  });
  it('unknown routes return JSON 404 without internals', async () => {
    const r = await request(app).get('/api/does-not-exist');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
  });
});

describe.skipIf(!dbUri)('NoSQL operator injection', () => {
  useDatabase();
  it('login with an operator instead of a password is rejected, not evaluated', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'ayesha.khan@mail.example.com', password: { $ne: null } });
    expect(r.status).toBe(400);
    const r2 = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: 'Demo@12345' });
    expect(r2.status).toBe(400);
  });
  it('operators in query strings stay strings', async () => {
    const t = await login(app, 'admin');
    const r = await request(app).get('/api/admin/audit?actorRole[$ne]=nobody').set('Authorization', `Bearer ${t}`);
    expect(r.status).toBeLessThan(500);
    const all = await request(app).get('/api/admin/audit').set('Authorization', `Bearer ${t}`);
    if (r.status === 200) expect(r.body.total ?? r.body.items?.length).toBeLessThanOrEqual(all.body.total ?? all.body.items?.length);
  });
  it('nested operators and prototype keys in bodies are rejected', async () => {
    const t = await login(app, 'student');
    for (const body of [{ headline: 'x', skills: [{ $where: 'sleep(1000)' }] }, JSON.parse('{"__proto__": {"admin": true}}'), { constructor: { prototype: { x: 1 } } }]) {
      const r = await request(app).patch('/api/me/profile').set('Authorization', `Bearer ${t}`).send(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
  });
  it('repeated query keys become one comma list instead of crashing', async () => {
    const t = await login(app, 'recruiter');
    const r = await request(app).get('/api/interviews?status=Scheduled&status=Completed').set('Authorization', `Bearer ${t}`);
    expect(r.status).toBe(200);
  });
});

describe.skipIf(!dbUri)('Uploads', () => {
  useDatabase();
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');
  it('an executable renamed to .pdf is rejected by its content', async () => {
    const t = await login(app, 'student');
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);
    const r = await request(app).post('/api/files').set('Authorization', `Bearer ${t}`).field('purpose', 'resume').attach('file', exe, 'cv.pdf');
    expect(r.status).toBe(400);
  });
  it('a path in the file name is never used as a storage path', async () => {
    const t = await login(app, 'student');
    const r = await request(app).post('/api/files').set('Authorization', `Bearer ${t}`).field('purpose', 'resume').attach('file', PDF, '../../etc/passwd.pdf');
    expect(r.status).toBe(201);
    const { File } = await import('../src/models/File.js');
    const f = await File.findById(r.body.file?.id || r.body.id);
    expect(f.storageKey).not.toMatch(/\.\.|passwd/);
    expect(f.originalName).not.toMatch(/[\\/]/);
  });
});
