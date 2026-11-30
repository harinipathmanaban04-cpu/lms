import { io } from 'socket.io-client';
import { session } from '../services/api.js';

let socket = null;
let currentToken = null;

export function connectSocket() {
  if (socket && currentToken === session.token) return socket;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  if (!session.token) return null;
  currentToken = session.token;
  socket = io(import.meta.env.VITE_API_URL || undefined, {
    path: '/socket.io/',
    auth: (cb) => cb({ token: session.token }), // re-read on every reconnect
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 6000,
  });
  return socket;
}

export const getSocket = () => socket;
export const isSocketConnected = () => Boolean(socket?.connected);

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  currentToken = null;
}

export const emitAck = (event, payload, timeout = 8000) => new Promise((resolve) => {
  if (!socket?.connected) return resolve({ ok: false, message: 'Not connected to the server', notConnected: true });
  socket.timeout(timeout).emit(event, payload, (err, res) => {
    if (err) return resolve({ ok: false, message: 'The server did not respond', timedOut: true });
    resolve(res || { ok: false, message: 'Empty response from server' });
  });
});
