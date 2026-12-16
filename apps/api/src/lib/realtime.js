// Socket.IO: one private room per user ("user:<id>"). The client authenticates with its access token.
// emitToUser is a no-op when no socket server is attached (tests, scripts).
import { Server } from 'socket.io';
import { verifyAccessToken } from './tokens.js';
import { User } from '../models/User.js';
import { config, isTest } from '../config.js';
import { logger } from './logger.js';

let io = null;
let pub = null;
let sub = null;
const CHANNEL = 'hiremind:events';

export function attachRealtime(httpServer) {
  io = new Server(httpServer, { path: '/api/socket.io', cors: { origin: config.CORS_ORIGIN.split(','), credentials: true } });
  io.use(async (socket, next) => {
    try {
      const claims = verifyAccessToken(socket.handshake.auth?.token || '');
      const user = await User.findById(claims.sub).select('status role');
      if (!user || ['suspended', 'deleted'].includes(user.status)) return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      return next();
    } catch { return next(new Error('unauthorized')); }
  });
  io.on('connection', (socket) => socket.join(`user:${socket.data.userId}`));
  // Events published by a separate worker process (BullMQ) arrive over Redis and are forwarded to the browser.
  if (config.REDIS_URL) {
    import('ioredis').then(({ default: Redis }) => {
      sub = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
      sub.subscribe(CHANNEL).catch((err) => logger.error({ err: err.message }, 'Realtime: Redis subscribe failed'));
      sub.on('message', (_ch, msg) => {
        try { const { userId, event, payload } = JSON.parse(msg); io?.to(`user:${userId}`).emit(event, payload); } catch { /* ignore malformed */ }
      });
    });
  }
  logger.info('Realtime (Socket.IO) ready at /api/socket.io');
  return io;
}

// Sends an event to every open tab of a user. Works from the API process (direct) and from a separate worker (Redis).
export function emitToUser(userId, event, payload) {
  if (io) { io.to(`user:${String(userId)}`).emit(event, payload); return; }
  if (config.REDIS_URL && !isTest) {
    (pub ? Promise.resolve(pub) : import('ioredis').then(({ default: Redis }) => (pub = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null }))))
      .then((p) => p.publish(CHANNEL, JSON.stringify({ userId: String(userId), event, payload })))
      .catch((err) => logger.warn({ err: err.message }, 'Realtime: publish failed'));
  }
}

export function closeRealtime() {
  if (io) { io.close(); io = null; }
  sub?.disconnect(); pub?.disconnect(); sub = null; pub = null;
}
