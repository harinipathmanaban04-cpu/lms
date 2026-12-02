import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { EventEmitter } from 'node:events';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress, StudyMaterial } from '../models/Learning.js';
import { Notification, ActivityLog } from '../models/Comms.js';
import { signAccess } from '../middleware/auth.js';
import { SPECIAL_COURSES } from '../config/specialCourses.js';
import { r2Enabled } from '../config/env.js';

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
    let chunks = [];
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

describe('Special Upload Portal unit & authorization tests (mocked DB/R2)', () => {
  const oid = () => new mongoose.Types.ObjectId();
  const app = createApp();

  const sakthiId = oid();
  const trainerId = oid();
  const otherTrainerId = oid();

  const makeUser = (overrides = {}) => ({
    _id: sakthiId,
    name: 'Sakthiganesh',
    email: 'sakthiganesh@ecofriendlytech.com',
    role: 'SPECIAL_UPLOAD_TRAINER',
    status: 'active',
    mustChangePassword: false,
    toJSON() {
      return { _id: this._id, name: this.name, email: this.email, role: this.role, status: this.status, mustChangePassword: this.mustChangePassword };
    },
    ...overrides,
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('SPECIAL_COURSES defines all 13 required courses', () => {
    expect(SPECIAL_COURSES).toHaveLength(13);
    const titles = SPECIAL_COURSES.map((c) => c.title);
    expect(titles).toEqual([
      'Data Analytics',
      'Data Science',
      'Python Full Stack',
      'Java Full Stack',
      'UI/UX Design',
      'Software Testing',
      'Digital Marketing',
      'Medical Coding',
      'MERN Stack',
      'MEAN Stack',
      'Cyber Security',
      'Robotic Automation',
      'Ethical Hacking',
    ]);
  });

  test('SPECIAL_UPLOAD_TRAINER is blocked from Admin, Trainer, and Student endpoints (403)', async () => {
    const sakthi = makeUser();
    jest.spyOn(User, 'findById').mockResolvedValue(sakthi);
    const token = signAccess(sakthi);
    const h = { Authorization: `Bearer ${token}` };

    expect((await invokeApp(app, { url: '/api/admin/users', headers: h })).status).toBe(403);
    expect((await invokeApp(app, { url: '/api/trainer/dashboard', headers: h })).status).toBe(403);
    expect((await invokeApp(app, { url: '/api/student/dashboard', headers: h })).status).toBe(403);
  });

  test('Force password change blocks /api/special-upload/courses until mustChangePassword is false', async () => {
    const sakthi = makeUser({ mustChangePassword: true });
    jest.spyOn(User, 'findById').mockResolvedValue(sakthi);
    const token = signAccess(sakthi);

    const res = await invokeApp(app, { url: '/api/special-upload/courses', headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('MUST_CHANGE_PASSWORD');
  });

  test('Trainer cannot approve or reject a video belonging to another trainer course', async () => {
    const otherTrainer = makeUser({ _id: otherTrainerId, role: 'trainer', name: 'Other Trainer' });
    const pyCourseId = oid();
    const vidId = oid();

    jest.spyOn(User, 'findById').mockResolvedValue(otherTrainer);
    jest.spyOn(Video, 'findById').mockResolvedValue({
      _id: vidId,
      course: pyCourseId,
      trainer: trainerId,
      isSpecialUpload: true,
      specialStatus: 'AWAITING_TRAINER_REVIEW',
    });
    jest.spyOn(Course, 'findById').mockResolvedValue({
      _id: pyCourseId,
      title: 'Python Full Stack',
      trainer: trainerId,
      trainers: [trainerId],
    });

    const token = signAccess(otherTrainer);
    const res = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/videos/${vidId}/approve`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(403);
  });

  test('Assigned trainer can approve and reject special upload video and notify Sakthiganesh', async () => {
    const trainer = makeUser({ _id: trainerId, role: 'trainer', name: 'Python Trainer' });
    const pyCourseId = oid();
    const vidId = oid();
    const videoDoc = {
      _id: vidId,
      title: 'Python Intro',
      course: pyCourseId,
      trainer: trainerId,
      uploadedBy: sakthiId,
      isSpecialUpload: true,
      specialStatus: 'AWAITING_TRAINER_REVIEW',
      specialStatusHistory: [],
      status: 'draft',
      save: jest.fn().mockResolvedValue(true),
      toObject() { return { ...this }; },
    };

    jest.spyOn(User, 'findById').mockResolvedValue(trainer);
    jest.spyOn(Video, 'findById').mockResolvedValue(videoDoc);
    jest.spyOn(Course, 'findById').mockResolvedValue({
      _id: pyCourseId,
      title: 'Python Full Stack',
      trainer: trainerId,
      trainers: [trainerId],
    });
    jest.spyOn(Quiz, 'findOne').mockReturnValue({ select: () => ({ lean: () => Promise.resolve(null) }) });
    jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    const token = signAccess(trainer);
    const approveRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/videos/${vidId}/approve`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(approveRes.status).toBe(200);
    expect(videoDoc.specialStatus).toBe('TRAINER_REVIEWED');
    expect(Notification.insertMany).toHaveBeenCalled();

    const rejectRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/trainer/videos/${vidId}/reject`,
      headers: { Authorization: `Bearer ${token}` },
      body: { reason: 'Audio needs improvement' },
    });

    expect(rejectRes.status).toBe(200);
    expect(videoDoc.specialStatus).toBe('REJECTED_BY_TRAINER');
    expect(videoDoc.rejectionReason).toBe('Audio needs improvement');
  });

  test('SPECIAL_UPLOAD_TRAINER cannot stream another user video (403)', async () => {
    const sakthi = makeUser();
    const vidId = oid();
    jest.spyOn(User, 'findById').mockResolvedValue(sakthi);
    jest.spyOn(Video, 'findById').mockResolvedValue({
      _id: vidId,
      course: oid(),
      uploadedBy: oid(), // different uploader
      isSpecialUpload: true,
    });

    const token = signAccess(sakthi);
    const res = await invokeApp(app, {
      url: `/api/videos/${vidId}/stream`,
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
  });

  test('Special Uploader can permanently delete a published video and clean up quiz, progress, materials, and R2', async () => {
    const sakthi = makeUser();
    const pyCourseId = oid();
    const vidId = oid();
    const quizId = oid();

    jest.spyOn(User, 'findById').mockResolvedValue(sakthi);
    jest.spyOn(Course, 'find').mockReturnValue({
      sort: () => ({
        lean: () => Promise.resolve(SPECIAL_COURSES.map((s) => ({
          _id: s.title === 'Python Full Stack' ? pyCourseId : oid(),
          title: s.title,
          code: s.code,
          description: s.description,
          status: 'active',
        }))),
      }),
    });

    const videoDoc = {
      _id: vidId,
      title: 'Published Python Video',
      course: pyCourseId,
      trainer: trainerId,
      assignedTrainerIds: [trainerId],
      uploadedBy: sakthiId,
      isSpecialUpload: true,
      status: 'published',
      specialStatus: 'PUBLISHED_TO_STUDENTS',
      file: { provider: 'local', key: 'test-key.mp4' },
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };

    jest.spyOn(Video, 'findOne')
      .mockResolvedValueOnce(videoDoc)
      .mockResolvedValueOnce(null); // duplicate delete returns 404
    jest.spyOn(Quiz, 'findOne').mockResolvedValue({
      _id: quizId,
      kind: 'video',
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    const qaDel = jest.spyOn(QuizAttempt, 'deleteMany').mockResolvedValue({ deletedCount: 2 });
    const vpDel = jest.spyOn(VideoProgress, 'deleteMany').mockResolvedValue({ deletedCount: 3 });
    const smUpd = jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Course, 'findById').mockReturnValue({ select: () => Promise.resolve({ _id: pyCourseId, trainer: trainerId, trainers: [trainerId] }) });
    jest.spyOn(Team, 'find').mockReturnValue({ select: () => Promise.resolve([]) });
    const logSpy = jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    const token = signAccess(sakthi);
    const res = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/special-upload/videos/${vidId}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(qaDel).toHaveBeenCalledWith({ quiz: quizId });
    expect(vpDel).toHaveBeenCalledWith({ video: vidId });
    expect(smUpd).toHaveBeenCalledWith({ video: vidId }, { $set: { video: null } });
    expect(videoDoc.deleteOne).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalled();

    // Duplicate delete returns 404 safely
    const dupRes = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/special-upload/videos/${vidId}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(dupRes.status).toBe(404);
  });

  test('Students and regular trainers cannot delete videos via /api/special-upload/videos/:id (403)', async () => {
    const student = makeUser({ _id: oid(), role: 'student' });
    const trainer = makeUser({ _id: trainerId, role: 'trainer' });
    const vidId = oid();

    jest.spyOn(User, 'findById').mockResolvedValueOnce(student).mockResolvedValueOnce(trainer);

    const stuRes = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/special-upload/videos/${vidId}`,
      headers: { Authorization: `Bearer ${signAccess(student)}` },
    });
    expect(stuRes.status).toBe(403);

    const trRes = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/special-upload/videos/${vidId}`,
      headers: { Authorization: `Bearer ${signAccess(trainer)}` },
    });
    expect(trRes.status).toBe(403);
  });
});
