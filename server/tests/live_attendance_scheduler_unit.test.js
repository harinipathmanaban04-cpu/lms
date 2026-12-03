import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { LiveClass, Attendance, Notification, ActivityLog } from '../models/Comms.js';
import {
  PRESENT_RATIO,
  classWindowOpen,
  calculateAttendedSeconds,
  recompute,
  finalizeClassAttendance,
  joinClass,
  heartbeatClass,
} from '../services/attendance.js';
import { processDueLiveClasses, endAndFinalizeClass } from '../services/liveScheduler.js';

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

function mockQuery(result) {
  const q = {
    select: jest.fn(() => q),
    populate: jest.fn(() => q),
    sort: jest.fn(() => q),
    limit: jest.fn(() => q),
    lean: jest.fn(() => Promise.resolve(result)),
    then: (res, rej) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('Live Class Scheduling, Automatic End Time, Attendance & Cancel/Delete (Unit)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const trainerId = oid();
  const studentAId = oid();
  const studentBId = oid();
  const studentCId = oid();
  const courseId = oid();
  const classId = oid();

  const trainerUser = { _id: trainerId, name: 'John Trainer', email: 'john@test.io', role: 'trainer', status: 'active' };
  const studentA = { _id: studentAId, name: 'Student A', email: 'a@test.io', role: 'student', status: 'active' };
  const courseDoc = { _id: courseId, title: 'Solar Systems', trainer: trainerId, trainers: [trainerId], status: 'active' };

  // 10:10 AM – 10:20 AM IST on 2026-12-03
  const startsAt = new Date('2026-12-03T10:10:00.000+05:30');
  const endsAt = new Date('2026-12-03T10:20:00.000+05:30');
  const baseLc = { _id: classId, course: courseId, trainer: trainerId, startsAt, endsAt, status: 'live', selectedStudents: [studentAId, studentBId, studentCId] };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('TEST 1: Full Attendance with early join (10:09 AM – 10:20 AM IST) => 100%, Present', () => {
    expect(PRESENT_RATIO).toBe(0.95);
    const att = {
      sessions: [
        {
          joinedAt: new Date('2026-12-03T10:09:00.000+05:30'),
          leftAt: new Date('2026-12-03T10:20:00.000+05:30'),
        },
      ],
    };
    recompute(att, baseLc, endsAt, true);
    expect(att.totalSeconds).toBe(600);
    expect(att.attendancePercentage).toBe(100);
    expect(att.status).toBe('present');
    expect(att.firstJoinedAt.toISOString()).toBe(new Date('2026-12-03T10:09:00.000+05:30').toISOString());
    expect(att.lastLeftAt.toISOString()).toBe(endsAt.toISOString());
  });

  test('TEST 2: Partial Attendance (10:10 AM – 10:16 AM IST) => 60%, Partial', () => {
    const att = {
      sessions: [
        {
          joinedAt: new Date('2026-12-03T10:10:00.000+05:30'),
          leftAt: new Date('2026-12-03T10:16:00.000+05:30'),
        },
      ],
    };
    recompute(att, baseLc, endsAt, true);
    expect(att.totalSeconds).toBe(360);
    expect(att.attendancePercentage).toBe(60);
    expect(att.status).toBe('partial');
  });

  test('TEST 3 & 4: Rejoining (10:10–10:13 + 10:15–10:20) => 80%, Partial, overlapping merged, Absent for 0s', () => {
    const att = {
      sessions: [
        {
          joinedAt: new Date('2026-12-03T10:10:00.000+05:30'),
          leftAt: new Date('2026-12-03T10:13:00.000+05:30'),
        },
        {
          // Overlapping duplicate session that should not double count
          joinedAt: new Date('2026-12-03T10:11:00.000+05:30'),
          leftAt: new Date('2026-12-03T10:13:00.000+05:30'),
        },
        {
          joinedAt: new Date('2026-12-03T10:15:00.000+05:30'),
          leftAt: new Date('2026-12-03T10:20:00.000+05:30'),
        },
      ],
    };
    recompute(att, baseLc, endsAt, true);
    expect(att.totalSeconds).toBe(480);
    expect(att.attendancePercentage).toBe(80);
    expect(att.status).toBe('partial');
    expect(att.joinAttempts).toBe(3);

    // Absent case
    expect(calculateAttendedSeconds([], baseLc, endsAt)).toBe(0);
    const absentAtt = { sessions: [] };
    recompute(absentAtt, baseLc, endsAt, true);
    expect(absentAtt.status).toBe('absent');
    expect(absentAtt.attendancePercentage).toBe(0);
  });

  test('TEST 5, 6 & 7: Automatic ending, idempotent finalization, and post-end immutability', async () => {
    const afterEnd = new Date('2026-12-03T10:21:00.000+05:30');
    expect(classWindowOpen(baseLc, afterEnd)).toBe(false);

    // Finalized attendance must never change on recompute
    const finalizedAtt = {
      finalizedAt: endsAt,
      totalSeconds: 360,
      attendancePercentage: 60,
      status: 'partial',
      sessions: [{ joinedAt: startsAt, leftAt: new Date('2026-12-03T10:16:00.000+05:30') }],
    };
    recompute(finalizedAtt, baseLc, afterEnd, true);
    expect(finalizedAtt.totalSeconds).toBe(360);
    expect(finalizedAtt.status).toBe('partial');

    // processDueLiveClasses starts due classes and ends expired classes
    const dueStartDoc = { _id: oid(), course: courseId, trainer: trainerId, status: 'live', selectedStudents: [studentAId] };
    const dueEndDoc = { _id: classId, course: courseId, trainer: trainerId, startsAt, endsAt, status: 'completed', finalizedAt: afterEnd, selectedStudents: [studentAId] };

    jest.spyOn(LiveClass, 'find').mockImplementation((q) => {
      if (q.status === 'scheduled') return mockQuery([{ _id: dueStartDoc._id }]);
      if (q.finalizedAt === null && q.endsAt) return mockQuery([{ _id: classId }]);
      return mockQuery([]);
    });
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => mockQuery({ _id: classId, endsAt }));
    jest.spyOn(LiveClass, 'findOneAndUpdate').mockImplementation((q) => {
      if (q._id === dueStartDoc._id) return Promise.resolve(dueStartDoc);
      return Promise.resolve(dueEndDoc);
    });
    jest.spyOn(Attendance, 'find').mockImplementation(() => Promise.resolve([]));
    jest.spyOn(Attendance, 'findOneAndUpdate').mockImplementation((_f, update) =>
      Promise.resolve({ ...update.$setOnInsert })
    );

    const sweepRes = await processDueLiveClasses(afterEnd);
    expect(sweepRes.started).toBe(1);
    expect(sweepRes.ended).toBe(1);

    // Calling endAndFinalizeClass when already finalized returns null (idempotent)
    jest.spyOn(LiveClass, 'findOneAndUpdate').mockResolvedValue(null);
    const secondEnd = await endAndFinalizeClass(classId, afterEnd);
    expect(secondEnd).toBeNull();
  });

  test('TEST 7b: joinClass and heartbeatClass reject requests after endsAt or completion', async () => {
    const completedLc = { ...baseLc, status: 'completed', finalizedAt: endsAt };
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => mockQuery(completedLc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Alpha', trainer: { _id: trainerId, role: 'trainer', status: 'active' } }])
    );
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([courseDoc]));

    await expect(joinClass(studentA, classId, new Date('2026-12-03T10:21:00.000+05:30'))).rejects.toMatchObject({ status: 403 });
    const hb = await heartbeatClass(studentA, classId, new Date('2026-12-03T10:21:00.000+05:30'));
    expect(hb.ok).toBe(false);
  });

  test('TEST 8 & 9: Cancel with reason and Soft Delete remove class from active portals & block access', async () => {
    const token = signAccess(trainerUser);
    const scheduledLc = {
      _id: classId,
      course: courseId,
      trainer: trainerId,
      title: 'Morning Lab',
      startsAt: new Date(Date.now() + 3600000),
      endsAt: new Date(Date.now() + 7200000),
      roomName: 'lms-solar-123',
      meetingLink: 'https://8x8.vc/lms-solar-123',
      selectedStudents: [studentAId],
      status: 'scheduled',
      isDeleted: false,
      save: jest.fn().mockResolvedValue(true),
      toObject: function () { return { ...this }; },
    };

    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(LiveClass, 'findById').mockImplementation(() => mockQuery(scheduledLc));
    jest.spyOn(Attendance, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    // Cancel with reason
    const cancelRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/cancel`,
      headers: { authorization: `Bearer ${token}` },
      body: { reason: 'Trainer unavailable' },
    });
    expect(cancelRes.status).toBe(200);
    expect(scheduledLc.status).toBe('cancelled');
    expect(scheduledLc.cancelledReason).toBe('Trainer unavailable');

    // Cannot start a cancelled class
    const startRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/live/${classId}/start`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(startRes.status).toBe(409);

    // Soft delete
    const delRes = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/live/${classId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(delRes.status).toBe(200);
    expect(scheduledLc.isDeleted).toBe(true);

    // Subsequent GET returns 404
    const getRes = await invokeApp(app, {
      method: 'GET',
      url: `/api/live/${classId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(getRes.status).toBe(404);
  });

  test('TEST 10: IST timezone date boundary (11:55 PM – 12:05 AM IST) computes exact duration', () => {
    const lateStart = new Date('2026-12-03T23:55:00.000+05:30');
    const lateEnd = new Date('2026-12-04T00:05:00.000+05:30');
    const lateLc = { ...baseLc, startsAt: lateStart, endsAt: lateEnd };
    const att = {
      sessions: [{ joinedAt: lateStart, leftAt: lateEnd }],
    };
    recompute(att, lateLc, lateEnd, true);
    expect(att.totalSeconds).toBe(600);
    expect(att.attendancePercentage).toBe(100);
    expect(att.status).toBe('present');
  });
});
