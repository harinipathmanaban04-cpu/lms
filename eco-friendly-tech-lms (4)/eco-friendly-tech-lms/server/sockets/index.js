import { Server } from 'socket.io';
import { verifyToken, loadUser } from '../middleware/auth.js';
import { setIO, emitToAdmins, isOnline, onlineIds, addOnlineUserSocket, removeOnlineUserSocket } from '../services/realtime.js';
import { corsOrigins } from '../config/env.js';
import { User } from '../models/User.js';
import { registerChatSocket } from './chat.js';
import { registerAttendanceSocket } from './attendance.js';

export { isOnline, onlineIds };

let ioRef = null;
export function disconnectUser(userId) {
  if (!ioRef) return;
  ioRef.in(`user:${userId}`).disconnectSockets(true);
}

export function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: corsOrigins(), credentials: true },
    maxHttpBufferSize: 1e6,
  });
  ioRef = io;
  setIO(io);

  // Authenticate every connection with the same JWT used by the REST API; inactive accounts are refused.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('unauthorized'));
      const decoded = verifyToken(token, 'access');
      socket.data.user = await loadUser(decoded);
      next();
    } catch (e) {
      next(new Error(e.code === 'ACCOUNT_INACTIVE' ? 'inactive' : 'unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }
    const id = String(user._id);
    socket.join([`user:${id}`, `role:${user.role}`]);
    const connectionCount = addOnlineUserSocket(id, socket.id);
    if (connectionCount === 1) {
      io.emit('presence:update', { userId: id, online: true });
      User.updateOne({ _id: id }, { lastActivityAt: new Date() }).catch(() => {});
    }
    socket.emit('presence:snapshot', { online: onlineIds() });

    registerChatSocket(io, socket);
    registerAttendanceSocket(io, socket);

    socket.on('disconnect', () => {
      const becameOffline = removeOnlineUserSocket(id, socket.id);
      if (becameOffline) {
        io.emit('presence:update', { userId: id, online: false });
        emitToAdmins('presence:offline', { userId: id });
      }
    });
  });
  return io;
}
