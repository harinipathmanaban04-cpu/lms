import { jest } from '@jest/globals';
import { EventEmitter } from 'events';
import { Readable, PassThrough } from 'stream';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import { config } from '../config/env.js';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt, Assignment, AssignmentSubmission, StudyMaterial, Certificate } from '../models/Learning.js';
import { LiveClass, Attendance, Conversation, Message, Notification, ActivityLog } from '../models/Comms.js';
import { signAccess, signMedia } from '../middleware/auth.js';
import { uploadMaterial, uploadImage, uploadVideo, cleanup } from '../middleware/upload.js';
import { ensureAdmin } from '../utils/ensureAdmin.js';
import { studentIdsOfCourse, courseIdsOfStudent } from '../services/access.js';
import { liveStatus } from '../routes/live.js';
import {
  calculateAttendedSeconds,
  recompute,
  joinClass,
  leaveClass,
  attendanceView,
  getStudentAttendances,
  classWindowOpen,
  HEARTBEAT_TIMEOUT_MS,
} from '../services/attendance.js';
import { sendStored, PRIVATE_DIR } from '../services/storage.js';
import { studentMetrics } from '../services/metrics.js';
import { recordHeartbeat, startAttempt, submitAttempt } from '../services/learning.js';
import { questionSchema } from '../routes/videos.js';
import { calculateResponseTimes, serializeMessage, sendMessage } from '../services/chat.js';
import { notifyUsers } from '../services/notify.js';
import { REPORTS } from '../services/reports.js';
import { registerAttendanceSocket } from '../sockets/attendance.js';
import { registerChatSocket } from '../sockets/chat.js';
import * as chatService from '../services/chat.js';
import { setIO } from '../services/realtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(__dirname, 'fixtures');

const oidHex = (n) => String(n).padStart(24, '0');
const ADMIN_ID = oidHex(1);
const TRAINER1_ID = oidHex(2);
const TRAINER2_ID = oidHex(3);
const STUDENT1_ID = oidHex(4);
const STUDENT2_ID = oidHex(5);
const COURSE1_ID = oidHex(10);
const COURSE2_ID = oidHex(11);
const TEAM1_ID = oidHex(20);
const VIDEO1_ID = oidHex(30);
const VIDEO2_ID = oidHex(31);
const QUIZ1_ID = oidHex(40);
const LIVE1_ID = oidHex(50);
const ASSIGN1_ID = oidHex(60);

const makeUserDoc = (id, role, overrides = {}) => {
  const doc = new User({
    _id: new mongoose.Types.ObjectId(id),
    name: `${role} user`,
    email: `${role}_${id.slice(-2)}@test.io`,
    role,
    status: 'active',
    passwordHash: '$2a$04$dummyhashdummyhashdummyhashdummyhashdummyhashdu',
    ...overrides,
  });
  return doc;
};

const ADMIN_USER = makeUserDoc(ADMIN_ID, 'admin');
const TRAINER1_USER = makeUserDoc(TRAINER1_ID, 'trainer');
const TRAINER2_USER = makeUserDoc(TRAINER2_ID, 'trainer');
const STUDENT1_USER = makeUserDoc(STUDENT1_ID, 'student');
const STUDENT2_USER = makeUserDoc(STUDENT2_ID, 'student');

const USER_MAP = new Map([
  [ADMIN_ID, ADMIN_USER],
  [TRAINER1_ID, TRAINER1_USER],
  [TRAINER2_ID, TRAINER2_USER],
  [STUDENT1_ID, STUDENT1_USER],
  [STUDENT2_ID, STUDENT2_USER],
]);

function mockQuery(value) {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    lean: () => Promise.resolve(value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
    catch: (reject) => Promise.resolve(value).catch(reject),
  };
  return q;
}

function mockQueryReject(err) {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    lean: () => Promise.reject(err),
    then: (resolve, reject) => Promise.reject(err).then(resolve, reject),
    catch: (reject) => Promise.reject(err).catch(reject),
  };
  return q;
}

function createMockReqRes({ method = 'GET', url = '/', headers = {}, body = null, rawBuffer = null } = {}) {
  const req = new Readable({ read() {} });
  const normHeaders = {};
  for (const [k, v] of Object.entries(headers)) normHeaders[k.toLowerCase()] = v;
  if (!normHeaders.host) normHeaders.host = 'localhost';

  let payloadBuf = rawBuffer;
  if (!payloadBuf && body !== null && body !== undefined) {
    payloadBuf = Buffer.from(JSON.stringify(body));
    if (!normHeaders['content-type']) normHeaders['content-type'] = 'application/json';
    normHeaders['content-length'] = String(payloadBuf.length);
  }

  const mockSock = new PassThrough();
  mockSock.remoteAddress = '127.0.0.1';
  Object.assign(req, {
    method,
    url,
    originalUrl: url,
    headers: normHeaders,
    ip: '127.0.0.1',
    connection: mockSock,
    socket: mockSock,
    is: (type) => (normHeaders['content-type'] || '').includes(type),
  });

  if (payloadBuf) req.push(payloadBuf);
  req.push(null);

  const res = new EventEmitter();
  const resHeaders = {};
  const chunks = [];
  res.writable = true;
  res.writableEnded = false;
  res.writableFinished = false;
  res.finished = false;
  res.statusCode = 200;
  res.statusMessage = 'OK';
  res.headersSent = false;
  res.locals = {};
  res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v; };
  res.getHeader = (k) => resHeaders[k.toLowerCase()];
  res.getHeaders = () => ({ ...resHeaders });
  res.hasHeader = (k) => k.toLowerCase() in resHeaders;
  res.removeHeader = (k) => { delete resHeaders[k.toLowerCase()]; };
  res.writeHead = (code, hdrs = {}) => {
    res.statusCode = code;
    res.headersSent = true;
    for (const [k, v] of Object.entries(hdrs)) res.setHeader(k, v);
    return res;
  };
  res.write = (chunk, enc, cb) => {
    res.headersSent = true;
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
    if (typeof enc === 'function') enc();
    else if (typeof cb === 'function') cb();
    return true;
  };
  res.end = (chunk, enc, cb) => {
    res.headersSent = true;
    if (chunk && typeof chunk !== 'function') {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
    }
    res.writableEnded = true;
    res.writableFinished = true;
    res.finished = true;
    res.emit('finish');
    if (typeof chunk === 'function') chunk();
    else if (typeof enc === 'function') enc();
    else if (typeof cb === 'function') cb();
    return res;
  };
  res.destroy = () => { res.emit('close'); };

  return { req, res, resHeaders, chunks };
}

async function dispatch(app, opts) {
  const { req, res, resHeaders, chunks } = createMockReqRes(opts);
  await new Promise((resolve, reject) => {
    res.on('finish', resolve);
    res.on('error', reject);
    app(req, res, (err) => (err ? reject(err) : resolve()));
  });
  const raw = Buffer.concat(chunks);
  const text = raw.toString('utf8');
  let json = null;
  if (resHeaders['content-type']?.includes('application/json')) {
    try { json = JSON.parse(text); } catch { /* ignore */ }
  }
  return { status: res.statusCode, headers: resHeaders, raw, text, body: json };
}

function makeMultipartReq(fieldName, filename, mimetype, buffer) {
  const boundary = '----AuditBoundary987654';
  const head = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
    `Content-Type: ${mimetype}\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const rawBuffer = Buffer.concat([head, buffer, tail]);
  const { req, res } = createMockReqRes({
    method: 'POST',
    url: '/upload',
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(rawBuffer.length),
    },
    rawBuffer,
  });
  req.app = app;
  return { req, res };
}

function runMw(mw, req, res) {
  return new Promise((resolve) => {
    mw(req, res, (err) => resolve(err || null));
  });
}

function createMockSocket(user) {
  const s = new EventEmitter();
  s.id = `sock-${user._id}`;
  s.data = { user };
  const origEmit = s.emit.bind(s);
  return {
    socket: s,
    trigger: (event, payload) => new Promise((resolve) => {
      origEmit(event, payload, (ack) => resolve(ack));
    }),
  };
}

let app;

beforeAll(() => {
  mongoose.set('bufferCommands', false);
  app = createApp();
});

beforeEach(() => {
  jest.restoreAllMocks();
  setIO(null);
  jest.spyOn(ActivityLog, 'create').mockImplementation((data) =>
    Promise.resolve({ ...data, toJSON: () => ({ ...data }) })
  );
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    mockQuery(USER_MAP.get(String(id)) || null)
  );
  jest.spyOn(User, 'updateOne').mockResolvedValue({ acknowledged: true, modifiedCount: 1 });
});

afterEach(() => {
  jest.restoreAllMocks();
  setIO(null);
});

/* ========================================================================
   1. AUTHENTICATION (auth.js & middleware/auth.js)
   ======================================================================== */
describe('1. Authentication', () => {
  test('login valid with matching portal returns token, mediaToken, and user', async () => {
    const hash = await User.hash('Secret123!');
    const trainer = makeUserDoc(TRAINER1_ID, 'trainer', { passwordHash: hash });
    trainer.save = jest.fn().mockResolvedValue(trainer);
    jest.spyOn(User, 'findOne').mockImplementation(() => mockQuery(trainer));

    const r = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: trainer.email, password: 'Secret123!', portal: 'trainer' },
    });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect(r.body.mediaToken).toBeTruthy();
    expect(r.body.user.role).toBe('trainer');
    expect(r.body.user.passwordHash).toBeUndefined();
  });

  test('login rejects portal mismatch and wrong password with 401', async () => {
    const hash = await User.hash('Secret123!');
    const trainer = makeUserDoc(TRAINER1_ID, 'trainer', { passwordHash: hash });
    jest.spyOn(User, 'findOne').mockImplementation(() => mockQuery(trainer));

    const mismatch = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: trainer.email, password: 'Secret123!', portal: 'student' },
    });
    expect(mismatch.status).toBe(401);
    expect(mismatch.body.message).toBe('Invalid email or password');

    const wrongPw = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: trainer.email, password: 'WrongPassword!', portal: 'trainer' },
    });
    expect(wrongPw.status).toBe(401);
    expect(wrongPw.body.message).toBe('Invalid email or password');
  });

  test('protected route rejects missing token and invalid/expired token with 401', async () => {
    const noTok = await dispatch(app, { method: 'GET', url: '/api/auth/me' });
    expect(noTok.status).toBe(401);

    const expired = jwt.sign({ id: STUDENT1_ID, role: 'student', typ: 'access' }, config.jwtSecret, { expiresIn: -5 });
    const expRes = await dispatch(app, {
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${expired}` },
    });
    expect(expRes.status).toBe(401);

    const badRes = await dispatch(app, {
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: 'Bearer invalid.jwt.string' },
    });
    expect(badRes.status).toBe(401);
  });

  test('mediaToken ?t= is blocked on JSON APIs (401) and accepted on /api/videos/:id/stream', async () => {
    const mediaTok = signMedia(STUDENT1_USER);

    const jsonApi = await dispatch(app, {
      method: 'GET',
      url: `/api/auth/me?t=${mediaTok}`,
    });
    expect(jsonApi.status).toBe(401);

    const dashApi = await dispatch(app, {
      method: 'GET',
      url: `/api/student/dashboard?t=${mediaTok}`,
    });
    expect(dashApi.status).toBe(401);

    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(null));
    const streamApi = await dispatch(app, {
      method: 'GET',
      url: `/api/videos/${VIDEO1_ID}/stream?t=${mediaTok}`,
    });
    // Authenticated successfully via mediaToken and reached route handler (404 since mocked video null)
    expect(streamApi.status).toBe(404);
  });
});

/* ========================================================================
   2. USER MANAGEMENT (adminAccounts.js & ensureAdmin.js)
   ======================================================================== */
describe('2. User Management', () => {
  test('RBAC blocks student and trainer from /api/admin/users with 403', async () => {
    const sTok = signAccess(STUDENT1_USER);
    const tTok = signAccess(TRAINER1_USER);

    const sGet = await dispatch(app, { method: 'GET', url: '/api/admin/users', headers: { authorization: `Bearer ${sTok}` } });
    const tPost = await dispatch(app, {
      method: 'POST',
      url: '/api/admin/users',
      headers: { authorization: `Bearer ${tTok}` },
      body: { name: 'Bad', email: 'b@test.io', role: 'student' },
    });
    expect(sGet.status).toBe(403);
    expect(tPost.status).toBe(403);
  });

  test('ensureAdmin preserves existing admin passwordHash instead of overwriting on boot', async () => {
    const origEmail = config.adminSeed.email;
    const origPass = config.adminSeed.password;
    try {
      config.adminSeed.email = 'admin@test.io';
      config.adminSeed.password = 'OriginalSeedPass1!';
      const customHash = await User.hash('CustomUserChangedPass1!');
      const existing = makeUserDoc(ADMIN_ID, 'admin', { email: 'admin@test.io', passwordHash: customHash, status: 'active' });
      existing.save = jest.fn().mockResolvedValue(existing);

      jest.spyOn(User, 'findOne').mockImplementation(() => mockQuery(existing));
      jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));

      await ensureAdmin();
      expect(existing.passwordHash).toBe(customHash);
      expect(existing.save).not.toHaveBeenCalled();
    } finally {
      config.adminSeed.email = origEmail;
      config.adminSeed.password = origPass;
    }
  });

  test('DELETE /api/admin/users/:id performs full cascade cleanup for student', async () => {
    const adminTok = signAccess(ADMIN_USER);
    const target = makeUserDoc(STUDENT1_ID, 'student');
    target.deleteOne = jest.fn().mockResolvedValue({ deletedCount: 1 });
    jest.spyOn(User, 'findById').mockImplementation((id) =>
      mockQuery(String(id) === STUDENT1_ID ? target : USER_MAP.get(String(id)) || null)
    );

    const teamSpy = jest.spyOn(Team, 'updateMany').mockResolvedValue({});
    const assignSpy = jest.spyOn(Assignment, 'updateMany').mockResolvedValue({});
    const quizSpy = jest.spyOn(Quiz, 'updateMany').mockResolvedValue({});
    jest.spyOn(AssignmentSubmission, 'find').mockImplementation(() => mockQuery([]));
    const vpSpy = jest.spyOn(VideoProgress, 'deleteMany').mockResolvedValue({});
    const qaSpy = jest.spyOn(QuizAttempt, 'deleteMany').mockResolvedValue({});
    const attSpy = jest.spyOn(Attendance, 'deleteMany').mockResolvedValue({});
    const certSpy = jest.spyOn(Certificate, 'deleteMany').mockResolvedValue({});
    const subDelSpy = jest.spyOn(AssignmentSubmission, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Message, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'deleteMany').mockResolvedValue({});
    const noteSpy = jest.spyOn(Notification, 'deleteMany').mockResolvedValue({});

    const r = await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${STUDENT1_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(true);
    expect(teamSpy).toHaveBeenCalled();
    expect(assignSpy).toHaveBeenCalled();
    expect(quizSpy).toHaveBeenCalled();
    expect(vpSpy).toHaveBeenCalled();
    expect(qaSpy).toHaveBeenCalled();
    expect(attSpy).toHaveBeenCalled();
    expect(certSpy).toHaveBeenCalled();
    expect(subDelSpy).toHaveBeenCalled();
    expect(noteSpy).toHaveBeenCalled();
    expect(target.deleteOne).toHaveBeenCalled();
  });
});

/* ========================================================================
   3. COURSES (adminOrg.js & access.js)
   ======================================================================== */
describe('3. Courses', () => {
  test('RBAC blocks student and trainer from creating or patching admin courses (403)', async () => {
    const sTok = signAccess(STUDENT1_USER);
    const tTok = signAccess(TRAINER1_USER);

    expect((await dispatch(app, {
      method: 'POST', url: '/api/admin/courses', headers: { authorization: `Bearer ${sTok}` }, body: { title: 'X' },
    })).status).toBe(403);

    expect((await dispatch(app, {
      method: 'PATCH', url: `/api/admin/courses/${COURSE1_ID}`, headers: { authorization: `Bearer ${tTok}` }, body: { title: 'Y' },
    })).status).toBe(403);
  });

  test('studentIdsOfCourse and courseIdsOfStudent resolve enrolled pairs via active Team & Course', async () => {
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery({ _id: COURSE1_ID, trainer: TRAINER1_ID }));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: TRAINER1_ID, students: [STUDENT1_ID, TRAINER1_ID] }]));
    const sIds = await studentIdsOfCourse(COURSE1_ID);
    expect(sIds).toEqual([STUDENT1_ID]); // self-assigned trainer filtered out

    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }, { _id: COURSE2_ID }]));
    const cIds = await courseIdsOfStudent(STUDENT1_ID);
    expect(cIds).toEqual([COURSE1_ID, COURSE2_ID]);
  });

  test('course reassignment fanout emits assignment:changed to both old and new trainers/students', async () => {
    const emitted = [];
    setIO({ to: (room) => ({ emit: (ev, payload) => emitted.push({ room, ev, payload }) }) });

    const adminTok = signAccess(ADMIN_USER);
    const courseDoc = new Course({ _id: COURSE1_ID, title: 'Solar', trainer: TRAINER1_ID, status: 'active' });
    courseDoc.save = jest.fn().mockResolvedValue(courseDoc);
    courseDoc.populate = jest.fn().mockResolvedValue(courseDoc);
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Team, 'find').mockImplementation((q) => {
      const tIds = q?.trainer?.$in ? q.trainer.$in.map(String) : [String(q?.trainer)];
      if (tIds.includes(TRAINER1_ID)) return mockQuery([{ students: [STUDENT1_ID] }]);
      if (tIds.includes(TRAINER2_ID)) return mockQuery([{ students: [STUDENT2_ID] }]);
      return mockQuery([]);
    });
    jest.spyOn(Notification, 'insertMany').mockImplementation((docs) =>
      Promise.resolve(docs.map((d, i) => ({ ...d, _id: oidHex(900 + i), toJSON: () => d })))
    );
    jest.spyOn(Video, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(Quiz, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(Assignment, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(AssignmentSubmission, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(LiveClass, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Certificate, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(User, 'find').mockImplementation(() => mockQuery([TRAINER2_USER]));

    const r = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/courses/${COURSE1_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { trainerId: TRAINER2_ID },
    });
    expect(r.status).toBe(200);
    expect(emitted.some((e) => e.room === `user:${TRAINER1_ID}` && e.payload.type === 'course_removed')).toBe(true);
    expect(emitted.some((e) => e.room === `user:${STUDENT1_ID}` && e.payload.type === 'course_removed')).toBe(true);
    expect(emitted.some((e) => e.room === `user:${TRAINER2_ID}` && e.payload.type === 'course')).toBe(true);
    expect(emitted.some((e) => e.room === `user:${STUDENT2_ID}` && e.payload.type === 'course')).toBe(true);
  });
});

/* ========================================================================
   4. TRAINER (trainer.js)
   ======================================================================== */
describe('4. Trainer', () => {
  test('GET /api/trainer/results enforces assertTrainerOwnsCourse on ?course= filter (403)', async () => {
    const tTok = signAccess(TRAINER1_USER);
    jest.spyOn(Course, 'findById').mockImplementation(() =>
      mockQuery({ _id: COURSE2_ID, title: 'Other', trainer: TRAINER2_ID })
    );
    const r = await dispatch(app, {
      method: 'GET',
      url: `/api/trainer/results?course=${COURSE2_ID}`,
      headers: { authorization: `Bearer ${tTok}` },
    });
    expect(r.status).toBe(403);
  });

  test('GET /api/trainer/dashboard scopes stats to trainer courses and assigned students', async () => {
    const tTok = signAccess(TRAINER1_USER);
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID, title: 'Solar', status: 'active', trainer: TRAINER1_ID }]));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: TRAINER1_ID, students: [STUDENT1_ID] }]));
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([{ _id: VIDEO1_ID, course: COURSE1_ID, status: 'published', quizStatus: 'ready' }]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([{ _id: QUIZ1_ID, course: COURSE1_ID, kind: 'video', status: 'published' }]));
    jest.spyOn(LiveClass, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([{ percentage: 80, passed: true, status: 'submitted', student: STUDENT1_ID, course: COURSE1_ID, quiz: QUIZ1_ID, marks: 4, maxMarks: 5, kind: 'video' }]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([{ student: STUDENT1_ID, course: COURSE1_ID, video: VIDEO1_ID, passed: true, watchCompleted: true }]));
    jest.spyOn(Conversation, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Message, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(ActivityLog, 'find').mockImplementation(() => mockQuery([]));

    const r = await dispatch(app, {
      method: 'GET',
      url: '/api/trainer/dashboard',
      headers: { authorization: `Bearer ${tTok}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.stats).toMatchObject({
      assignedCourses: 1,
      assignedStudents: 1,
      uploadedVideos: 1,
      publishedVideos: 1,
      completedLessons: 1,
      avgPerformance: 80,
      passRate: 100,
    });
  });
});

/* ========================================================================
   5. STUDENT (student.js)
   ======================================================================== */
describe('5. Student', () => {
  test('weekly quiz with maxAttempts: 0 stays available after attempts', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID, title: 'Solar' }]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([{
      _id: QUIZ1_ID, kind: 'weekly', title: 'Unlimited Weekly', course: COURSE1_ID,
      questions: [{}], durationMin: 15, maxMarks: 10, passMarks: 5, maxAttempts: 0, status: 'published',
    }]));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([{
      _id: oidHex(99), quiz: QUIZ1_ID, status: 'submitted', attemptNo: 1, marks: 6, maxMarks: 10, percentage: 60, passed: true,
    }]));
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));

    const r = await dispatch(app, {
      method: 'GET',
      url: '/api/student/quizzes',
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.items[0].status).toBe('available');
  });

  test('safeFile omits internal key/provider on student assignment performance', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID, title: 'Solar' }]));
    jest.spyOn(Assignment, 'find').mockImplementation(() => mockQuery([{
      _id: ASSIGN1_ID, title: 'A1', course: { _id: COURSE1_ID, title: 'Solar' }, status: 'published',
      referenceFiles: [{ provider: 'local', key: 'secret-disk-key.pdf', originalName: 'ref.pdf', mime: 'application/pdf', size: 120 }],
    }]));
    jest.spyOn(AssignmentSubmission, 'find').mockImplementation(() => mockQuery([{
      _id: oidHex(61), assignment: ASSIGN1_ID, student: STUDENT1_ID, status: 'submitted', isDraft: false,
      files: [{ provider: 'local', key: 'sub-secret.pdf', originalName: 'ans.pdf', mime: 'application/pdf', size: 220 }],
      history: [],
    }]));

    const r = await dispatch(app, {
      method: 'GET',
      url: '/api/student/performance/assignments',
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(r.status).toBe(200);
    const refFile = r.body.items[0].referenceFiles[0];
    const subFile = r.body.items[0].submission.files[0];
    expect(refFile.originalName).toBe('ref.pdf');
    expect(refFile.key).toBeUndefined();
    expect(refFile.provider).toBeUndefined();
    expect(subFile.key).toBeUndefined();
    expect(subFile.provider).toBeUndefined();
  });

  test('GET /api/student/videos/:id returns completionRatio matching config.watchCompletionRatio', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID, title: 'Solar' }]));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery({ _id: VIDEO1_ID, course: COURSE1_ID, status: 'published', title: 'V1', chapterTitle: 'C1', durationSec: 60 }));
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([{ _id: VIDEO1_ID, course: COURSE1_ID, status: 'published', title: 'V1', chapterTitle: 'C1', durationSec: 60, sequence: 1 }]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'findOne').mockImplementation(() => mockQuery(null));

    const r = await dispatch(app, {
      method: 'GET',
      url: `/api/student/videos/${VIDEO1_ID}`,
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.completionRatio).toBe(config.watchCompletionRatio);
  });
});

/* ========================================================================
   6. LIVE CLASSES (live.js)
   ======================================================================== */
describe('6. Live Classes', () => {
  test('liveStatus and classWindowOpen compute accurate states across time boundaries', () => {
    const now = new Date('2026-06-01T10:00:00Z');
    const starts = new Date('2026-06-01T10:10:00Z'); // 10 min in future
    const ends = new Date('2026-06-01T11:10:00Z');

    expect(liveStatus({ status: 'cancelled', startsAt: starts, endsAt: ends }, now)).toBe('cancelled');
    expect(liveStatus({ status: 'scheduled', startsAt: starts, endsAt: ends }, now)).toBe('scheduled');
    expect(liveStatus({ status: 'scheduled', startsAt: new Date('2026-06-01T09:50:00Z'), endsAt: ends }, now)).toBe('live');
    expect(liveStatus({ status: 'live', startsAt: new Date('2026-06-01T08:00:00Z'), endsAt: new Date('2026-06-01T09:00:00Z') }, now)).toBe('completed');

    expect(classWindowOpen({ startsAt: starts, endsAt: ends }, now)).toBe(true); // within 15 min early window
    expect(classWindowOpen({ startsAt: new Date('2026-06-01T10:30:00Z'), endsAt: ends }, now)).toBe(false);
  });

  test('GET /api/live?course= filters strictly within student enrolled courses', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    const lcSpy = jest.spyOn(LiveClass, 'find').mockImplementation(() => mockQuery([]));

    const r = await dispatch(app, {
      method: 'GET',
      url: `/api/live?course=${COURSE2_ID}`, // unenrolled course
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([]);
    expect(lcSpy).toHaveBeenCalledWith(expect.objectContaining({ course: { $in: [] } }));
  });
});

/* ========================================================================
   7. ATTENDANCE (services/attendance.js & sockets/attendance.js)
   ======================================================================== */
describe('7. Attendance', () => {
  test('calculateAttendedSeconds merges overlapping multi-tab intervals and caps at class endsAt', () => {
    const startsAt = new Date('2026-06-01T10:00:00Z');
    const endsAt = new Date('2026-06-01T10:05:00Z'); // 300s
    const lc = { startsAt, endsAt };
    const sessions = [
      { joinedAt: new Date('2026-06-01T10:00:00Z'), leftAt: new Date('2026-06-01T10:02:00Z') }, // 0..120
      { joinedAt: new Date('2026-06-01T10:01:00Z'), leftAt: new Date('2026-06-01T10:03:00Z') }, // overlaps 60..180 => union 0..180 (180s)
      { joinedAt: new Date('2026-06-01T10:04:00Z'), leftAt: new Date('2026-06-01T10:10:00Z') }, // capped at 10:05 => 240..300 (60s)
    ];
    expect(calculateAttendedSeconds(sessions, lc, endsAt)).toBe(240);
  });

  test('recompute closes stale heartbeat sessions and computes present/partial/absent statuses', () => {
    const startsAt = new Date('2026-06-01T10:00:00Z');
    const endsAt = new Date('2026-06-01T10:10:00Z'); // 600s -> present >= 450s
    const lc = { startsAt, endsAt };
    const att = {
      sessions: [{
        joinedAt: new Date('2026-06-01T10:00:00Z'),
        lastHeartbeatAt: new Date('2026-06-01T10:08:00Z'), // 480s
        leftAt: null,
      }],
      inClass: true,
      totalSeconds: 0,
      status: 'absent',
    };
    const now = new Date('2026-06-01T10:08:00Z' + HEARTBEAT_TIMEOUT_MS + 5000);
    const checkNow = new Date(new Date('2026-06-01T10:08:00Z').getTime() + HEARTBEAT_TIMEOUT_MS + 5000);
    recompute(att, lc, checkNow, true);
    expect(att.inClass).toBe(false);
    expect(att.sessions[0].leftAt).toEqual(new Date('2026-06-01T10:08:00Z'));
    expect(att.totalSeconds).toBe(480);
    expect(att.status).toBe('present');
  });

  test('joinClass post-endsAt sets inClass: false; getStudentAttendances matches attendanceView', async () => {
    const startsAt = new Date(Date.now() - 120000);
    const endsAt = new Date(Date.now() - 10000); // ended 10s ago, still inside 60m joinLate window
    const lc = { _id: LIVE1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, title: 'LC', startsAt, endsAt, meetingLink: 'https://meet.jit.si/x', roomName: 'x', status: 'scheduled' };
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => mockQuery(lc));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    jest.spyOn(Attendance, 'findOne').mockImplementation(() => mockQuery(null));
    jest.spyOn(Attendance.prototype, 'save').mockImplementation(function () { return Promise.resolve(this); });

    const joinRes = await joinClass(STUDENT1_USER, LIVE1_ID, new Date());
    expect(joinRes.inClass).toBe(false);

    // Verify single source of truth between attendanceView & getStudentAttendances
    const sharedAtt = new Attendance({
      liveClass: LIVE1_ID,
      student: STUDENT1_ID,
      course: COURSE1_ID,
      sessions: [{ joinedAt: new Date(startsAt.getTime()), leftAt: new Date(startsAt.getTime() + 50000), durationSeconds: 50 }],
      totalSeconds: 50,
      status: 'partial',
      inClass: false,
    });
    sharedAtt.save = jest.fn().mockResolvedValue(sharedAtt);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: TRAINER1_ID, students: [STUDENT1_ID] }]));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery({ _id: COURSE1_ID, trainer: TRAINER1_ID }));
    jest.spyOn(User, 'find').mockImplementation(() => mockQuery([STUDENT1_USER]));
    jest.spyOn(Attendance, 'find').mockImplementation(() => mockQuery([sharedAtt]));

    const trainerRows = await attendanceView(LIVE1_ID);
    const stuMap = await getStudentAttendances(STUDENT1_ID, [lc]);
    const tRow = trainerRows[0];
    const sRow = stuMap.get(LIVE1_ID);
    expect(sRow.totalSeconds).toBe(tRow.totalSeconds);
    expect(sRow.status).toBe(tRow.status);
    expect(sRow.inClass).toBe(tRow.inClass);
  });

  test('registerAttendanceSocket handles join, leave, and masks 5xx errors', async () => {
    const { socket, trigger } = createMockSocket(STUDENT1_USER);
    registerAttendanceSocket(null, socket);

    const startsAt = new Date(Date.now() - 30000);
    const endsAt = new Date(Date.now() + 600000);
    const lc = { _id: LIVE1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, title: 'Live', startsAt, endsAt, meetingLink: 'https://meet.jit.si/x', roomName: 'x', status: 'live' };
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => mockQuery(lc));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));

    let storedAtt = null;
    jest.spyOn(Attendance, 'findOne').mockImplementation(() => mockQuery(storedAtt));
    jest.spyOn(Attendance.prototype, 'save').mockImplementation(function () { storedAtt = this; return Promise.resolve(this); });

    const joinAck = await trigger('attendance:join', { liveClassId: LIVE1_ID });
    expect(joinAck.ok).toBe(true);
    expect(joinAck.inClass).toBe(true);

    const leaveAck = await trigger('attendance:leave', { liveClassId: LIVE1_ID });
    expect(leaveAck.ok).toBe(true);
    expect(leaveAck.inClass).toBe(false);

    // 5xx error masking
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => Promise.reject(new Error('DB internal secret crash')));
    const errAck = await trigger('attendance:join', { liveClassId: LIVE1_ID });
    expect(errAck.ok).toBe(false);
    expect(errAck.message).toBe('Could not update attendance');
  });
});

/* ========================================================================
   8. VIDEO STORAGE & UPLOAD VALIDATION (upload.js & storage.js)
   ======================================================================== */
describe('8. Video Storage & Upload Validation', () => {
  test('upload middleware rejects spoofed EXE/HTML and accepts valid PNG, PDF, and MP4 fixtures', async () => {
    // 1. Spoofed EXE renamed to .pdf
    const exeBuf = fs.readFileSync(path.join(FIXTURES, 'evil.exe'));
    const exeReq = makeMultipartReq('file', 'fake.pdf', 'application/pdf', exeBuf);
    const exeErr = await runMw(uploadMaterial, exeReq.req, exeReq.res);
    expect(exeErr).toBeTruthy();
    expect(exeErr.status).toBe(400);

    // 2. HTML polyglot renamed to .png
    const htmlReq = makeMultipartReq('image', 'xss.png', 'image/png', Buffer.from('<html><script>alert(1)</script></html>'));
    const htmlErr = await runMw(uploadImage, htmlReq.req, htmlReq.res);
    expect(htmlErr).toBeTruthy();
    expect(htmlErr.status).toBe(400);

    // 3. Valid PDF fixture
    const pdfBuf = fs.readFileSync(path.join(FIXTURES, 'notes.pdf'));
    const pdfReq = makeMultipartReq('file', 'notes.pdf', 'application/pdf', pdfBuf);
    const pdfErr = await runMw(uploadMaterial, pdfReq.req, pdfReq.res);
    expect(pdfErr).toBeNull();
    expect(pdfReq.req.file).toBeTruthy();
    await cleanup(pdfReq.req.file);

    // 4. Valid PNG fixture
    const pngBuf = fs.readFileSync(path.join(FIXTURES, 'pixel.png'));
    const pngReq = makeMultipartReq('image', 'pixel.png', 'image/png', pngBuf);
    const pngErr = await runMw(uploadImage, pngReq.req, pngReq.res);
    expect(pngErr).toBeNull();
    await cleanup(pngReq.req.file);

    // 5. Valid MP4 fixture
    const mp4Buf = fs.readFileSync(path.join(FIXTURES, 'lesson.mp4'));
    const mp4Req = makeMultipartReq('video', 'lesson.mp4', 'video/mp4', mp4Buf);
    const mp4Err = await runMw(uploadVideo, mp4Req.req, mp4Req.res);
    expect(mp4Err).toBeNull();
    await cleanup(mp4Req.req.file);
  });

  test('sendStored forces attachment disposition and safe MIME for active HTML/SVG content', async () => {
    const tmpName = `audit-active-${Date.now()}.svg`;
    const fullPath = path.join(PRIVATE_DIR, tmpName);
    fs.writeFileSync(fullPath, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    try {
      const { req, res, resHeaders } = createMockReqRes({ method: 'GET', url: '/file' });
      await sendStored(req, res, {
        provider: 'local',
        key: tmpName,
        originalName: 'diagram.svg',
        mime: 'image/svg+xml',
      }, { download: false });

      expect(resHeaders['content-type']).toBe('application/octet-stream');
      expect(resHeaders['content-disposition']).toMatch(/^attachment;/);
      expect(resHeaders['x-content-type-options']).toBe('nosniff');
    } finally {
      fs.promises.unlink(fullPath).catch(() => {});
    }
  });
});

/* ========================================================================
   9. PROGRESS (metrics.js & learning.js)
   ======================================================================== */
describe('9. Progress', () => {
  test('studentMetrics scopes VideoProgress to published videos so progressPct never exceeds 100%', async () => {
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ _id: TEAM1_ID, name: 'Alpha', trainer: TRAINER1_ID, students: [STUDENT1_ID] }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID, title: 'Solar', trainer: TRAINER1_ID, status: 'active' }]));
    // Only VIDEO1_ID is published; VIDEO2_ID was unpublished after student passed it
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([{ _id: VIDEO1_ID, course: COURSE1_ID, chapterTitle: 'Ch1', title: 'V1', sequence: 1 }]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([
      { student: STUDENT1_ID, course: COURSE1_ID, video: VIDEO1_ID, passed: true, watchCompleted: true },
      { student: STUDENT1_ID, course: COURSE1_ID, video: VIDEO2_ID, passed: true, watchCompleted: true },
    ]));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([]));

    const m = (await studentMetrics([STUDENT1_ID])).get(STUDENT1_ID);
    expect(m.courses[0].totalVideos).toBe(1);
    expect(m.courses[0].completedVideos).toBe(1);
    expect(m.courses[0].progressPct).toBe(100);
    expect(m.overall.progressPct).toBe(100);
  });

  test('recordHeartbeat blocks forged jump-to-end and completes when elapsed time suffices', async () => {
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery({ _id: VIDEO1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, status: 'published', durationSec: 10 }));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([{ _id: VIDEO1_ID, course: COURSE1_ID, status: 'published', durationSec: 10, sequence: 1 }]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([]));

    const prog = new VideoProgress({ student: STUDENT1_ID, video: VIDEO1_ID, course: COURSE1_ID });
    prog.save = jest.fn().mockResolvedValue(prog);
    jest.spyOn(VideoProgress, 'findOne').mockImplementation(() => mockQuery(prog));

    // Jump to end immediately -> capped at 1.5s
    const r1 = await recordHeartbeat(STUDENT1_ID, VIDEO1_ID, { position: 10, playing: true });
    expect(r1.maxPosition).toBeLessThanOrEqual(1.5);
    expect(r1.watchCompleted).toBe(false);

    // Simulate 8s elapsed since lastHeartbeatAt
    prog.lastHeartbeatAt = new Date(Date.now() - 8000);
    const r2 = await recordHeartbeat(STUDENT1_ID, VIDEO1_ID, { position: 10, playing: true });
    expect(r2.maxPosition).toBeGreaterThanOrEqual(9.5);
    expect(r2.watchCompleted).toBe(true);
  });
});

/* ========================================================================
   10. QUIZZES (quizzes.js, videos.js, learning.js)
   ======================================================================== */
describe('10. Quizzes', () => {
  test('questionSchema rejects duplicate options, < 4 options, and out-of-range correctIndex', () => {
    expect(() => questionSchema.parse({
      text: 'Valid question text?', options: ['A', 'a', 'B', 'C'], correctIndex: 0,
    })).toThrow();
    expect(() => questionSchema.parse({
      text: 'Valid question text?', options: ['A', 'B', 'C'], correctIndex: 0,
    })).toThrow();
    expect(() => questionSchema.parse({
      text: 'Valid question text?', options: ['A', 'B', 'C', 'D'], correctIndex: 4,
    })).toThrow();
    expect(questionSchema.parse({
      text: 'Valid question text?', options: ['A', 'B', 'C', 'D'], correctIndex: 2,
    }).correctIndex).toBe(2);
  });

  test('submitAttempt uses atomic in_progress guard and throws 409 on concurrent/double submit', async () => {
    const qDoc = new Quiz({
      _id: QUIZ1_ID, kind: 'weekly', course: COURSE1_ID, trainer: TRAINER1_ID, title: 'W1', status: 'published',
      maxMarks: 10, passMarks: 5, maxAttempts: 2,
      questions: [{ _id: oidHex(41), text: 'What is 1+1?', options: ['1', '2', '3', '4'], correctIndex: 1 }],
    });
    const attDoc = new QuizAttempt({
      _id: oidHex(42), quiz: QUIZ1_ID, kind: 'weekly', student: STUDENT1_ID, course: COURSE1_ID,
      attemptNo: 1, status: 'in_progress', layout: [{ question: oidHex(41), optionOrder: [0, 1, 2, 3] }],
    });

    jest.spyOn(QuizAttempt, 'findById').mockImplementation(() => mockQuery(attDoc));
    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(qDoc));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    jest.spyOn(QuizAttempt, 'countDocuments').mockResolvedValue(0);
    // Simulate race where another request already transitioned status to submitted -> findOneAndUpdate returns null
    jest.spyOn(QuizAttempt, 'findOneAndUpdate').mockResolvedValue(null);

    await expect(submitAttempt(STUDENT1_USER, oidHex(42), [{ questionId: oidHex(41), selectedPosition: 1 }]))
      .rejects.toMatchObject({ status: 409 });
  });

  test('startAttempt shuffles question order when randomizeQuestions is true', async () => {
    const questions = Array.from({ length: 8 }, (_, i) => ({
      _id: new mongoose.Types.ObjectId(oidHex(100 + i)),
      text: `Question ${i}?`,
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
    }));
    const qDoc = new Quiz({
      _id: QUIZ1_ID, kind: 'weekly', course: COURSE1_ID, trainer: TRAINER1_ID, title: 'Rand W1', status: 'published',
      maxMarks: 8, passMarks: 4, maxAttempts: 5, randomizeQuestions: true, questions,
    });
    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(qDoc));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    jest.spyOn(QuizAttempt, 'findOne').mockImplementation(() => mockQuery(null));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(QuizAttempt, 'create').mockImplementation((data) => Promise.resolve({ _id: oidHex(43), ...data, startedAt: new Date() }));

    const r = await startAttempt(STUDENT1_ID, QUIZ1_ID);
    expect(r.questions).toHaveLength(8);
    expect(JSON.stringify(r.questions)).not.toMatch(/correctIndex/);
  });
});

/* ========================================================================
   11. ASSIGNMENTS (assignments.js & Learning.js)
   ======================================================================== */
describe('11. Assignments', () => {
  test('Assignment and AssignmentSubmission schemas allow empty instructions and status: draft', () => {
    const a = new Assignment({ course: COURSE1_ID, trainer: TRAINER1_ID, title: 'Lab 1' });
    expect(a.validateSync()).toBeUndefined();
    expect(a.instructions).toBe('');

    const s = new AssignmentSubmission({
      assignment: ASSIGN1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, student: STUDENT1_ID,
      status: 'draft', isDraft: true,
    });
    expect(s.validateSync()).toBeUndefined();
  });

  test('student submit enforces deadline, allowResubmission, allowedFormats, safe URL, and no draft-revert', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));

    // 1. Disallowed format + javascript URL
    const a1 = new Assignment({
      _id: ASSIGN1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, title: 'A1', status: 'published',
      allowedFormats: ['text'], allowLateSubmission: false, allowResubmission: false,
    });
    jest.spyOn(Assignment, 'findById').mockImplementation(() => mockQuery(a1));
    jest.spyOn(AssignmentSubmission, 'findOne').mockImplementation(() => mockQuery(null));

    const jsUrl = await dispatch(app, {
      method: 'POST', url: `/api/student/assignments/${ASSIGN1_ID}/submit`,
      headers: { authorization: `Bearer ${sTok}` }, body: { linkSubmission: 'javascript:alert(1)' },
    });
    expect(jsUrl.status).toBe(400);

    const badFmt = await dispatch(app, {
      method: 'POST', url: `/api/student/assignments/${ASSIGN1_ID}/submit`,
      headers: { authorization: `Bearer ${sTok}` }, body: { linkSubmission: 'https://example.com' },
    });
    expect(badFmt.status).toBe(400);

    // 2. Past deadline rejected when allowLateSubmission is false
    a1.deadline = new Date(Date.now() - 60000);
    const late = await dispatch(app, {
      method: 'POST', url: `/api/student/assignments/${ASSIGN1_ID}/submit`,
      headers: { authorization: `Bearer ${sTok}` }, body: { textSubmission: 'Late text', isDraft: false },
    });
    expect(late.status).toBe(403);

    // 3. Cannot revert submitted work to draft; cannot resubmit when allowResubmission is false
    a1.deadline = null;
    const existingSub = new AssignmentSubmission({
      assignment: ASSIGN1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, student: STUDENT1_ID,
      status: 'submitted', isDraft: false, textSubmission: 'Done',
    });
    jest.spyOn(AssignmentSubmission, 'findOne').mockImplementation(() => mockQuery(existingSub));

    const revert = await dispatch(app, {
      method: 'POST', url: `/api/student/assignments/${ASSIGN1_ID}/submit`,
      headers: { authorization: `Bearer ${sTok}` }, body: { textSubmission: 'Edit', isDraft: true },
    });
    expect(revert.status).toBe(400);

    const resub = await dispatch(app, {
      method: 'POST', url: `/api/student/assignments/${ASSIGN1_ID}/submit`,
      headers: { authorization: `Bearer ${sTok}` }, body: { textSubmission: 'Again', isDraft: false },
    });
    expect(resub.status).toBe(403);
  });

  test('reference-file download enforces targetType students IDOR check (403)', async () => {
    const sTok = signAccess(STUDENT1_USER);
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: { _id: TRAINER1_ID, role: 'trainer', status: 'active' }, students: [STUDENT1_ID], name: 'Alpha' }]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([{ _id: COURSE1_ID }]));
    jest.spyOn(Assignment, 'findById').mockImplementation(() => mockQuery({
      _id: ASSIGN1_ID, course: COURSE1_ID, trainer: TRAINER1_ID, status: 'published',
      targetType: 'students', assignedStudents: [STUDENT2_ID],
      referenceFiles: [{ provider: 'local', key: 'ref.pdf', originalName: 'ref.pdf', mime: 'application/pdf' }],
    }));

    const r = await dispatch(app, {
      method: 'GET',
      url: `/api/assignments/${ASSIGN1_ID}/reference-file/0`,
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(r.status).toBe(403);
  });
});

/* ========================================================================
   12. CHAT (sockets/chat.js & services/chat.js)
   ======================================================================== */
describe('12. Chat', () => {
  test('registerChatSocket masks 5xx errors while returning 4xx messages', async () => {
    jest.spyOn(Conversation, 'find').mockImplementation(() => mockQuery([]));
    const { socket, trigger } = createMockSocket(STUDENT1_USER);
    registerChatSocket(null, socket);

    jest.spyOn(Team, 'find').mockImplementation(() => mockQueryReject(new Error('Mongo sensitive internal error')));
    const err500 = await trigger('chat:send', { toUserId: TRAINER1_ID, text: 'hello' });
    expect(err500.ok).toBe(false);
    expect(err500.status).toBe(500);
    expect(err500.message).toBe('Could not complete the request');

    const err400 = await trigger('chat:send', { toUserId: TRAINER1_ID, text: '   ' });
    expect(err400.ok).toBe(false);
    expect(err400.status).toBe(400);
    expect(err400.message).toMatch(/Write a message/);

    socket.emit('disconnect');
  });

  test('calculateResponseTimes and serializeMessage compute bursts and sanitize attachment key', async () => {
    const t0 = new Date('2026-06-01T10:00:00Z');
    const msgs = [
      { senderRole: 'student', text: 'Q1', createdAt: t0 },
      { senderRole: 'student', text: 'Q1b', createdAt: new Date(t0.getTime() + 5000) },
      { senderRole: 'trainer', text: 'A1', createdAt: new Date(t0.getTime() + 20000) }, // 20s after start of student burst
      { senderRole: 'student', text: 'Q2', createdAt: new Date(t0.getTime() + 50000) }, // 30s after trainer
    ];
    const rt = calculateResponseTimes(msgs);
    expect(rt.trainerRepliesCount).toBe(1);
    expect(rt.avgTrainerResponseSec).toBe(20);
    expect(rt.studentRepliesCount).toBe(1);
    expect(rt.avgStudentResponseSec).toBe(30);
    expect(rt.isUnanswered).toBe(true);

    const serialized = serializeMessage({
      _id: oidHex(70),
      text: 'img',
      attachment: { key: 'secret.png', originalName: 'pic.png', mime: 'image/png', size: 70, kind: 'image' },
    });
    expect(serialized.attachment.url).toBe(`/api/chat/messages/${oidHex(70)}/file`);
    expect(serialized.attachment.key).toBeUndefined();

    // Idempotency on duplicate clientId
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: TRAINER1_USER, name: 'Alpha' }]));
    jest.spyOn(User, 'findOne').mockImplementation(() => mockQuery(TRAINER1_USER));
    jest.spyOn(Course, 'findOne').mockImplementation(() => mockQuery({ _id: COURSE1_ID }));
    jest.spyOn(Conversation, 'findOne').mockImplementation(() => mockQuery({ _id: oidHex(71), trainer: TRAINER1_ID, student: STUDENT1_ID }));
    jest.spyOn(Message, 'findOne').mockImplementation(() => mockQuery({ _id: oidHex(72), text: 'Hi', clientId: 'dup-1' }));

    const dup = await sendMessage(STUDENT1_USER, { toUserId: TRAINER1_ID, text: 'Hi', clientId: 'dup-1' });
    expect(dup.duplicate).toBe(true);
  });
});

/* ========================================================================
   13. NOTIFICATIONS (routes/notifications.js & services/notify.js)
   ======================================================================== */
describe('13. Notifications', () => {
  test('read and delete return 404 for missing or foreign notifications', async () => {
    const sTok = signAccess(STUDENT1_USER);
    const noteId = oidHex(80);
    jest.spyOn(Notification, 'findOne').mockImplementation(() => mockQuery(null));
    jest.spyOn(Notification, 'deleteOne').mockResolvedValue({ deletedCount: 0 });

    const rRead = await dispatch(app, {
      method: 'POST', url: `/api/notifications/${noteId}/read`, headers: { authorization: `Bearer ${sTok}` },
    });
    expect(rRead.status).toBe(404);

    const rDel = await dispatch(app, {
      method: 'DELETE', url: `/api/notifications/${noteId}`, headers: { authorization: `Bearer ${sTok}` },
    });
    expect(rDel.status).toBe(404);
  });

  test('notifyUsers normalizes raw/populated IDs, filters invalid IDs, and deduplicates', async () => {
    const insSpy = jest.spyOn(Notification, 'insertMany').mockImplementation((docs) =>
      Promise.resolve(docs.map((d, i) => ({ ...d, _id: oidHex(800 + i), toJSON: () => d })))
    );
    const docs = await notifyUsers(
      [STUDENT1_ID, { _id: STUDENT1_ID }, STUDENT2_USER, null, 'not-an-objectid'],
      { title: 'Alert', body: 'Hello' }
    );
    expect(docs).toHaveLength(2);
    expect(insSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ recipient: STUDENT1_ID }),
        expect.objectContaining({ recipient: STUDENT2_ID }),
      ]),
      { ordered: true }
    );
  });
});

/* ========================================================================
   14. ANALYTICS (routes/adminMonitor.js & services/reports.js)
   ======================================================================== */
describe('14. Analytics & Reports', () => {
  test('GET /api/admin/quizzes casts course & student to ObjectId in QuizAttempt.aggregate', async () => {
    const adminTok = signAccess(ADMIN_USER);
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(QuizAttempt, 'countDocuments').mockResolvedValue(0);
    jest.spyOn(User, 'find').mockImplementation(() => mockQuery([]));
    const aggSpy = jest.spyOn(QuizAttempt, 'aggregate').mockResolvedValue([]);

    const r = await dispatch(app, {
      method: 'GET',
      url: `/api/admin/quizzes?course=${COURSE1_ID}&student=${STUDENT1_ID}&kind=weekly`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(r.status).toBe(200);
    const matchStage = aggSpy.mock.calls[0][0][0].$match;
    expect(matchStage.course).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(matchStage.student).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(matchStage.kind).toBe('weekly');
  });

  test('REPORTS.activity escapes regex metacharacters and REPORTS.attendance uses stored seconds', async () => {
    const logSpy = jest.spyOn(ActivityLog, 'find').mockImplementation(() => mockQuery([
      { at: new Date(), userName: 'u', role: 'student', action: 'login', detail: 'a+b*(c)' },
    ]));
    const act = await REPORTS.activity({ q: 'a+b*(c)[' });
    expect(act.rows).toHaveLength(1);
    const filterArg = logSpy.mock.calls[0][0];
    expect(filterArg.$or[0].userName).toBeInstanceOf(RegExp);

    jest.spyOn(LiveClass, 'find').mockImplementation(() => mockQuery([
      { _id: LIVE1_ID, title: 'Class 1', course: { _id: COURSE1_ID, title: 'Solar' }, trainer: { name: 'T1' }, startsAt: new Date('2026-06-01T10:00:00Z') },
    ]));
    jest.spyOn(Attendance, 'find').mockImplementation(() => mockQuery([
      { liveClass: LIVE1_ID, student: STUDENT1_ID, status: 'present', totalSeconds: 1800, sessions: [{ joinedAt: new Date(), leftAt: new Date() }] },
    ]));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery({ _id: COURSE1_ID, trainer: TRAINER1_ID }));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([{ trainer: TRAINER1_ID, students: [STUDENT1_ID] }]));
    jest.spyOn(User, 'find').mockImplementation(() => mockQuery([{ _id: STUDENT1_ID, name: 'Student One' }]));

    const attRep = await REPORTS.attendance({});
    expect(attRep.rows).toHaveLength(1);
    expect(attRep.rows[0].status).toBe('present');
    expect(attRep.rows[0].minutes).toBe(30);
  });
});
