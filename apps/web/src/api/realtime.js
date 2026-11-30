// Live updates from the API over Socket.IO (same origin, path /api/socket.io). The access token is read on every
// (re)connect, so a token refreshed by the http client is picked up automatically.
import { io } from 'socket.io-client';
import { getAccessToken, refreshSession } from './http';

export function connectRealtime(handlers) {
  const socket = io({ path: '/api/socket.io', transports: ['websocket', 'polling'], auth: (cb) => cb({ token: getAccessToken() }) });
  for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);
  // An expired access token is refused at handshake: refresh it once and reconnect.
  socket.on('connect_error', async (err) => {
    if (err.message !== 'unauthorized' || socket.__retried) return;
    socket.__retried = true;
    if (await refreshSession()) socket.connect();
  });
  socket.on('connect', () => { socket.__retried = false; });
  return () => socket.close();
}
