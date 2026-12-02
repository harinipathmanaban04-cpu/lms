import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { LiveClass, Attendance, Notification, ActivityLog } from '../models/Comms.js';
import { studentLiveClassFilter, isStudentSelectedForClass } from '../services/access.js';

function invokeApp(app, { method = 'GET', url, headers = {}, body = {}, query = {} }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    req.body = body;
    req.query = query;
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

describe('Live Class Student Selection & Private Class Authorization (Unit)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const trainerId = oid();
  const studentAId = oid();
  const studentBId = oid();
  const studentCId = oid();
  const studentDId = oid();
  const otherStudentId = oid();
  const courseId = oid();
  const classId = oid();

  const trainerUser = { _id: trainerId, name: 'John Trainer', email: 'john@test.io', role: 'trainer', status: 'active' };
  const studentA = { _id: studentAId, name: 'Student A', email: 'a@test.io', role: 'student', status: 'active' };
  const studentB = { _id: studentBId, name: 'Student B', email: 'b@test.io', role: 'student', status: 'active' };
  const studentC = { _id: studentCId, name: 'Student C', email: 'c@test.io', role: 'student', status: 'active' };
  const studentD = { _id: studentDId, name: 'Student D', email: 'd@test.io', role: 'student', status: 'active' };

  const courseDoc = { _id: courseId, title: 'Solar Systems', trainer: trainerId, trainers: [trainerId] };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockStudentCourseEnrollment(stu) {
    jest.spyOn(User, 'findById').mockResolvedValueOnce(stu);
    jest.spyOn(Team, 'find').mockReturnValue({
      populate: () => ({
        select: () => Promise.resolve([{ trainer: { _id: trainerId, role: 'trainer', status: 'active' } }]),
      }),
    });
    jest.spyOn(Course, 'find').mockReturnValue({
      select: () => Promise.resolve([{ _id: courseId }]),
    });
  }

  test('studentLiveClassFilter and isStudentSelectedForClass enforce private visibility and legacy compatibility', () => {
    const privateClass = { _id: classId, selectedStudents: [studentAId, studentCId] };
    const emptyPrivate = { _id: oid(), selectedStudents: [] };
    const legacyClass = { _id: oid() }; // selectedStudents undefined

    expect(isStudentSelectedForClass(privateClass, studentAId)).toBe(true);
    expect(isStudentSelectedForClass(privateClass, studentCId)).toBe(true);
    expect(isStudentSelectedForClass(privateClass, studentBId)).toBe(false);
    expect(isStudentSelectedForClass(privateClass, studentDId)).toBe(false);
    expect(isStudentSelectedForClass(emptyPrivate, studentAId)).toBe(false);
    expect(isStudentSelectedForClass(legacyClass, studentBId)).toBe(true);

    const filter = studentLiveClassFilter(studentAId);
    expect(filter).toEqual({ $or: [{ selectedStudents: studentAId }, { selectedStudents: { $exists: false } }] });
  });

  test('GET /api/live/trainer-students returns only active students assigned to trainer for course', async () => {
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    jest.spyOn(Course, 'findById').mockResolvedValueOnce(courseDoc);
    jest.spyOn(Team, 'find').mockReturnValueOnce({
      populate: () => ({
        select: () => ({
          lean: () => Promise.resolve([
            { name: 'Team Alpha', students: [studentA, studentB, studentC, studentD] },
          ]),
        }),
      }),
    });

    const res = await invokeApp(app, {
      method: 'GET',
      url: `/api/live/trainer-students?courseId=${courseId}`,
      query: { courseId: String(courseId) },
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
    });
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.items.map((s) => s.name)).toEqual(['Student A', 'Student B', 'Student C', 'Student D']);
  });

  test('POST /api/live rejects unauthorized student IDs and empty selection, and notifies only selected students', async () => {
    const startsAt = new Date(Date.now() + 3600000).toISOString();

    // Empty selection -> 400
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    const emptyRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/live',
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
      body: { courseId: String(courseId), title: 'Private Class', startsAt, durationMin: 60, selectedStudents: [] },
    });
    expect(emptyRes.status).toBe(400);

    // Unauthorized student ID -> 403
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    jest.spyOn(Course, 'findById').mockResolvedValue(courseDoc);
    jest.spyOn(LiveClass, 'findOne').mockReturnValue({ populate: () => Promise.resolve(null) });
    jest.spyOn(Team, 'find').mockReturnValueOnce({
      populate: () => ({
        select: () => ({
          lean: () => Promise.resolve([{ name: 'Team Alpha', students: [studentA, studentB, studentC, studentD] }]),
        }),
      }),
    });
    const unauthRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/live',
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
      body: { courseId: String(courseId), title: 'Private Class', startsAt, durationMin: 60, selectedStudents: [String(studentAId), String(otherStudentId)] },
    });
    expect(unauthRes.status).toBe(403);

    // Valid selection [A, C] -> 201 and Notification.insertMany called ONLY with A & C
    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    jest.spyOn(Course, 'findById').mockResolvedValue(courseDoc);
    jest.spyOn(LiveClass, 'findOne').mockReturnValue({ populate: () => Promise.resolve(null) });
    jest.spyOn(Team, 'find').mockReturnValueOnce({
      populate: () => ({
        select: () => ({
          lean: () => Promise.resolve([{ name: 'Team Alpha', students: [studentA, studentB, studentC, studentD] }]),
        }),
      }),
    });
    const createdDoc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Private Class',
      startsAt: new Date(startsAt),
      endsAt: new Date(Date.now() + 7200000),
      roomName: 'lms-solar-abc12',
      meetingLink: 'https://8x8.vc/lms-solar-abc12',
      selectedStudents: [String(studentAId), String(studentCId)],
      status: 'scheduled',
    };
    jest.spyOn(LiveClass, 'create').mockResolvedValueOnce(createdDoc);
    jest.spyOn(LiveClass, 'findById').mockReturnValueOnce({
      populate: () => ({ populate: () => ({ populate: () => Promise.resolve(createdDoc) }) }),
    });
    const insertSpy = jest.spyOn(Notification, 'insertMany').mockResolvedValueOnce([]);
    jest.spyOn(ActivityLog, 'create').mockResolvedValueOnce({});

    const okRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/live',
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
      body: { courseId: String(courseId), title: 'Private Class', startsAt, durationMin: 60, selectedStudents: [String(studentAId), String(studentCId)] },
    });
    expect(okRes.status).toBe(201);
    expect(insertSpy).toHaveBeenCalledTimes(1);
    const notifiedRecipients = insertSpy.mock.calls[0][0].map((d) => String(d.recipient)).sort();
    expect(notifiedRecipients).toEqual([String(studentAId), String(studentCId)].sort());
  });

  test('POST /api/live/:id/token and GET /api/live/:id allow selected Student A & C and block non-selected B & D with 403', async () => {
    const now = Date.now();
    const lc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Private Class',
      roomName: 'lms-solar-abc12',
      startsAt: new Date(now - 5 * 60000),
      endsAt: new Date(now + 55 * 60000),
      selectedStudents: [studentAId, studentCId],
      status: 'live',
    };

    // Selected Student A gets JaaS token
    mockStudentCourseEnrollment(studentA);
    jest.spyOn(LiveClass, 'findById').mockResolvedValueOnce(lc);
    const tokA = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(studentA)}` },
    });
    expect(tokA.status).toBe(200);
    expect(tokA.body.jwt).toBeTruthy();
    expect(tokA.body.role).toBe('participant');

    // Non-selected Student B gets 403 on token
    mockStudentCourseEnrollment(studentB);
    jest.spyOn(LiveClass, 'findById').mockResolvedValueOnce(lc);
    const tokB = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/token`,
      headers: { Authorization: `Bearer ${signAccess(studentB)}` },
    });
    expect(tokB.status).toBe(403);

    // Non-selected Student D gets 403 on direct GET /api/live/:id
    mockStudentCourseEnrollment(studentD);
    jest.spyOn(LiveClass, 'findById').mockReturnValueOnce({
      populate: () => ({ populate: () => Promise.resolve({ ...lc, course: { _id: courseId, title: 'Solar' }, trainer: { _id: trainerId, name: 'John' } }) }),
    });
    const getD = await invokeApp(app, {
      method: 'GET',
      url: `/api/live/${classId}`,
      headers: { Authorization: `Bearer ${signAccess(studentD)}` },
    });
    expect(getD.status).toBe(403);

    // Non-selected Student B gets 403 on POST /api/live/:id/join
    mockStudentCourseEnrollment(studentB);
    jest.spyOn(LiveClass, 'findById').mockResolvedValueOnce(lc);
    const joinB = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/join`,
      headers: { Authorization: `Bearer ${signAccess(studentB)}` },
    });
    expect(joinB.status).toBe(403);
  });

  test('GET /api/live/:id/attendance returns only selectedStudents', async () => {
    const lc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Private Class',
      startsAt: new Date(Date.now() - 30 * 60000),
      endsAt: new Date(Date.now() + 30 * 60000),
      selectedStudents: [studentAId, studentCId],
      status: 'live',
      populate: () => Promise.resolve({
        _id: classId,
        course: { _id: courseId, title: 'Solar Systems' },
        trainer: trainerId,
        title: 'Private Class',
        startsAt: new Date(Date.now() - 30 * 60000),
        endsAt: new Date(Date.now() + 30 * 60000),
        status: 'live',
      }),
    };

    jest.spyOn(User, 'findById').mockResolvedValueOnce(trainerUser);
    jest.spyOn(LiveClass, 'findById').mockResolvedValue(lc);
    jest.spyOn(Course, 'findById').mockResolvedValueOnce(courseDoc);
    jest.spyOn(User, 'find').mockReturnValueOnce({
      select: () => Promise.resolve([studentA, studentC]),
    });
    jest.spyOn(Attendance, 'find').mockResolvedValueOnce([]);

    const res = await invokeApp(app, {
      method: 'GET',
      url: `/api/live/${classId}/attendance`,
      headers: { Authorization: `Bearer ${signAccess(trainerUser)}` },
    });
    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(2);
    expect(res.body.rows.map((r) => String(r.student._id)).sort()).toEqual([String(studentAId), String(studentCId)].sort());
  });
});
