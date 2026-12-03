import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress, StudyMaterial } from '../models/Learning.js';
import { Notification, ActivityLog } from '../models/Comms.js';
import {
  studentVideoFilter,
  isStudentAssignedToVideo,
  validateVideoAssignedStudents,
  effectiveVideoStudentIds,
} from '../services/access.js';
import { publishVideoOnly } from '../routes/videos.js';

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

describe('Trainer Video Upload - Student-Specific Video Assignment (Unit)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const trainerId = oid();
  const studentAId = oid();
  const studentBId = oid();
  const studentCId = oid();
  const studentDId = oid();
  const otherStudentId = oid();
  const courseId = oid();
  const videoId = oid();
  const quizId = oid();

  const trainerUser = { _id: trainerId, name: 'John Trainer', email: 'john@test.io', role: 'trainer', status: 'active' };
  const studentA = { _id: studentAId, name: 'Student A', email: 'a@test.io', role: 'student', status: 'active' };
  const studentB = { _id: studentBId, name: 'Student B', email: 'b@test.io', role: 'student', status: 'active' };
  const studentC = { _id: studentCId, name: 'Student C', email: 'c@test.io', role: 'student', status: 'active' };
  const studentD = { _id: studentDId, name: 'Student D', email: 'd@test.io', role: 'student', status: 'active' };

  const courseDoc = { _id: courseId, title: 'Solar Systems', trainer: trainerId, trainers: [trainerId], status: 'active' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('studentVideoFilter and isStudentAssignedToVideo enforce private visibility and legacy compatibility', () => {
    const f = studentVideoFilter(studentAId);
    expect(f).toEqual({ $or: [{ assignedStudents: studentAId }, { assignedStudents: { $exists: false } }] });

    const restrictedVideo = { assignedStudents: [studentAId, studentCId] };
    expect(isStudentAssignedToVideo(restrictedVideo, studentAId)).toBe(true);
    expect(isStudentAssignedToVideo(restrictedVideo, studentCId)).toBe(true);
    expect(isStudentAssignedToVideo(restrictedVideo, studentBId)).toBe(false);
    expect(isStudentAssignedToVideo(restrictedVideo, studentDId)).toBe(false);

    const legacyVideo = { title: 'Legacy Video' };
    expect(isStudentAssignedToVideo(legacyVideo, studentBId)).toBe(true);
  });

  test('GET /api/trainer/videos/trainer-students returns only active students assigned to trainer for course', async () => {
    const token = signAccess(trainerUser);
    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([
        {
          _id: oid(),
          name: 'Alpha Team',
          students: [
            studentA,
            studentB,
            studentC,
            studentD,
            { _id: oid(), name: 'Inactive', email: 'inact@test.io', role: 'student', status: 'inactive' },
          ],
        },
      ])
    );

    const res = await invokeApp(app, {
      method: 'GET',
      url: `/api/trainer/videos/trainer-students?courseId=${courseId}`,
      headers: { authorization: `Bearer ${token}` },
      query: { courseId: String(courseId) },
    });

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.items.map((s) => s.name)).toEqual(['Student A', 'Student B', 'Student C', 'Student D']);
  });

  test('validateVideoAssignedStudents rejects empty, invalid, and unauthorized students and deduplicates valid ones', async () => {
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Alpha Team', students: [studentA, studentB, studentC, studentD] }])
    );

    await expect(validateVideoAssignedStudents(trainerId, courseId, [])).rejects.toMatchObject({ status: 400 });
    await expect(validateVideoAssignedStudents(trainerId, courseId, ['not-an-id'])).rejects.toMatchObject({ status: 400 });
    await expect(validateVideoAssignedStudents(trainerId, courseId, [String(studentAId), String(otherStudentId)])).rejects.toMatchObject({ status: 403 });

    const valid = await validateVideoAssignedStudents(trainerId, courseId, [String(studentAId), String(studentCId), String(studentAId)]);
    expect(valid).toEqual([String(studentAId), String(studentCId)]);
  });

  test('publishVideoOnly notifies only assignedStudents when assignedStudents is set', async () => {
    const videoDoc = {
      _id: videoId,
      course: courseId,
      trainer: trainerId,
      title: 'Private Lesson 1',
      status: 'draft',
      file: { provider: 'local', key: 'lesson.mp4' },
      assignedStudents: [studentAId, studentCId],
      save: jest.fn().mockResolvedValue(true),
    };
    const notifySpy = jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    await publishVideoOnly(trainerUser, videoDoc);

    expect(videoDoc.status).toBe('published');
    expect(notifySpy).toHaveBeenCalledTimes(1);
    const recipients = notifySpy.mock.calls[0][0].map((n) => String(n.recipient)).sort();
    expect(recipients).toEqual([String(studentAId), String(studentCId)].sort());
    expect(await effectiveVideoStudentIds(videoDoc)).toEqual([String(studentAId), String(studentCId)]);
  });

  test('Student A & C can access course video & quiz; Student B & D are blocked with 403 and hidden from course/quiz lists', async () => {
    const tokenA = signAccess(studentA);
    const tokenB = signAccess(studentB);
    const tokenC = signAccess(studentC);
    const tokenD = signAccess(studentD);

    const videoDoc = {
      _id: videoId,
      course: courseId,
      trainer: trainerId,
      chapterTitle: 'Chapter 1',
      title: 'Assigned Lesson',
      description: 'Private video',
      sequence: 1,
      durationSec: 120,
      status: 'published',
      file: { provider: 'local', key: 'lesson.mp4', originalName: 'lesson.mp4', mime: 'video/mp4', size: 1024 },
      assignedStudents: [studentAId, studentCId],
    };

    const quizDoc = {
      _id: quizId,
      kind: 'video',
      course: courseId,
      trainer: trainerId,
      video: videoDoc,
      title: 'Assigned Lesson Quiz',
      status: 'published',
      questions: [
        { _id: oid(), type: 'single', text: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
        { _id: oid(), type: 'single', text: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
        { _id: oid(), type: 'single', text: 'Q3?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
        { _id: oid(), type: 'single', text: 'Q4?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
        { _id: oid(), type: 'single', text: 'Q5?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 },
      ],
    };

    const userMap = new Map([
      [String(studentAId), studentA],
      [String(studentBId), studentB],
      [String(studentCId), studentC],
      [String(studentDId), studentD],
    ]);

    jest.spyOn(User, 'findById').mockImplementation((id) => mockQuery(userMap.get(String(id)) || null));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Alpha Team', trainer: { _id: trainerId, name: 'John', role: 'trainer', status: 'active' } }])
    );
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([courseDoc]));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Video, 'find').mockImplementation((filter) => {
      const orClause = filter?.$or;
      if (Array.isArray(orClause)) {
        const sid = orClause[0]?.assignedStudents;
        if (String(sid) === String(studentAId) || String(sid) === String(studentCId)) {
          return mockQuery([videoDoc]);
        }
        return mockQuery([]);
      }
      return mockQuery([videoDoc]);
    });
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([quizDoc]));
    jest.spyOn(Quiz, 'findOne').mockImplementation(() => mockQuery(quizDoc));
    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(quizDoc));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(StudyMaterial, 'find').mockImplementation(() => mockQuery([]));

    // Student A & C see the video in course state and can fetch video details
    for (const tok of [tokenA, tokenC]) {
      const crsRes = await invokeApp(app, { method: 'GET', url: `/api/student/courses/${courseId}`, headers: { authorization: `Bearer ${tok}` } });
      expect(crsRes.status).toBe(200);
      expect(crsRes.body.videos).toHaveLength(1);

      const vidRes = await invokeApp(app, { method: 'GET', url: `/api/student/videos/${videoId}`, headers: { authorization: `Bearer ${tok}` } });
      expect(vidRes.status).toBe(200);
      expect(vidRes.body.video.title).toBe('Assigned Lesson');

      const qRes = await invokeApp(app, { method: 'GET', url: '/api/student/quizzes', headers: { authorization: `Bearer ${tok}` } });
      expect(qRes.status).toBe(200);
      expect(qRes.body.items).toHaveLength(1);
    }

    // Student B & D do NOT see the video or quiz, and direct API/heartbeat/quiz access is rejected with 403
    for (const tok of [tokenB, tokenD]) {
      const crsRes = await invokeApp(app, { method: 'GET', url: `/api/student/courses/${courseId}`, headers: { authorization: `Bearer ${tok}` } });
      expect(crsRes.status).toBe(200);
      expect(crsRes.body.videos).toHaveLength(0);

      const qRes = await invokeApp(app, { method: 'GET', url: '/api/student/quizzes', headers: { authorization: `Bearer ${tok}` } });
      expect(qRes.status).toBe(200);
      expect(qRes.body.items).toHaveLength(0);

      const vidRes = await invokeApp(app, { method: 'GET', url: `/api/student/videos/${videoId}`, headers: { authorization: `Bearer ${tok}` } });
      expect(vidRes.status).toBe(403);

      const hbRes = await invokeApp(app, {
        method: 'POST',
        url: `/api/student/videos/${videoId}/heartbeat`,
        headers: { authorization: `Bearer ${tok}` },
        body: { position: 10, playing: true },
      });
      expect(hbRes.status).toBe(403);

      const streamRes = await invokeApp(app, { method: 'GET', url: `/api/videos/${videoId}/stream`, headers: { authorization: `Bearer ${tok}` } });
      expect(streamRes.status).toBe(403);

      const startQuizRes = await invokeApp(app, { method: 'POST', url: `/api/student/quizzes/${quizId}/start`, headers: { authorization: `Bearer ${tok}` } });
      expect(startQuizRes.status).toBe(403);
    }
  });

  test('PATCH /api/trainer/videos/:id updates assignedStudents and notifies only newly added students', async () => {
    const token = signAccess(trainerUser);
    const videoDoc = {
      _id: videoId,
      course: courseId,
      trainer: trainerId,
      title: 'Assigned Lesson',
      chapterTitle: 'Chapter 1',
      durationSec: 120,
      status: 'published',
      file: { provider: 'local', key: 'lesson.mp4' },
      assignedStudents: [studentAId, studentCId],
      save: jest.fn().mockResolvedValue(true),
      populate: jest.fn().mockImplementation(async function () { return this; }),
      toObject: function () { return { ...this }; },
    };

    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Alpha Team', students: [studentA, studentB, studentC, studentD] }])
    );
    jest.spyOn(Quiz, 'findOne').mockImplementation(() => mockQuery(null));
    const notifySpy = jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    // Remove Student C, keep Student A, add Student B
    const res = await invokeApp(app, {
      method: 'PATCH',
      url: `/api/trainer/videos/${videoId}`,
      headers: { authorization: `Bearer ${token}` },
      body: { assignedStudents: [String(studentAId), String(studentBId)] },
    });

    expect(res.status).toBe(200);
    expect(videoDoc.assignedStudents.map(String)).toEqual([String(studentAId), String(studentBId)]);
    // Only newly added Student B should receive a notification (not Student A again)
    expect(notifySpy).toHaveBeenCalledTimes(1);
    const recipients = notifySpy.mock.calls[0][0].map((n) => String(n.recipient));
    expect(recipients).toEqual([String(studentBId)]);
  });
});
