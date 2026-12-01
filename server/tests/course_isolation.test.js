import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import { Readable, PassThrough } from 'node:stream';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt, StudyMaterial, Assignment, AssignmentSubmission } from '../models/Learning.js';
import { LiveClass, ActivityLog } from '../models/Comms.js';
import { signAccess } from '../middleware/auth.js';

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

describe('Strict Course-Based Access Control (Student, Trainer, Admin)', () => {
  const app = createApp();
  const oid = (n) => new mongoose.Types.ObjectId(String(n).padStart(24, '0'));

  const ADMIN_ID = oid(1);
  const TRAINER_FS_ID = oid(2);
  const TRAINER_DA_ID = oid(3);
  const STUDENT_FS_ID = oid(4);
  const STUDENT_DA_ID = oid(5);
  const COURSE_FS_ID = oid(10);
  const COURSE_DA_ID = oid(11);
  const TEAM_FS_ID = oid(20);
  const TEAM_DA_ID = oid(21);
  const VIDEO_FS_ID = oid(30);
  const VIDEO_DA_ID = oid(31);
  const QUIZ_DA_ID = oid(41);
  const MAT_DA_ID = oid(51);
  const ASSIGN_DA_ID = oid(61);
  const LIVE_DA_ID = oid(71);

  const users = new Map([
    [String(ADMIN_ID), { _id: ADMIN_ID, name: 'Admin', email: 'admin@test.io', role: 'admin', status: 'active', toJSON() { return this; } }],
    [String(TRAINER_FS_ID), { _id: TRAINER_FS_ID, name: 'Trainer FS', email: 'tfs@test.io', role: 'trainer', status: 'active', canUploadWithoutTeam: false, toJSON() { return this; } }],
    [String(TRAINER_DA_ID), { _id: TRAINER_DA_ID, name: 'Trainer DA', email: 'tda@test.io', role: 'trainer', status: 'active', canUploadWithoutTeam: false, toJSON() { return this; } }],
    [String(STUDENT_FS_ID), { _id: STUDENT_FS_ID, name: 'Student FS', email: 'sfs@test.io', role: 'student', status: 'active', toJSON() { return this; } }],
    [String(STUDENT_DA_ID), { _id: STUDENT_DA_ID, name: 'Student DA', email: 'sda@test.io', role: 'student', status: 'active', toJSON() { return this; } }],
  ]);

  const courses = [
    { _id: COURSE_FS_ID, title: 'Full Stack Development', code: 'FSD', status: 'active', trainer: TRAINER_FS_ID, trainers: [TRAINER_FS_ID] },
    { _id: COURSE_DA_ID, title: 'Data Analytics', code: 'DA', status: 'active', trainer: TRAINER_DA_ID, trainers: [TRAINER_DA_ID] },
  ];

  const teams = [
    { _id: TEAM_FS_ID, name: 'FS Batch', trainer: users.get(String(TRAINER_FS_ID)), students: [STUDENT_FS_ID] },
    { _id: TEAM_DA_ID, name: 'DA Batch', trainer: users.get(String(TRAINER_DA_ID)), students: [STUDENT_DA_ID] },
  ];

  const videos = [
    { _id: VIDEO_FS_ID, course: COURSE_FS_ID, trainer: TRAINER_FS_ID, title: 'FS Intro', chapterTitle: 'Ch 1', sequence: 1, durationSec: 120, status: 'published', file: { provider: 'local', key: 'fs.mp4' } },
    { _id: VIDEO_DA_ID, course: COURSE_DA_ID, trainer: TRAINER_DA_ID, title: 'DA Intro', chapterTitle: 'Ch 1', sequence: 1, durationSec: 120, status: 'published', file: { provider: 'local', key: 'da.mp4' } },
  ];

  const quizDA = {
    _id: QUIZ_DA_ID, kind: 'weekly', course: COURSE_DA_ID, trainer: TRAINER_DA_ID, title: 'DA Week 1 Quiz',
    status: 'published', targetType: 'all', assignedStudents: [], questions: [{ text: 'Q1?', options: ['A', 'B'], correctIndex: 0, marks: 1 }],
    durationMin: 15, maxMarks: 1, passMarks: 1, maxAttempts: 1,
  };

  const matDA = { _id: MAT_DA_ID, course: COURSE_DA_ID, trainer: TRAINER_DA_ID, title: 'DA Notes', file: { provider: 'local', key: 'da.pdf', originalName: 'da.pdf' } };
  const assignDA = {
    _id: ASSIGN_DA_ID, course: COURSE_DA_ID, trainer: TRAINER_DA_ID, title: 'DA Homework', status: 'published',
    targetType: 'all', assignedStudents: [], referenceFiles: [{ provider: 'local', key: 'ref.pdf', originalName: 'ref.pdf' }],
  };
  const liveDA = {
    _id: LIVE_DA_ID, course: COURSE_DA_ID, trainer: TRAINER_DA_ID, title: 'DA Live Session', status: 'scheduled',
    startsAt: new Date(Date.now() + 3600000), endsAt: new Date(Date.now() + 7200000),
  };

  let adminTok;
  let tFsTok;
  let tDaTok;
  let sFsTok;

  beforeEach(() => {
    adminTok = signAccess(users.get(String(ADMIN_ID)));
    tFsTok = signAccess(users.get(String(TRAINER_FS_ID)));
    tDaTok = signAccess(users.get(String(TRAINER_DA_ID)));
    sFsTok = signAccess(users.get(String(STUDENT_FS_ID)));

    jest.spyOn(User, 'findById').mockImplementation((id) => mockQuery(users.get(String(id)) || null));
    jest.spyOn(User, 'find').mockImplementation((filter = {}) => {
      const ids = filter._id?.$in?.map(String);
      const list = [...users.values()].filter((u) => (!ids || ids.includes(String(u._id))) && (!filter.role || u.role === filter.role));
      return mockQuery(list);
    });
    jest.spyOn(Team, 'find').mockImplementation((filter = {}) => {
      const list = teams.filter((t) => {
        if (filter.students && !t.students.some((s) => String(s) === String(filter.students))) return false;
        if (filter.trainer) {
          const tId = String(t.trainer._id || t.trainer);
          if (filter.trainer.$in) return filter.trainer.$in.map(String).includes(tId);
          if (String(filter.trainer) !== tId) return false;
        }
        return true;
      });
      return mockQuery(list);
    });
    jest.spyOn(Team, 'findOne').mockImplementation((filter = {}) => {
      const found = teams.find((t) => !filter.students || t.students.some((s) => String(s) === String(filter.students))) || null;
      return mockQuery(found);
    });
    jest.spyOn(Course, 'find').mockImplementation((filter = {}) => {
      const list = courses.filter((c) => {
        if (filter._id?.$in && !filter._id.$in.map(String).includes(String(c._id))) return false;
        if (filter.$or) {
          const trainerFilter = filter.$or.flatMap((o) => (o.trainers?.$in || o.trainer?.$in || [o.trainers || o.trainer]).filter(Boolean)).map(String);
          if (trainerFilter.length && !trainerFilter.some((id) => c.trainers.map(String).includes(id))) return false;
        }
        return true;
      });
      return mockQuery(list);
    });
    jest.spyOn(Course, 'findById').mockImplementation((id) => mockQuery(courses.find((c) => String(c._id) === String(id)) || null));
    jest.spyOn(Video, 'find').mockImplementation((filter = {}) => {
      const list = videos.filter((v) => (!filter.course || (filter.course.$in ? filter.course.$in.map(String).includes(String(v.course)) : String(filter.course) === String(v.course))));
      return mockQuery(list);
    });
    jest.spyOn(Video, 'findById').mockImplementation((id) => mockQuery(videos.find((v) => String(v._id) === String(id)) || null));
    jest.spyOn(Video, 'aggregate').mockResolvedValue([]);
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(VideoProgress, 'aggregate').mockResolvedValue([]);
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([quizDA]));
    jest.spyOn(Quiz, 'findById').mockImplementation((id) => mockQuery(String(id) === String(QUIZ_DA_ID) ? quizDA : null));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(StudyMaterial, 'findById').mockImplementation((id) => mockQuery(String(id) === String(MAT_DA_ID) ? matDA : null));
    jest.spyOn(Assignment, 'findById').mockImplementation((id) => mockQuery(String(id) === String(ASSIGN_DA_ID) ? assignDA : null));
    jest.spyOn(LiveClass, 'findById').mockImplementation((id) => mockQuery(String(id) === String(LIVE_DA_ID) ? liveDA : null));
    jest.spyOn(LiveClass, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('student isolation: Full Stack student sees only Full Stack and gets 403 on all Data Analytics resources', async () => {
    // 1. Assigned courses list only contains Full Stack
    const myCourses = await dispatch(app, { method: 'GET', url: '/api/student/courses', headers: { authorization: `Bearer ${sFsTok}` } });
    expect(myCourses.status).toBe(200);
    expect(myCourses.body.items.map((c) => String(c._id))).toEqual([String(COURSE_FS_ID)]);

    // 2. Direct access to Data Analytics course -> 403
    const daCourse = await dispatch(app, { method: 'GET', url: `/api/student/courses/${COURSE_DA_ID}`, headers: { authorization: `Bearer ${sFsTok}` } });
    expect(daCourse.status).toBe(403);

    // 3. Direct access to Data Analytics video, stream, and heartbeat -> 403
    expect((await dispatch(app, { method: 'GET', url: `/api/student/videos/${VIDEO_DA_ID}`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/videos/${VIDEO_DA_ID}/stream`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, {
      method: 'POST', url: `/api/student/videos/${VIDEO_DA_ID}/heartbeat`,
      headers: { authorization: `Bearer ${sFsTok}` }, body: { position: 30, playing: true },
    })).status).toBe(403);

    // 4. Direct access to Data Analytics quiz -> 403
    expect((await dispatch(app, { method: 'POST', url: `/api/student/quizzes/${QUIZ_DA_ID}/start`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);

    // 5. Direct access to Data Analytics material & assignment reference file -> 403
    expect((await dispatch(app, { method: 'GET', url: `/api/materials/${MAT_DA_ID}/file`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/assignments/${ASSIGN_DA_ID}/reference-file/0`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);

    // 6. Direct access to Data Analytics live classes -> empty list on ?course= and 403 on /:id
    const daLiveList = await dispatch(app, { method: 'GET', url: `/api/live?course=${COURSE_DA_ID}`, headers: { authorization: `Bearer ${sFsTok}` } });
    expect(daLiveList.status).toBe(200);
    expect(daLiveList.body.items).toEqual([]);
    expect((await dispatch(app, { method: 'GET', url: `/api/live/${LIVE_DA_ID}`, headers: { authorization: `Bearer ${sFsTok}` } })).status).toBe(403);
  });

  test('trainer isolation: Full Stack trainer sees only Full Stack students/courses and gets 403 on Data Analytics', async () => {
    // 1. Trainer courses & students list scoped to Full Stack only
    const tCourses = await dispatch(app, { method: 'GET', url: '/api/trainer/courses', headers: { authorization: `Bearer ${tFsTok}` } });
    expect(tCourses.status).toBe(200);
    expect(tCourses.body.items.map((c) => String(c._id))).toEqual([String(COURSE_FS_ID)]);

    const tStudents = await dispatch(app, { method: 'GET', url: '/api/trainer/students', headers: { authorization: `Bearer ${tFsTok}` } });
    expect(tStudents.status).toBe(200);
    expect(tStudents.body.items.map((s) => String(s._id))).toEqual([String(STUDENT_FS_ID)]);

    // 2. Trainer cannot access Data Analytics course, student, video, quiz attempts, assignment submissions, or live class
    expect((await dispatch(app, { method: 'GET', url: `/api/trainer/courses/${COURSE_DA_ID}`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/trainer/students/${STUDENT_DA_ID}`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, {
      method: 'PATCH', url: `/api/trainer/videos/${VIDEO_DA_ID}`,
      headers: { authorization: `Bearer ${tFsTok}` }, body: { title: 'Hacked' },
    })).status).toBe(403);
    expect((await dispatch(app, { method: 'DELETE', url: `/api/trainer/videos/${VIDEO_DA_ID}`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/trainer/quizzes/${QUIZ_DA_ID}/attempts`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/trainer/assignments/${ASSIGN_DA_ID}/submissions`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);
    expect((await dispatch(app, { method: 'GET', url: `/api/live/${LIVE_DA_ID}/attendance`, headers: { authorization: `Bearer ${tFsTok}` } })).status).toBe(403);

    // 3. Trainer cannot target another trainer's student in a weekly quiz
    const crossQuiz = await dispatch(app, {
      method: 'POST',
      url: '/api/trainer/quizzes/weekly',
      headers: { authorization: `Bearer ${tFsTok}` },
      body: {
        courseId: String(COURSE_FS_ID),
        title: 'FS Quiz',
        durationMin: 15,
        maxMarks: 10,
        passMarks: 5,
        targetType: 'students',
        assignedStudentIds: [String(STUDENT_DA_ID)],
        questions: [{ text: 'Q1?', options: ['Yes', 'No'], correctIndex: 0, marks: 10 }],
      },
    });
    expect(crossQuiz.status).toBe(403);
  });

  test('admin monitoring: Admin can view all courses and trainers across the LMS', async () => {
    const allCourses = await dispatch(app, { method: 'GET', url: '/api/admin/courses', headers: { authorization: `Bearer ${adminTok}` } });
    expect(allCourses.status).toBe(200);
    expect(allCourses.body.items.map((c) => String(c._id)).sort()).toEqual([String(COURSE_FS_ID), String(COURSE_DA_ID)].sort());

    const allTrainers = await dispatch(app, { method: 'GET', url: '/api/admin/trainers', headers: { authorization: `Bearer ${adminTok}` } });
    expect(allTrainers.status).toBe(200);
    expect(allTrainers.body.items.map((t) => String(t._id)).sort()).toEqual([String(TRAINER_FS_ID), String(TRAINER_DA_ID)].sort());

    // Data Analytics trainer can access their own course & student
    const daRes = await dispatch(app, { method: 'GET', url: `/api/trainer/courses/${COURSE_DA_ID}`, headers: { authorization: `Bearer ${tDaTok}` } });
    expect(daRes.status).toBe(200);
    expect(daRes.body.students.map((s) => String(s._id))).toEqual([String(STUDENT_DA_ID)]);
  });

  test('studentMetrics handles teams with null trainer (after unassigned trainer deletion) without CastError', async () => {
    const { studentMetrics } = await import('../services/metrics.js');
    teams.push({ _id: oid(99), name: 'Orphaned Batch', trainer: null, students: [oid(98)] });
    const courseFindSpy = jest.spyOn(Course, 'find');
    const res = await studentMetrics([oid(98)]);
    expect(res.get(String(oid(98)))).toBeTruthy();
    expect(res.get(String(oid(98))).trainerId).toBeNull();
    // Ensure 'null' was never passed into Course.find $in
    for (const call of courseFindSpy.mock.calls) {
      const q = JSON.stringify(call[0] || {});
      expect(q).not.toContain('"null"');
    }
  });
});
