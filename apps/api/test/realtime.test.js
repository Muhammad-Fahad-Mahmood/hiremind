import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import { app, api, dbUri, useDatabase, login, ACCOUNTS } from './helpers.js';
import { attachRealtime, closeRealtime } from '../src/lib/realtime.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

describe.skipIf(!dbUri)('realtime notifications (Socket.IO)', () => {
  useDatabase();
  let server; let url;
  beforeAll(async () => {
    server = createServer(app);
    attachRealtime(server);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(async () => { closeRealtime(); await new Promise((r) => server.close(r)); });

  const open = (token) => new Promise((resolve, reject) => {
    const s = connect(url, { path: '/api/socket.io', auth: { token }, transports: ['websocket'], reconnection: false });
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => { s.close(); reject(e); });
  });

  it('rejects sockets without a valid access token', async () => {
    await expect(open('not-a-token')).rejects.toThrow(/unauthorized/);
  });

  it('pushes the student’s notification and the updated application the moment a recruiter moves it', async () => {
    const student = (await login(ACCOUNTS.student)).token;
    const recruiter = (await login(ACCOUNTS.recruiter)).token;
    const socket = await open(student);
    const got = Promise.all([
      new Promise((r) => socket.once('notification', r)),
      new Promise((r) => socket.once('application', r)),
    ]);
    await api().patch('/api/applications/app-1004/stage').set(auth(recruiter)).send({ stage: 'Shortlisted' }).expect(200);
    const [note, application] = await got;
    expect(note).toMatchObject({ title: 'Application moved to Shortlisted', read: false });
    expect(application).toMatchObject({ id: 'app-1004', stage: 'Shortlisted' });
    socket.close();
  });
});
