let io = null;
export const setIO = (instance) => { io = instance; };
export const getIO = () => io;

const online = new Map(); // userId -> Set(socketId)
export const isOnline = (id) => (online.get(String(id))?.size || 0) > 0;
export const onlineIds = () => [...online.keys()];
export const addOnlineUserSocket = (userId, socketId) => {
  const id = String(userId);
  if (!online.has(id)) online.set(id, new Set());
  online.get(id).add(socketId);
  return online.get(id).size;
};
export const removeOnlineUserSocket = (userId, socketId) => {
  const id = String(userId);
  const set = online.get(id);
  set?.delete(socketId);
  if (set && set.size === 0) {
    online.delete(id);
    return true; // became offline
  }
  return false;
};

export const emitToUser = (userId, event, payload) => { if (io && userId) io.to(`user:${userId}`).emit(event, payload); };
export const emitToUsers = (ids, event, payload) => { [...new Set((ids || []).filter(Boolean).map(String))].forEach((id) => emitToUser(id, event, payload)); };
export const emitToRole = (role, event, payload) => { if (io) io.to(`role:${role}`).emit(event, payload); };
export const emitToAdmins = (event, payload) => emitToRole('admin', event, payload);
