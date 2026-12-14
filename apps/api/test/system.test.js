import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { requestId } from '../src/middleware/requestId.js';
import { validate } from '../src/middleware/validate.js';
import { errorHandler } from '../src/middleware/errors.js';
import { forbidden } from '../src/lib/errors.js';

const app = createApp();

describe('GET /api/health', () => {
  it('returns status, version and dependency states', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: expect.stringMatching(/up|down/), ai: expect.stringMatching(/up|down/) });
    expect(res.body.version).toBe('0.10.0');
  });
  it('sets a request id, and keeps a valid incoming one', async () => {
    const a = await request(app).get('/api/health');
    expect(a.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);
    const b = await request(app).get('/api/health').set('X-Request-Id', 'abc12345-test');
    expect(b.headers['x-request-id']).toBe('abc12345-test');
  });
  it('sends security headers and no x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('error handling', () => {
  it('returns the standard error shape for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
  });
  it('rejects malformed JSON with 400', async () => {
    const res = await request(app).post('/api/health').set('Content-Type', 'application/json').send('{"bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });
  it('formats validation errors and AppErrors, and hides internal errors', async () => {
    const t = express();
    t.use(requestId, express.json());
    t.post('/v', validate({ body: z.object({ email: z.string().email() }) }), (_q, r) => r.json({ ok: true }));
    t.get('/f', () => { throw forbidden(); });
    t.get('/boom', () => { throw new Error('secret stack detail'); });
    t.use(errorHandler);
    const v = await request(t).post('/v').send({ email: 'nope' });
    expect(v.status).toBe(400);
    expect(v.body.error.details.fieldErrors.email).toBeDefined();
    expect((await request(t).get('/f')).body.error.code).toBe('FORBIDDEN');
    const boom = await request(t).get('/boom');
    expect(boom.status).toBe(500);
    expect(boom.body.error.message).not.toContain('secret');
  });
});

describe('API docs', () => {
  it('serves the OpenAPI contract', async () => {
    const res = await request(app).get('/api/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.paths['/health']).toBeDefined();
  });
});
