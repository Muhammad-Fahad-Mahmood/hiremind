// Socket.IO: one private room per user ("user:<id>"). The client authenticates with its access token.
// emitToUser is a no-op when no socket server is attached (tests, scripts).
import { Server } from 'socket.io';
import { verifyAccessToken } from './tokens.js';
import { User } from '../models/User.js';
import { config } from '../config.js';
import { logger } from './logger.js';

let io = null;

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
  logger.info('Realtime (Socket.IO) ready at /api/socket.io');
  return io;
}

export function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${String(userId)}`).emit(event, payload);
}

export function closeRealtime() { if (io) { io.close(); io = null; } }
