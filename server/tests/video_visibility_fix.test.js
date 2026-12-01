import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt } from '../models/Learning.js';
import { ActivityLog, Notification } from '../models/Comms.js';
import { signAccess } from '../middleware/auth.js';
import { courseIdsOfStudent, assertStudentHasCourse } from '../services/access.js';
import { studentMetrics } from '../services/metrics.js';
import { publishVideoOnly } from '../routes/videos.js';
import { repairPublishedVideos } from '../services/videoRepair.js';

const oidHex = (n) => String(n).padStart(24, '0');
const ADMIN_ID = oidHex(1);
const T1_ID = oidHex(2);
const T2_ID = oidHex(3);
const S1_ID = oidHex(4);
const S_OTHER_ID = oidHex(5);
const C1_ID = oidHex(10);
const C2_ID = oidHex(11);
const V1_ID = oidHex(20);
const V2_ID = oidHex(21);

function mockQuery(result) {
  const q = {
    select: jest.fn(() => q),
    populate: jest.fn(() => q),
    sort: jest.fn(() => q),
    lean: jest.fn(() => Promise.resolve(result)),
    then: (res, rej) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('Trainer Video Visibility in Student Portal', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('multi-team student sees active courses from ALL active trainers (not just Team.findOne)', async () => {
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([
        { _id: oidHex(100), name: 'Team Alpha', trainer: { _id: T1_ID, name: 'T1', role: 'trainer', status: 'active' } },
        { _id: oidHex(101), name: 'Team Beta', trainer: { _id: T2_ID, name: 'T2', role: 'trainer', status: 'active' } },
      ])
    );
    jest.spyOn(Course, 'find').mockImplementation(() =>
      mockQuery([{ _id: C1_ID }, { _id: C2_ID }])
    );

    const ids = await courseIdsOfStudent(S1_ID);
    expect(ids).toEqual([C1_ID, C2_ID]);
    await expect(assertStudentHasCourse(S1_ID, C2_ID)).resolves.toBeUndefined();
    await expect(assertStudentHasCourse(S1_ID, oidHex(999))).rejects.toMatchObject({ status: 403 });
  });

  test('studentMetrics aggregates courses across all teams a student belongs to', async () => {
    jest.spyOn(Team, 'find').mockImplementation(() =>
      mockQuery([
        { _id: oidHex(100), name: 'Team Alpha', trainer: T1_ID, students: [S1_ID] },
        { _id: oidHex(101), name: 'Team Beta', trainer: T2_ID, students: [S1_ID] },
      ])
    );
    jest.spyOn(Course, 'find').mockImplementation(() =>
      mockQuery([
        { _id: C1_ID, title: 'Course 1', code: 'C1', trainer: T1_ID, trainers: [T1_ID] },
        { _id: C2_ID, title: 'Course 2', code: 'C2', trainer: T2_ID, trainers: [T2_ID] },
      ])
    );
    jest.spyOn(Video, 'find').mockImplementation(() =>
      mockQuery([
        { _id: V1_ID, course: C1_ID, chapterTitle: 'Ch 1', title: 'V1', sequence: 1 },
        { _id: V2_ID, course: C2_ID, chapterTitle: 'Ch 1', title: 'V2', sequence: 1 },
      ])
    );
    jest.spyOn(VideoProgress, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(QuizAttempt, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Quiz, 'find').mockImplementation(() => mockQuery([]));

    const m = (await studentMetrics([S1_ID])).get(S1_ID);
    expect(m.courses).toHaveLength(2);
    expect(m.courses.map((c) => c.courseId)).toEqual([C1_ID, C2_ID]);
    expect(m.overall.totalVideos).toBe(2);
  });

  test('publishVideoOnly refuses to mark a video Published if file.key is missing', async () => {
    const trainer = { _id: T1_ID, name: 'Trainer 1', role: 'trainer' };
    const brokenVideo = { _id: V1_ID, course: C1_ID, title: 'Broken', status: 'draft', file: { provider: 'r2', key: '' }, save: jest.fn() };
    await expect(publishVideoOnly(trainer, brokenVideo)).rejects.toMatchObject({ status: 422 });
    expect(brokenVideo.status).toBe('draft');
    expect(brokenVideo.save).not.toHaveBeenCalled();
  });

  test('repairPublishedVideos unpublishes videos with missing file keys and reports zero-student courses', async () => {
    jest.spyOn(Video, 'find').mockImplementation(() =>
      mockQuery([
        { _id: V1_ID, title: 'Missing File', course: C1_ID, trainer: T1_ID, status: 'published', file: { provider: 'local', key: '' } },
        { _id: V2_ID, title: 'Zero Students', course: C2_ID, trainer: T2_ID, status: 'published', file: { provider: 'local', key: 'ok.mp4' } },
      ])
    );
    jest.spyOn(Course, 'findById').mockImplementation((id) =>
      mockQuery(
        String(id) === C1_ID
          ? { _id: C1_ID, title: 'Course 1', trainer: T1_ID, trainers: [T1_ID], save: jest.fn() }
          : { _id: C2_ID, title: 'Course 2', trainer: T2_ID, trainers: [T2_ID], save: jest.fn() }
      )
    );
    jest.spyOn(Video, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Course, 'find').mockImplementation(() => mockQuery([]));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));

    // checkStorage: true will detect empty file.key on V1_ID and missing local file on V2_ID
    const res = await repairPublishedVideos({ checkStorage: true });
    expect(res.checked).toBe(2);
    expect(res.unpublishedMissingFile.length).toBe(2);
  });

  test('unassigned student cannot access another course video via /api/student/courses/:id (403)', async () => {
    const app = createApp();
    const otherUser = { _id: S_OTHER_ID, name: 'Other', email: 'o@test.io', role: 'student', status: 'active' };
    jest.spyOn(User, 'findById').mockImplementation(() => mockQuery(otherUser));
    jest.spyOn(Team, 'find').mockImplementation(() => mockQuery([]));

    const tok = signAccess(otherUser);
    const { EventEmitter } = await import('events');
    const { Readable } = await import('stream');
    const req = new Readable({ read() { this.push(null); } });
    req.method = 'GET';
    req.url = `/api/student/courses/${C1_ID}`;
    req.headers = { authorization: `Bearer ${tok}` };
    req.socket = new EventEmitter();
    req.connection = req.socket;
    const res = new EventEmitter();
    res.statusCode = 200;
    res._headers = {};
    res.setHeader = (k, v) => { res._headers[k.toLowerCase()] = v; };
    res.getHeader = (k) => res._headers[k.toLowerCase()];
    res.removeHeader = (k) => { delete res._headers[k.toLowerCase()]; };
    res.writeHead = (s) => { res.statusCode = s; return res; };
    const chunks = [];
    res.write = (c) => { chunks.push(Buffer.from(c)); return true; };
    await new Promise((resolve) => {
      res.end = (c) => { if (c) chunks.push(Buffer.from(c)); resolve(); };
      app.handle(req, res);
    });
    expect(res.statusCode).toBe(403);
  });
});
