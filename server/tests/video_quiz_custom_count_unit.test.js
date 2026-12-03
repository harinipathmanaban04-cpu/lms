import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { signAccess } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress } from '../models/Learning.js';
import { ActivityLog } from '../models/Comms.js';
import { videoQuizPassMarks, startAttempt } from '../services/learning.js';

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

const makeQuestions = (count) =>
  Array.from({ length: count }, (_, i) => ({
    _id: new mongoose.Types.ObjectId(),
    type: 'single',
    text: `Question number ${i + 1} text?`,
    options: [`Opt A${i}`, `Opt B${i}`, `Opt C${i}`, `Opt D${i}`],
    correctIndex: 0,
    explanation: '',
  }));

describe('Video Quiz Custom Question Count (Unit)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();
  const trainerId = oid();
  const studentId = oid();
  const courseId = oid();
  const videoId = oid();
  const quizId = oid();

  const trainerUser = { _id: trainerId, name: 'John Trainer', email: 'john@test.io', role: 'trainer', status: 'active' };
  const courseDoc = { _id: courseId, title: 'Data Analytics', trainer: trainerId, trainers: [trainerId], status: 'active' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('videoQuizPassMarks computes 80% rounded up for 5, 10, 12, 20, 30 questions', () => {
    expect(videoQuizPassMarks({ questions: makeQuestions(5) })).toBe(4);
    expect(videoQuizPassMarks({ questions: makeQuestions(10) })).toBe(8);
    expect(videoQuizPassMarks({ questions: makeQuestions(12) })).toBe(10);
    expect(videoQuizPassMarks({ questions: makeQuestions(20) })).toBe(16);
    expect(videoQuizPassMarks({ questions: makeQuestions(30) })).toBe(24);
  });

  test.each([5, 10, 12, 20, 30])('POST /api/trainer/quizzes/video/:videoId saves %i questions with dynamic passMarks', async (count) => {
    const token = signAccess(trainerUser);
    const videoDoc = {
      _id: videoId,
      course: courseId,
      trainer: trainerId,
      title: 'Intro Video',
      chapterTitle: 'Chapter 1',
      status: 'draft',
      save: jest.fn().mockResolvedValue(true),
    };

    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(Quiz, 'findOne').mockImplementation(() => mockQuery(null));
    const upsertSpy = jest.spyOn(Quiz, 'findOneAndUpdate').mockImplementation((_f, upd) =>
      Promise.resolve({ _id: quizId, ...upd.$set })
    );

    const res = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/quizzes/video/${videoId}`,
      headers: { authorization: `Bearer ${token}` },
      body: {
        title: `Custom ${count} Quiz`,
        totalQuestions: count,
        questions: makeQuestions(count),
      },
    });

    expect(res.status).toBe(201);
    expect(res.body.quiz.questions).toHaveLength(count);
    expect(res.body.quiz.maxMarks).toBe(count);
    expect(res.body.quiz.passMarks).toBe(Math.ceil(count * 0.8));
    expect(upsertSpy).toHaveBeenCalledTimes(1);
  });

  test('POST /api/trainer/quizzes/video/:videoId rejects mismatched totalQuestions vs questions.length', async () => {
    const token = signAccess(trainerUser);
    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));

    const res = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/quizzes/video/${videoId}`,
      headers: { authorization: `Bearer ${token}` },
      body: {
        title: 'Mismatch Quiz',
        totalQuestions: 10,
        questions: makeQuestions(8),
      },
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/must match Total Questions/i);
  });

  test('POST /api/trainer/quizzes/:id/publish publishes a 12-question video quiz', async () => {
    const token = signAccess(trainerUser);
    const quizDoc = {
      _id: quizId,
      kind: 'video',
      course: courseId,
      trainer: trainerId,
      video: videoId,
      title: '12 Question Quiz',
      status: 'draft',
      questions: makeQuestions(12),
      save: jest.fn().mockResolvedValue(true),
    };
    const videoDoc = { _id: videoId, course: courseId, trainer: trainerId, status: 'published' };

    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(trainerUser));
    jest.spyOn(Course, 'findById').mockImplementation(() => mockQuery(courseDoc));
    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(quizDoc));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    const res = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/quizzes/${quizId}/publish`,
      headers: { authorization: `Bearer ${token}` },
      body: { independent: true },
    });

    expect(res.status).toBe(200);
    expect(quizDoc.status).toBe('published');
  });

  test('startAttempt returns all 10 questions and dynamic passRule 8/10 for student', async () => {
    const qs10 = makeQuestions(10);
    const quizDoc = {
      _id: quizId,
      kind: 'video',
      course: courseId,
      video: videoId,
      title: '10 Question Quiz',
      status: 'published',
      version: 1,
      durationMin: 0,
      questions: qs10,
      passMarks: 8,
    };
    quizDoc.questions.id = (id) => qs10.find((q) => String(q._id) === String(id));
    const videoDoc = { _id: videoId, course: courseId, status: 'published', sequence: 1, durationSec: 120 };

    jest.spyOn(Quiz, 'findById').mockImplementation(() => mockQuery(quizDoc));
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([{ _id: oid(), trainer: { _id: trainerId, role: 'trainer', status: 'active' } }])
    );
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([courseDoc]));
    jest.spyOn(Video, 'findById').mockImplementation(() => mockQuery(videoDoc));
    jest.spyOn(Video, 'find').mockImplementation(() => mockQuery([videoDoc]));
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([{ video: videoId, watchCompleted: true }]));
    jest.spyOn(VideoProgress, 'findOne').mockImplementation(() => mockQuery({ video: videoId, watchCompleted: true }));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([quizDoc]));
    jest.spyOn(QuizAttempt, 'findOne').mockImplementation(() => mockQuery(null));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(QuizAttempt, 'create').mockImplementation((doc) => Promise.resolve({ _id: oid(), ...doc, startedAt: new Date() }));

    const attempt = await startAttempt(studentId, quizId);
    expect(attempt.questions).toHaveLength(10);
    expect(attempt.passRule).toBe('8/10');
  });
});
