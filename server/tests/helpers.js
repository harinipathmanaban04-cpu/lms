import request from 'supertest';
import http from 'http';
import mongoose from 'mongoose';
import { io as ioc } from 'socket.io-client';
import { connectDB } from '../config/db.js';
import { createApp } from '../app.js';
import { initSockets } from '../sockets/index.js';
import { User } from '../models/User.js';

export const TEST_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/lms_test';

export async function boot(name = 'lms_test') {
  const uri = TEST_URI.replace(/\/[^/]*$/, `/${name}`);
  await connectDB(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const api = request(app);
  const admin = await User.create({ name: 'Root Admin', email: 'admin@test.io', role: 'admin', passwordHash: await User.hash('Admin@12345') });
  const ctx = { app, api, server, port, url: `http://127.0.0.1:${port}`, sockets: [], admin };
  ctx.login = async (email, password, portal) => {
    const r = await api.post('/api/auth/login').send({ email, password, portal });
    return { status: r.status, body: r.body, token: r.body.token, mediaToken: r.body.mediaToken, user: r.body.user, h: { Authorization: `Bearer ${r.body.token}` } };
  };
  ctx.adminAuth = await ctx.login('admin@test.io', 'Admin@12345', 'admin');
  ctx.connect = (token) => new Promise((resolve, reject) => {
    const s = ioc(ctx.url, { auth: { token }, transports: ['websocket'], reconnection: false });
    ctx.sockets.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', (e) => reject(e));
  });
  ctx.close = async () => {
    ctx.sockets.forEach((s) => s.close());
    await new Promise((r) => server.close(r));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };
  return ctx;
}

export const emitAck = (socket, event, payload) => new Promise((res) => socket.emit(event, payload, res));
export const waitFor = (socket, event, pred = () => true, ms = 4000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
  const h = (p) => { if (pred(p)) { clearTimeout(t); socket.off(event, h); resolve(p); } };
  socket.on(event, h);
});

export async function createUser(ctx, role, n = 1, extra = {}) {
  const r = await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({ name: `${role} ${n}`, email: `${role}${n}@test.io`, role, phone: '9876543210', ...extra });
  if (r.status !== 201) throw new Error(`createUser failed ${r.status} ${JSON.stringify(r.body)}`);
  const login = await ctx.login(r.body.user.email, r.body.credentials.password, role);
  return { ...login, id: r.body.user._id, password: r.body.credentials.password, email: r.body.user.email };
}
