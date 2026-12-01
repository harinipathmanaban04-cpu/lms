import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import { Readable, PassThrough } from 'node:stream';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Team, Course } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt, StudyMaterial, Certificate, Assignment, AssignmentSubmission } from '../models/Learning.js';
import { Conversation, Message, Notification, Attendance, LiveClass, ActivityLog } from '../models/Comms.js';
import { signAccess, loadUser } from '../middleware/auth.js';

function dispatch(app, { method = 'GET', url = '/', headers = {}, body } = {}) {
  const normHeaders = {};
  for (const [k, v] of Object.entries(headers)) normHeaders[k.toLowerCase()] = v;
  let payloadBuf = null;
  if (body !== undefined) {
    payloadBuf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    normHeaders['content-type'] = normHeaders['content-type'] || 'application/json';
    normHeaders['content-length'] = String(payloadBuf.length);
  }
  const sock = Object.assign(new PassThrough(), { remoteAddress: '127.0.0.1' });
  const req = new Readable({ read() {} });
  Object.assign(req, {
    method,
    url,
    originalUrl: url,
    headers: normHeaders,
    socket: sock,
    connection: sock,
    get: (name) => normHeaders[String(name).toLowerCase()],
    header: (name) => normHeaders[String(name).toLowerCase()],
    is: (type) => (normHeaders['content-type'] || '').includes(type),
  });
  if (payloadBuf) req.push(payloadBuf);
  req.push(null);

  const res = new EventEmitter();
  const resHeaders = {};
  const chunks = [];
  Object.assign(res, {
    writable: true,
    writableEnded: false,
    writableFinished: false,
    finished: false,
    statusCode: 200,
    statusMessage: 'OK',
    headersSent: false,
    locals: {},
    setHeader: (k, v) => { resHeaders[k.toLowerCase()] = v; },
    getHeader: (k) => resHeaders[k.toLowerCase()],
    getHeaders: () => ({ ...resHeaders }),
    hasHeader: (k) => k.toLowerCase() in resHeaders,
    removeHeader: (k) => { delete resHeaders[k.toLowerCase()]; },
    writeHead: (code, hdrs = {}) => {
      res.statusCode = code;
      res.headersSent = true;
      for (const [k, v] of Object.entries(hdrs)) res.setHeader(k, v);
      return res;
    },
    write: (chunk, enc, cb) => {
      res.headersSent = true;
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
      if (typeof enc === 'function') enc();
      else if (typeof cb === 'function') cb();
      return true;
    },
    end: (chunk, enc, cb) => {
      res.headersSent = true;
      if (chunk && typeof chunk !== 'function') chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
      res.writableEnded = true;
      res.writableFinished = true;
      res.finished = true;
      res.emit('finish');
      if (typeof chunk === 'function') chunk();
      else if (typeof enc === 'function') enc();
      else if (typeof cb === 'function') cb();
      return res;
    },
    destroy: () => { res.emit('close'); },
  });

  return new Promise((resolve, reject) => {
    res.on('finish', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(text); } catch { /* ignore */ }
      resolve({ status: res.statusCode, headers: resHeaders, body: json, text });
    });
    res.on('error', reject);
    app(req, res, (err) => (err ? reject(err) : resolve({ status: res.statusCode, headers: resHeaders, body: null, text: '' })));
  });
}

function mockQuery(result) {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    session: () => q,
    lean: () => Promise.resolve(result),
    then: (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected),
    catch: (onRejected) => Promise.resolve(result).catch(onRejected),
  };
  return q;
}

describe('Account Management: Deactivate, Activate & Permanent Delete', () => {
  const app = createApp();
  const ADMIN_ID = '650000000000000000000001';
  const STUDENT_ID = '650000000000000000000002';
  const TRAINER_ID = '650000000000000000000003';
  let usersDb;
  let adminUser;
  let adminTok;
  let passwordHash;

  beforeAll(async () => {
    passwordHash = await User.hash('TestPass@123');
  });

  beforeEach(() => {
    usersDb = new Map();
    const makeUser = (id, role, name, email) => {
      const doc = {
        _id: new mongoose.Types.ObjectId(id),
        name,
        email,
        phone: '9876543210',
        role,
        status: 'active',
        passwordHash,
        verifyPassword: (plain) => Promise.resolve(plain === 'TestPass@123'),
        save: jest.fn(async function save() { usersDb.set(String(this._id), this); return this; }),
        deleteOne: jest.fn(async function del() { usersDb.delete(String(this._id)); return { deletedCount: 1 }; }),
        toJSON() {
          return { _id: String(this._id), name: this.name, email: this.email, phone: this.phone, role: this.role, status: this.status };
        },
      };
      usersDb.set(String(doc._id), doc);
      return doc;
    };

    adminUser = makeUser(ADMIN_ID, 'admin', 'Super Admin', 'admin@learnhub.test');
    makeUser(STUDENT_ID, 'student', 'Student One', 'student1@learnhub.test');
    makeUser(TRAINER_ID, 'trainer', 'Trainer One', 'trainer1@learnhub.test');
    adminTok = signAccess(adminUser);

    jest.spyOn(User, 'findById').mockImplementation((id) => mockQuery(usersDb.get(String(id)) || null));
    jest.spyOn(User, 'findOne').mockImplementation((filter = {}) => {
      const found = [...usersDb.values()].find((u) => !filter.email || u.email === filter.email) || null;
      return mockQuery(found);
    });
    jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
      const list = [...usersDb.values()].filter((u) => {
        if (filter.role) {
          if (typeof filter.role === 'string' && u.role !== filter.role) return false;
          if (filter.role.$in && !filter.role.$in.includes(u.role)) return false;
        }
        if (filter.status && u.status !== filter.status) return false;
        return true;
      });
      return mockQuery(list);
    });
    jest.spyOn(User, 'countDocuments').mockImplementation((filter = {}) => {
      const list = [...usersDb.values()].filter((u) => {
        if (filter.role) {
          if (typeof filter.role === 'string' && u.role !== filter.role) return false;
          if (filter.role.$in && !filter.role.$in.includes(u.role)) return false;
        }
        if (filter.status && u.status !== filter.status) return false;
        return true;
      });
      return Promise.resolve(list.length);
    });
    jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Team, 'findOne').mockImplementation(() => mockQuery(null));
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('student lifecycle: deactivate blocks login, reactivate restores login, delete removes account & blocks login', async () => {
    const sUser = usersDb.get(STUDENT_ID);
    const sTok = signAccess(sUser);

    // 1. Deactivate student
    const deact = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${STUDENT_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'inactive' },
    });
    expect(deact.status).toBe(200);
    expect(deact.body.user.status).toBe('inactive');

    // Idempotent repeat deactivation
    const deactAgain = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${STUDENT_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'inactive' },
    });
    expect(deactAgain.status).toBe(200);
    expect(deactAgain.body.unchanged).toBe(true);

    // 2. Deactivated student cannot log in and existing token is rejected
    const blockedLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'student1@learnhub.test', password: 'TestPass@123', portal: 'student' },
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('ACCOUNT_INACTIVE');
    await expect(loadUser({ id: STUDENT_ID, role: 'student' })).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_INACTIVE' });

    // 3. Reactivate student
    const react = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${STUDENT_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'active' },
    });
    expect(react.status).toBe(200);
    expect(react.body.user.status).toBe('active');

    // 4. Reactivated student can log in
    const okLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'student1@learnhub.test', password: 'TestPass@123', portal: 'student' },
    });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.token).toBeTruthy();

    // 5. Permanently delete student
    const teamSpy = jest.spyOn(Team, 'updateMany').mockResolvedValue({});
    const assignSpy = jest.spyOn(Assignment, 'updateMany').mockResolvedValue({});
    const quizSpy = jest.spyOn(Quiz, 'updateMany').mockResolvedValue({});
    jest.spyOn(AssignmentSubmission, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(VideoProgress, 'deleteMany').mockResolvedValue({});
    jest.spyOn(QuizAttempt, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Attendance, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Certificate, 'deleteMany').mockResolvedValue({});
    jest.spyOn(AssignmentSubmission, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Message, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Notification, 'deleteMany').mockResolvedValue({});

    const del = await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${STUDENT_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
    expect(teamSpy).toHaveBeenCalled();
    expect(assignSpy).toHaveBeenCalled();
    expect(quizSpy).toHaveBeenCalled();

    // 6. Deleted student disappears from /api/admin/users
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));
    const listRes = await dispatch(app, {
      method: 'GET',
      url: '/api/admin/users?role=student',
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(0);

    // 7. Deleted student cannot log in and old token is invalid
    const deadLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'student1@learnhub.test', password: 'TestPass@123', portal: 'student' },
    });
    expect(deadLogin.status).toBe(401);
    const deadMe = await dispatch(app, {
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${sTok}` },
    });
    expect(deadMe.status).toBe(401);

    // Repeat delete returns 404 safely
    const delAgain = await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${STUDENT_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(delAgain.status).toBe(404);
  });

  test('trainer lifecycle: deactivate blocks login, reactivate restores login, delete removes account & preserves content', async () => {
    const tUser = usersDb.get(TRAINER_ID);
    const tTok = signAccess(tUser);

    // 1. Deactivate trainer
    const deact = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${TRAINER_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'inactive' },
    });
    expect(deact.status).toBe(200);
    expect(deact.body.user.status).toBe('inactive');

    // 2. Deactivated trainer cannot log in
    const blockedLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'trainer1@learnhub.test', password: 'TestPass@123', portal: 'trainer' },
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('ACCOUNT_INACTIVE');

    // 3. Reactivate trainer
    const react = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${TRAINER_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'active' },
    });
    expect(react.status).toBe(200);
    expect(react.body.user.status).toBe('active');

    // 4. Reactivated trainer can log in
    const okLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'trainer1@learnhub.test', password: 'TestPass@123', portal: 'trainer' },
    });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.token).toBeTruthy();

    // 5. Permanently delete trainer
    jest.spyOn(Video, 'updateMany').mockResolvedValue({});
    jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({});
    jest.spyOn(Quiz, 'updateMany').mockResolvedValue({});
    jest.spyOn(Assignment, 'updateMany').mockResolvedValue({});
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Team, 'updateMany').mockResolvedValue({});
    jest.spyOn(Notification, 'deleteMany').mockResolvedValue({});

    const del = await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${TRAINER_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
    expect(del.body.preservedContent).toBe(true);

    // 6. Deleted trainer disappears from /api/admin/users and /api/admin/trainers
    const listRes = await dispatch(app, {
      method: 'GET',
      url: '/api/admin/users?role=trainer',
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(0);

    jest.spyOn(Video, 'aggregate').mockResolvedValue([]);
    const trainersRes = await dispatch(app, {
      method: 'GET',
      url: '/api/admin/trainers',
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(trainersRes.status).toBe(200);
    expect(trainersRes.body.items).toHaveLength(0);

    // 7. Deleted trainer cannot log in and old token is invalid
    const deadLogin = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'trainer1@learnhub.test', password: 'TestPass@123', portal: 'trainer' },
    });
    expect(deadLogin.status).toBe(401);
    const deadMe = await dispatch(app, {
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${tTok}` },
    });
    expect(deadMe.status).toBe(401);
  });

  test('security: blocks non-admins, protects admin accounts, and blocks duplicate concurrent deletion', async () => {
    const sTok = signAccess(usersDb.get(STUDENT_ID));
    const tTok = signAccess(usersDb.get(TRAINER_ID));

    // Non-admins blocked
    expect((await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${TRAINER_ID}/status`,
      headers: { authorization: `Bearer ${sTok}` },
      body: { status: 'inactive' },
    })).status).toBe(403);

    expect((await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${STUDENT_ID}`,
      headers: { authorization: `Bearer ${tTok}` },
    })).status).toBe(403);

    // Protected admin account cannot be deactivated or deleted
    const adminDeact = await dispatch(app, {
      method: 'PATCH',
      url: `/api/admin/users/${ADMIN_ID}/status`,
      headers: { authorization: `Bearer ${adminTok}` },
      body: { status: 'inactive' },
    });
    expect(adminDeact.status).toBe(403);
    expect(adminDeact.body.code).toBe('PROTECTED_ACCOUNT');

    const adminDel = await dispatch(app, {
      method: 'DELETE',
      url: `/api/admin/users/${ADMIN_ID}`,
      headers: { authorization: `Bearer ${adminTok}` },
    });
    expect(adminDel.status).toBe(403);
    expect(adminDel.body.code).toBe('PROTECTED_ACCOUNT');

    // Concurrent duplicate deletion blocked with 409
    jest.spyOn(Team, 'updateMany').mockImplementation(() => new Promise((r) => setTimeout(() => r({}), 60)));
    jest.spyOn(Assignment, 'updateMany').mockResolvedValue({});
    jest.spyOn(Quiz, 'updateMany').mockResolvedValue({});
    jest.spyOn(AssignmentSubmission, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(VideoProgress, 'deleteMany').mockResolvedValue({});
    jest.spyOn(QuizAttempt, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Attendance, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Certificate, 'deleteMany').mockResolvedValue({});
    jest.spyOn(AssignmentSubmission, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Message, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Conversation, 'deleteMany').mockResolvedValue({});
    jest.spyOn(Notification, 'deleteMany').mockResolvedValue({});

    const [first, second] = await Promise.all([
      dispatch(app, { method: 'DELETE', url: `/api/admin/users/${STUDENT_ID}`, headers: { authorization: `Bearer ${adminTok}` } }),
      dispatch(app, { method: 'DELETE', url: `/api/admin/users/${STUDENT_ID}`, headers: { authorization: `Bearer ${adminTok}` } }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
  });
});
