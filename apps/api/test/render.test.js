// Single-service hosting (Render's free plan): files kept in MongoDB, the web app served by the API, and settings
// taken from Render's environment.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import mongoose from 'mongoose';
import { api, dbUri, useDatabase, login, lastEmailTo, ACCOUNTS } from './helpers.js';
import { User } from '../src/models/index.js';
import { ensureBootstrapAdmin } from '../src/lib/bootstrapAdmin.js';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');

describe.skipIf(!dbUri)('files stored in MongoDB (STORAGE_DRIVER=db)', () => {
  useDatabase();
  const before = config.STORAGE_DRIVER;
  afterAll(() => { config.STORAGE_DRIVER = before; });

  it('stores an upload in GridFS, serves it through a signed link and deletes it', async () => {
    config.STORAGE_DRIVER = 'db';
    const { token } = await login('hr@quantix-global.example.net');
    const up = await api().post('/api/files').set('Authorization', `Bearer ${token}`).field('purpose', 'verification-document').attach('file', PDF, 'ntn.pdf');
    expect(up.status).toBe(201);
    const stored = await mongoose.connection.db.collection('uploads.files').find({}).toArray();
    expect(stored).toHaveLength(1);

    const { body } = await api().get(`/api/files/${up.body.file.id}/url`).set('Authorization', `Bearer ${token}`);
    const dl = await api().get(body.url);
    expect(dl.status).toBe(200);
    expect(Buffer.compare(dl.body, PDF)).toBe(0);
    expect((await api().get(body.url.replace(/sig=[^&]+/, 'sig=tampered'))).status).toBe(403);

    expect((await api().delete(`/api/files/${up.body.file.id}`).set('Authorization', `Bearer ${token}`)).status).toBe(204);
    expect(await mongoose.connection.db.collection('uploads.files').countDocuments()).toBe(0);
    expect(await mongoose.connection.db.collection('uploads.chunks').countDocuments()).toBe(0);
  });
});

describe.skipIf(!dbUri)('first super admin from BOOTSTRAP_ADMIN_EMAIL', () => {
  useDatabase();

  it('does nothing while an admin exists', async () => {
    expect(await ensureBootstrapAdmin('owner@ci.test')).toBeNull();
    expect(await User.exists({ email: 'owner@ci.test' })).toBeNull();
  });

  it('creates a verified admin with no known password and emails a reset link; only once', async () => {
    await User.deleteMany({ role: 'admin' });
    expect(await ensureBootstrapAdmin(ACCOUNTS.student)).toBeNull(); // an existing account is never taken over
    const user = await ensureBootstrapAdmin(' Owner@CI.test ');
    expect(user).toMatchObject({ email: 'owner@ci.test', role: 'admin', emailVerified: true, status: 'active' });
    const mail = lastEmailTo('owner@ci.test');
    expect(mail.kind).toBe('auth.reset');
    const token = new URL(mail.link.replace('/#/', '/')).searchParams.get('token');
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'Admin-pass-123' })).status).toBeLessThan(300);
    expect((await login('owner@ci.test', 'Admin-pass-123')).user.role).toBe('admin');
    expect(await ensureBootstrapAdmin('second@ci.test')).toBeNull();
  });
});

describe('web app served by the API (WEB_DIST)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hiremind-web-'));
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  const before = config.WEB_DIST;
  config.WEB_DIST = dir;
  const web = createApp();
  config.WEB_DIST = before;

  it('serves index.html at / and any non-API path, never cached and without the API CSP', async () => {
    for (const p of ['/', '/student/jobs']) {
      const r = await request(web).get(p);
      expect(r.status).toBe(200);
      expect(r.text).toContain('id="root"');
      expect(r.headers['cache-control']).toBe('no-cache');
      expect(r.headers['content-security-policy']).toBeUndefined();
      expect(r.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('caches hashed assets for a year', async () => {
    const r = await request(web).get('/assets/index-abc123.js');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toContain('immutable');
  });

  it('keeps API 404s as JSON and API security headers', async () => {
    const r = await request(web).get('/api/nope');
    expect(r.status).toBe(404);
    expect(r.body.error).toBeTruthy();
    expect((await request(web).get('/api/health')).headers['content-security-policy']).toMatch(/default-src 'self'/);
  });
});

describe('Render environment', () => {
  const saved = { ...process.env };
  afterAll(() => { process.env = saved; vi.resetModules(); });

  it('uses RENDER_EXTERNAL_URL as the app URL and allowed origin, and reads TRUST_PROXY', async () => {
    delete process.env.APP_URL; delete process.env.CORS_ORIGIN;
    process.env.RENDER_EXTERNAL_URL = 'https://hiremind.onrender.com';
    process.env.TRUST_PROXY = '3';
    vi.resetModules();
    const { config: c } = await import('../src/config.js');
    expect(c.APP_URL).toBe('https://hiremind.onrender.com');
    expect(c.CORS_ORIGIN).toBe('https://hiremind.onrender.com');
    expect(c.TRUST_PROXY).toBe(3);
  });

  it('lets explicit settings win', async () => {
    process.env.RENDER_EXTERNAL_URL = 'https://hiremind.onrender.com';
    process.env.APP_URL = 'https://hiremind.example.com';
    process.env.TRUST_PROXY = 'true';
    process.env.MAIL_FROM = ' me@gmail.com ';
    vi.resetModules();
    const { config: c } = await import('../src/config.js');
    expect(c.APP_URL).toBe('https://hiremind.example.com');
    expect(c.TRUST_PROXY).toBe(true);
    expect(c.MAIL_FROM).toBe('HireMind AI <me@gmail.com>');
  });
});
