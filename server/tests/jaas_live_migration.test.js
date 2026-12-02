import { jest } from '@jest/globals';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { config } from '../config/env.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { LiveClass } from '../models/Comms.js';
import { clearJaasKeyCache, jaasEnabled, jaasMeetingUrl, jaasRoomName, resolvePrivateKeyPath, signJaasJwt } from '../services/jaas.js';

function invokeApp(app, { method = 'GET', url, headers = {}, body = {} }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    req.body = body;
    req.query = {};
    req.ip = '127.0.0.1';
    req.get = (name) => req.headers[name.toLowerCase()];

    const resHeaders = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v; };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k) => { delete resHeaders[k.toLowerCase()]; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.writeHead = (code, h) => { res.statusCode = code; if (h) Object.assign(resHeaders, h); return res; };
    res.write = (chunk) => { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); return true; };
    res.json = (obj) => {
      resHeaders['content-type'] = 'application/json';
      res.end(JSON.stringify(obj));
      return res;
    };
    res.send = (data) => {
      if (typeof data === 'object' && !Buffer.isBuffer(data)) return res.json(data);
      res.end(data);
      return res;
    };
    res.end = (data) => {
      if (data !== undefined) res.write(data);
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed = raw;
      try { parsed = JSON.parse(raw); } catch {}
      resolve({ status: res.statusCode, body: parsed, headers: resHeaders });
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: res.statusCode, body: null, headers: resHeaders });
    });
  });
}

describe('Jitsi as a Service (JaaS / 8x8.vc) Migration & Authorization', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const trainerId = oid();
  const otherTrainerId = oid();
  const studentId = oid();
  const otherStudentId = oid();
  const courseId = oid();
  const classId = oid();

  const trainerUser = { _id: trainerId, name: 'Indhumathi', email: 'indhu@test.io', role: 'trainer', status: 'active' };
  const otherTrainerUser = { _id: otherTrainerId, name: 'Other Trainer', email: 'other@test.io', role: 'trainer', status: 'active' };
  const studentUser = { _id: studentId, name: 'Rahul Student', email: 'rahul@test.io', role: 'student', status: 'active' };
  const otherStudentUser = { _id: otherStudentId, name: 'Unenrolled Student', email: 'other.stu@test.io', role: 'student', status: 'active' };
  const uploaderUser = { _id: oid(), name: 'Sakthiganesh', email: 'sakthi@test.io', role: 'SPECIAL_UPLOAD_TRAINER', status: 'active' };

  afterEach(() => {
    jest.restoreAllMocks();
    clearJaasKeyCache();
  });

  test('JaaS environment & RSA private key are configured and generate valid RS256 JWTs', () => {
    expect(jaasEnabled()).toBe(true);
    expect(config.jaas.domain).toBe('8x8.vc');
    const keyPath = resolvePrivateKeyPath();
    expect(fs.existsSync(keyPath)).toBe(true);

    const privPem = fs.readFileSync(keyPath, 'utf8');
    const pubKey = crypto.createPublicKey(privPem);

    const trainerToken = signJaasJwt({ user: trainerUser, roomName: 'lms-test-room-123', isModerator: true });
    const decodedTrainer = jwt.verify(trainerToken, pubKey, { algorithms: ['RS256'], complete: true });

    expect(decodedTrainer.header.alg).toBe('RS256');
    expect(decodedTrainer.header.kid).toBe(config.jaas.apiKeyId);
    expect(decodedTrainer.payload.aud).toBe('jitsi');
    expect(decodedTrainer.payload.iss).toBe('chat');
    expect(decodedTrainer.payload.sub).toBe(config.jaas.appId);
    expect(decodedTrainer.payload.room).toBe('lms-test-room-123');
    expect(decodedTrainer.payload.context.user.moderator).toBe(true);
    expect(decodedTrainer.payload.context.user.id).toBe(String(trainerId));

    const studentToken = signJaasJwt({ user: studentUser, roomName: 'lms-test-room-123', isModerator: false });
    const decodedStudent = jwt.verify(studentToken, pubKey, { algorithms: ['RS256'] });
    expect(decodedStudent.context.user.moderator).toBe(false);
    expect(decodedStudent.context.features.recording).toBe(false);
    expect(jaasRoomName('lms-test-room-123')).toBe(`${config.jaas.appId}/lms-test-room-123`);
    expect(jaasMeetingUrl('lms-test-room-123')).toBe(`https://8x8.vc/${config.jaas.appId}/lms-test-room-123`);
  });

  test('POST /api/live/:id/token issues moderator JWT to assigned trainer and participant JWT to enrolled student', async () => {
    const now = Date.now();
    const lc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Python Live Session',
      roomName: 'lms-python-abc123',
      startsAt: new Date(now - 5 * 60000),
      endsAt: new Date(now + 55 * 60000),
      status: 'live',
    };

    jest.spyOn(LiveClass, 'findById').mockResolvedValue(lc);
    jest.spyOn(Course, 'findById').mockResolvedValue({ _id: courseId, title: 'Python Full Stack', trainer: trainerId, trainers: [trainerId] });

    // Trainer request
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    const tRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
    });
    expect(tRes.status).toBe(200);
    expect(tRes.body.domain).toBe('8x8.vc');
    expect(tRes.body.roomName).toBe(`${config.jaas.appId}/lms-python-abc123`);
    expect(tRes.body.role).toBe('moderator');
    expect(tRes.body.jwt).toBeTruthy();

    // Enrolled student request
    jest.spyOn(User, 'findById').mockResolvedValueOnce(studentUser);
    jest.spyOn(Team, 'find').mockReturnValue({
      populate: () => ({
        select: () => Promise.resolve([{ trainer: { _id: trainerId, role: 'trainer', status: 'active' } }]),
      }),
    });
    jest.spyOn(Course, 'find').mockReturnValue({
      select: () => Promise.resolve([{ _id: courseId }]),
    });

    const sRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(studentUser)}` },
    });
    expect(sRes.status).toBe(200);
    expect(sRes.body.role).toBe('participant');
    const decodedS = jwt.decode(sRes.body.jwt);
    expect(decodedS.context.user.moderator).toBe(false);
    expect(decodedS.room).toBe('lms-python-abc123');
  });

  test('Unauthorized users, other trainers, cancelled classes, and special uploader are blocked from joining', async () => {
    const now = Date.now();
    const lc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Python Live Session',
      roomName: 'lms-python-abc123',
      startsAt: new Date(now - 5 * 60000),
      endsAt: new Date(now + 55 * 60000),
      status: 'live',
    };

    jest.spyOn(LiveClass, 'findById').mockResolvedValue(lc);

    // Unenrolled student -> 403
    jest.spyOn(User, 'findById').mockResolvedValueOnce(otherStudentUser);
    jest.spyOn(Team, 'find').mockReturnValue({ populate: () => ({ select: () => Promise.resolve([]) }) });
    const uStu = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(otherStudentUser)}` },
    });
    expect(uStu.status).toBe(403);

    // Other trainer -> 403
    jest.spyOn(User, 'findById').mockResolvedValueOnce(otherTrainerUser);
    const oTr = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(otherTrainerUser)}` },
    });
    expect(oTr.status).toBe(403);

    // Special uploader -> 403
    jest.spyOn(User, 'findById').mockResolvedValueOnce(uploaderUser);
    const sp = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(uploaderUser)}` },
    });
    expect(sp.status).toBe(403);

    // Cancelled class -> 409
    lc.status = 'cancelled';
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    const can = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
    });
    expect(can.status).toBe(409);
  });
});
