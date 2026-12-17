// Live updates from the API over Socket.IO (same origin, path /api/socket.io). The access token is read on every
// (re)connect, so a token refreshed by the http client is picked up automatically.
import { io } from 'socket.io-client';
import { getAccessToken, refreshSession } from './http';

// onResume runs when a tab that let go of its connection (see below) is back, to catch up on missed events.
export function connectRealtime(handlers, { onResume } = {}) {
  const socket = io({ path: '/api/socket.io', transports: ['websocket', 'polling'], auth: (cb) => cb({ token: getAccessToken() }) });
  for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);
  // An expired access token is refused at handshake: refresh it once and reconnect.
  socket.on('connect_error', async (err) => {
    if (err.message !== 'unauthorized' || socket.__retried) return;
    socket.__retried = true;
    if (await refreshSession()) socket.connect();
  });
  socket.on('connect', () => { socket.__retried = false; });
  // A tab left in the background for 5 minutes lets go of its connection (an open connection keeps a free-tier
  // server from ever sleeping) and reconnects as soon as it's visible again.
  let idle = null;
  const onVisibility = () => {
    if (document.hidden) {
      idle = setTimeout(() => socket.disconnect(), 5 * 60 * 1000);
    } else {
      clearTimeout(idle);
      if (socket.disconnected) { socket.connect(); onResume?.(); }
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => { clearTimeout(idle); document.removeEventListener('visibilitychange', onVisibility); socket.close(); };
}
