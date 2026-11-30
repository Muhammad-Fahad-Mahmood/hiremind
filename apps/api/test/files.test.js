import { describe, it, expect } from 'vitest';
import { api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { Company } from '../src/models/index.js';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');
const FAKE = Buffer.from('MZ this is actually an executable');

describe.skipIf(!dbUri)('files and company verification', () => {
  useDatabase();

  it('uploads a verification document, serves it through a short-lived signed link, and submits verification', async () => {
    const { token } = await login('hr@quantix-global.example.net');
    const up = await api().post('/api/files').set('Authorization', `Bearer ${token}`).field('purpose', 'verification-document').attach('file', PDF, 'ntn-certificate.pdf');
    expect(up.status).toBe(201);
    expect(up.body.file).toMatchObject({ name: 'ntn-certificate.pdf', mimeType: 'application/pdf' });
    const { body } = await api().get(`/api/files/${up.body.file.id}/url`).set('Authorization', `Bearer ${token}`);
    const dl = await api().get(body.url);
    expect(dl.status).toBe(200);
    expect(dl.body.toString()).toMatch(/^%PDF/);
    expect((await api().get(body.url.replace(/sig=[^&]+/, 'sig=tampered'))).status).toBe(403);
    expect((await api().get(body.url.replace(/exp=\d+/, 'exp=1'))).status).toBe(403);

    const v = await api().post('/api/companies/me/verification').set('Authorization', `Bearer ${token}`).send({ documentIds: [up.body.file.id] });
    expect(v.body.company.verificationStatus).toBe('pending');
    expect((await Company.findOne({ name: 'Quantix Global Solutions' })).verification.status).toBe('pending');
  });

  it('checks real file content, size and purpose', async () => {
    const owner = (await login('hr@quantix-global.example.net')).token;
    const student = (await login(ACCOUNTS.student)).token;
    expect((await api().post('/api/files').set('Authorization', `Bearer ${owner}`).field('purpose', 'verification-document').attach('file', FAKE, 'looks-like.pdf')).status).toBe(400);
    expect((await api().post('/api/files').set('Authorization', `Bearer ${owner}`).field('purpose', 'verification-document').attach('file', Buffer.concat([PDF, Buffer.alloc(5.5 * 1024 * 1024)]), 'big.pdf')).status).toBe(400);
    expect((await api().post('/api/files').set('Authorization', `Bearer ${student}`).field('purpose', 'verification-document').attach('file', PDF, 'x.pdf')).status).toBe(403);
    expect((await api().post('/api/files').set('Authorization', `Bearer ${student}`).field('purpose', 'resume').attach('file', PDF, 'cv.pdf')).status).toBe(201);
  });

  it('doesn’t let other users read someone’s file; admins can read verification documents', async () => {
    const owner = (await login('hr@quantix-global.example.net')).token;
    const up = await api().post('/api/files').set('Authorization', `Bearer ${owner}`).field('purpose', 'verification-document').attach('file', PDF, 'doc.pdf');
    const stranger = (await login(ACCOUNTS.owner)).token;
    expect((await api().get(`/api/files/${up.body.file.id}/url`).set('Authorization', `Bearer ${stranger}`)).status).toBe(403);
    const admin = (await login(ACCOUNTS.admin)).token;
    expect((await api().get(`/api/files/${up.body.file.id}/url`).set('Authorization', `Bearer ${admin}`)).status).toBe(200);
  });
});
