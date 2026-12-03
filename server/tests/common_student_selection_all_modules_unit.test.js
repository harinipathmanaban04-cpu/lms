import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress, StudyMaterial, Assignment } from '../models/Learning.js';
import { LiveClass, Notification } from '../models/Comms.js';
import {
  isStudentAssignedToVideo,
  isStudentAssignedToQuiz,
  isStudentAssignedToMaterial,
  isStudentSelectedForClass,
  validateTrainerCourseStudents,
} from '../services/access.js';
import { startAttempt } from '../services/learning.js';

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

describe('Common Student Selection & Targeted Publishing Across All 6 Modules (Unit)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const trainerId = oid();
  const s1Id = oid();
  const s2Id = oid();
  const s3Id = oid();
  const s4Id = oid();
  const otherStudentId = oid();
  const courseId = oid();

  const trainer = { _id: trainerId, name: 'Trainer A', email: 'ta@test.io', role: 'trainer', status: 'active' };
  const s1 = { _id: s1Id, name: 'Student 1', email: 's1@test.io', role: 'student', status: 'active' };
  const s2 = { _id: s2Id, name: 'Student 2', email: 's2@test.io', role: 'student', status: 'active' };
  const s3 = { _id: s3Id, name: 'Student 3', email: 's3@test.io', role: 'student', status: 'active' };
  const s4 = { _id: s4Id, name: 'Student 4', email: 's4@test.io', role: 'student', status: 'active' };
  const course = { _id: courseId, title: 'Full Stack', trainer: trainerId, trainers: [trainerId], status: 'active' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('validateTrainerCourseStudents rejects empty, invalid, and cross-trainer student IDs', async () => {
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(course));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Team 1', students: [s1, s2, s3, s4] }])
    );

    await expect(validateTrainerCourseStudents(trainerId, courseId, [])).rejects.toMatchObject({ status: 400 });
    await expect(validateTrainerCourseStudents(trainerId, courseId, [String(s1Id), String(otherStudentId)])).rejects.toMatchObject({ status: 403 });
    const ok = await validateTrainerCourseStudents(trainerId, courseId, [String(s1Id), String(s3Id), String(s1Id)]);
    expect(ok).toEqual([String(s1Id), String(s3Id)]);
  });

  test('All 6 modules enforce S1 & S3 allowed, S2 & S4 denied', () => {
    const selected = [s1Id, s3Id];
    const video = { assignedStudents: selected };
    const videoQuiz = { kind: 'video', targetType: 'students', assignedStudents: [s1Id] }; // independent subset
    const weeklyQuiz = { kind: 'weekly', targetType: 'students', assignedStudents: selected };
    const material = { assignedStudents: selected };
    const liveClass = { selectedStudents: selected };

    // Video
    expect(isStudentAssignedToVideo(video, s1Id)).toBe(true);
    expect(isStudentAssignedToVideo(video, s3Id)).toBe(true);
    expect(isStudentAssignedToVideo(video, s2Id)).toBe(false);
    expect(isStudentAssignedToVideo(video, s4Id)).toBe(false);

    // Video Quiz (independent of video: only S1)
    expect(isStudentAssignedToQuiz(videoQuiz, s1Id)).toBe(true);
    expect(isStudentAssignedToQuiz(videoQuiz, s3Id)).toBe(false);
    expect(isStudentAssignedToQuiz(videoQuiz, s2Id)).toBe(false);

    // Weekly Quiz
    expect(isStudentAssignedToQuiz(weeklyQuiz, s1Id)).toBe(true);
    expect(isStudentAssignedToQuiz(weeklyQuiz, s3Id)).toBe(true);
    expect(isStudentAssignedToQuiz(weeklyQuiz, s2Id)).toBe(false);
    expect(isStudentAssignedToQuiz(weeklyQuiz, s4Id)).toBe(false);

    // Study Material
    expect(isStudentAssignedToMaterial(material, s1Id)).toBe(true);
    expect(isStudentAssignedToMaterial(material, s3Id)).toBe(true);
    expect(isStudentAssignedToMaterial(material, s2Id)).toBe(false);
    expect(isStudentAssignedToMaterial(material, s4Id)).toBe(false);

    // Live Class
    expect(isStudentSelectedForClass(liveClass, s1Id)).toBe(true);
    expect(isStudentSelectedForClass(liveClass, s3Id)).toBe(true);
    expect(isStudentSelectedForClass(liveClass, s2Id)).toBe(false);
    expect(isStudentSelectedForClass(liveClass, s4Id)).toBe(false);
  });

  test('Study Materials: GET /api/materials/:id/file blocks S2 & S4 with 403, PATCH notifies only newly added S2', async () => {
    const matId = oid();
    const matDoc = {
      _id: matId,
      course: courseId,
      trainer: trainerId,
      title: 'Module 1 Slides',
      assignedStudents: [s1Id, s3Id],
      file: { provider: 'local', key: 'slides.pdf' },
      save: jest.fn().mockResolvedValue(true),
      populate: jest.fn().mockImplementation(async function () { return this; }),
      toObject: function () { return { ...this }; },
    };

    const userMap = new Map([
      [String(trainerId), trainer],
      [String(s1Id), s1],
      [String(s2Id), s2],
      [String(s3Id), s3],
      [String(s4Id), s4],
    ]);
    jest.spyOn(User, 'findById').mockImplementation((id) => mockQuery(userMap.get(String(id)) || null));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(course));
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([course]));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), name: 'Team 1', trainer: { _id: trainerId, role: 'trainer', status: 'active' }, students: [s1, s2, s3, s4] }])
    );
    jest.spyOn(StudyMaterial, 'findById').mockImplementation(() => mockQuery(matDoc));
    const notifySpy = jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);

    // S2 and S4 blocked from downloading material file
    for (const st of [s2, s4]) {
      const tok = signAccess(st);
      const res = await invokeApp(app, {
        method: 'GET',
        url: `/api/materials/${matId}/file`,
        headers: { authorization: `Bearer ${tok}` },
      });
      expect(res.status).toBe(403);
    }

    // Trainer edits material to remove S3 and add S2 (keeping S1)
    const trainerTok = signAccess(trainer);
    const patchRes = await invokeApp(app, {
      method: 'PATCH',
      url: `/api/materials/${matId}`,
      headers: { authorization: `Bearer ${trainerTok}` },
      body: { assignedStudents: [String(s1Id), String(s2Id)] },
    });
    expect(patchRes.status).toBe(200);
    expect(notifySpy).toHaveBeenCalledTimes(1);
    const notifiedIds = notifySpy.mock.calls[0][0].map((n) => String(n.recipient));
    expect(notifiedIds).toEqual([String(s2Id)]);
  });

  test('Video Quiz: independent targetType=students blocks unassigned student even if assigned to video', async () => {
    const videoId = oid();
    const quizId = oid();
    const videoDoc = { _id: videoId, course: courseId, status: 'published', sequence: 1, durationSec: 120, assignedStudents: [s1Id, s3Id] };
    const quizDoc = {
      _id: quizId,
      kind: 'video',
      course: courseId,
      video: videoId,
      title: 'Restricted Video Quiz',
      status: 'published',
      targetType: 'students',
      assignedStudents: [s1Id], // S3 is assigned to video, NOT to this quiz
      questions: [{ _id: oid(), type: 'single', text: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0 }],
    };

    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(quizDoc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), trainer: { _id: trainerId, role: 'trainer', status: 'active' } }])
    );
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([course]));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(VideoProgress, 'findOne').mockImplementation(() => mockQuery({ video: videoId, watchCompleted: true }));

    await expect(startAttempt(s3Id, quizId)).rejects.toMatchObject({ status: 403 });
  });

  test('Assignments: GET /api/assignments/:id/student-detail blocks non-assigned S2 with 403', async () => {
    const asgnId = oid();
    const asgnDoc = {
      _id: asgnId,
      course: courseId,
      trainer: trainerId,
      title: 'Targeted Assignment',
      status: 'published',
      targetType: 'students',
      assignedStudents: [s1Id, s3Id],
      referenceFiles: [],
    };
    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(s2));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), trainer: { _id: trainerId, role: 'trainer', status: 'active' } }])
    );
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([course]));
    jest.spyOn(Assignment, 'findById').mockImplementation(() => mockQuery(asgnDoc));

    const tok2 = signAccess(s2);
    const res = await invokeApp(app, {
      method: 'GET',
      url: `/api/student/assignments/${asgnId}`,
      headers: { authorization: `Bearer ${tok2}` },
    });
    expect(res.status).toBe(403);
  });
});
