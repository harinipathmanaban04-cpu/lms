import jwt from 'jsonwebtoken';
import { boot, createUser, emitAck, waitFor } from './helpers.js';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Comms.js';
import { ensureAdmin } from '../utils/ensureAdmin.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ctx;
let T1;
let T2;
let S1;
let S2;
let S3;
let course1;
let course2;

beforeAll(async () => {
  ctx = await boot('lms_audit_new');
  T1 = await createUser(ctx, 'trainer', 1);
  T2 = await createUser(ctx, 'trainer', 2);
  S1 = await createUser(ctx, 'student', 1);
  S2 = await createUser(ctx, 'student', 2);
  S3 = await createUser(ctx, 'student', 3);

  course1 = (await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
    title: 'Solar Systems 101',
    code: 'SOL101',
    description: 'Intro to solar PV',
    trainerId: T1.id,
  })).body.course;

  course2 = (await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
    title: 'Wind Power 201',
    code: 'WND201',
    description: 'Wind turbine basics',
    trainerId: T2.id,
  })).body.course;

  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
    name: 'Solar Squad',
    trainerId: T1.id,
    studentIds: [S1.id, S2.id],
  });
  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
    name: 'Wind Squad',
    trainerId: T2.id,
    studentIds: [S3.id],
  });
});

afterAll(async () => {
  await ctx.close();
});

describe('A. Authentication edge cases', () => {
  test('login with wrong password returns 401', async () => {
    const r = await ctx.api.post('/api/auth/login').send({
      email: S1.email,
      password: 'WrongPassword99!',
      portal: 'student',
    });
    expect(r.status).toBe(401);
    expect(r.body.message).toBe('Invalid email or password');
  });

  test('login with nonexistent email returns 401', async () => {
    const r = await ctx.api.post('/api/auth/login').send({
      email: 'nobody@test.io',
      password: 'SomePassword1!',
      portal: 'student',
    });
    expect(r.status).toBe(401);
    expect(r.body.message).toBe('Invalid email or password');
  });

  test('accessing protected route with no token returns 401', async () => {
    const r = await ctx.api.get('/api/auth/me');
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('UNAUTHENTICATED');
  });

  test('accessing protected route with expired or invalid token returns 401', async () => {
    const expired = jwt.sign(
      { id: S1.id, role: 'student', typ: 'access' },
      config.jwtSecret,
      { expiresIn: -10 }
    );
    const rExpired = await ctx.api.get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(rExpired.status).toBe(401);

    const rGarbage = await ctx.api.get('/api/auth/me').set('Authorization', 'Bearer not.a.valid.jwt');
    expect(rGarbage.status).toBe(401);
  });

  test('student cannot call trainer-only endpoint (403)', async () => {
    const r = await ctx.api.get('/api/trainer/dashboard').set(S1.h);
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('FORBIDDEN');
  });
});

describe('B. User management', () => {
  let tempTrainer;

  test('admin can create a new trainer', async () => {
    const r = await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({
      name: 'Trainer Three',
      email: 'trainer3@test.io',
      role: 'trainer',
      phone: '9876500003',
    });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe('trainer');
    expect(r.body.credentials.password).toBeTruthy();
    tempTrainer = r.body.user;
  });

  test('admin can deactivate a user', async () => {
    const r = await ctx.api.patch(`/api/admin/users/${tempTrainer._id}/status`)
      .set(ctx.adminAuth.h)
      .send({ status: 'inactive' });
    expect(r.status).toBe(200);
    expect(r.body.user.status).toBe('inactive');

    await ctx.api.delete(`/api/admin/users/${tempTrainer._id}`).set(ctx.adminAuth.h);
  });

  test('duplicate email is rejected with 409', async () => {
    const r = await ctx.api.post('/api/admin/users').set(ctx.adminAuth.h).send({
      name: 'Dup Student',
      email: S1.email,
      role: 'student',
    });
    expect(r.status).toBe(409);
  });

  test('student cannot fetch admin user list (403)', async () => {
    const r = await ctx.api.get('/api/admin/users').set(S1.h);
    expect(r.status).toBe(403);
  });

  test('trainer cannot create users (403)', async () => {
    const r = await ctx.api.post('/api/admin/users').set(T1.h).send({
      name: 'Illegal User',
      email: 'illegal@test.io',
      role: 'student',
    });
    expect(r.status).toBe(403);
  });
});

describe('C. Course management', () => {
  let extraCourse;

  test('admin can create a course', async () => {
    const r = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
      title: 'Hydro Energy Basics',
      code: 'HYD101',
      description: 'Water turbines',
      trainerId: T1.id,
    });
    expect(r.status).toBe(201);
    expect(r.body.course.title).toBe('Hydro Energy Basics');
    expect(r.body.course.code).toBe('HYD101');
    extraCourse = r.body.course;
  });

  test('admin can update a course and trainer can access their own course', async () => {
    const upd = await ctx.api.patch(`/api/admin/courses/${extraCourse._id}`)
      .set(ctx.adminAuth.h)
      .send({ title: 'Hydro Energy Updated' });
    expect(upd.status).toBe(200);
    expect(upd.body.course.title).toBe('Hydro Energy Updated');

    const own = await ctx.api.get(`/api/trainer/courses/${extraCourse._id}`).set(T1.h);
    expect(own.status).toBe(200);
    expect(own.body.course.title).toBe('Hydro Energy Updated');
  });

  test('trainer cannot access or update another trainer\'s course (403)', async () => {
    const viewOther = await ctx.api.get(`/api/trainer/courses/${course2._id}`).set(T1.h);
    expect(viewOther.status).toBe(403);

    const adminPatchByTrainer = await ctx.api.patch(`/api/admin/courses/${course2._id}`)
      .set(T1.h)
      .send({ title: 'Hijacked' });
    expect(adminPatchByTrainer.status).toBe(403);
  });

  test('student cannot create a course (403)', async () => {
    const r = await ctx.api.post('/api/admin/courses').set(S1.h).send({
      title: 'Student Course',
      code: 'STU1',
    });
    expect(r.status).toBe(403);
  });

  test('course list for student only includes enrolled courses', async () => {
    const r1 = await ctx.api.get('/api/student/courses').set(S1.h);
    expect(r1.status).toBe(200);
    const titles1 = r1.body.items.map((c) => c.title);
    expect(titles1).toContain('Solar Systems 101');
    expect(titles1).toContain('Hydro Energy Updated');
    expect(titles1).not.toContain('Wind Power 201');

    const r3 = await ctx.api.get('/api/student/courses').set(S3.h);
    expect(r3.status).toBe(200);
    expect(r3.body.items.map((c) => c.title)).toEqual(['Wind Power 201']);

    await ctx.api.delete(`/api/admin/courses/${extraCourse._id}`).set(ctx.adminAuth.h);
  });
});

describe('D. Notifications', () => {
  let s1NoteId;

  test('notification is created when a live class is scheduled', async () => {
    const ss = await ctx.connect(S1.token);
    const got = waitFor(ss, 'notification:new', (n) => n.type === 'live_class');
    const startsAt = new Date(Date.now() + 2 * 60000).toISOString();
    const r = await ctx.api.post('/api/live').set(T1.h).send({
      courseId: course1._id,
      title: 'PV Wiring Demo',
      startsAt,
      durationMin: 30,
    });
    expect(r.status).toBe(201);
    const n = await got;
    expect(n.title).toBe('Live class scheduled');
    s1NoteId = n._id;
  });

  test('student can fetch their own notifications', async () => {
    const r = await ctx.api.get('/api/notifications').set(S1.h);
    expect(r.status).toBe(200);
    expect(r.body.items.some((n) => String(n._id) === String(s1NoteId))).toBe(true);
    expect(r.body.unread).toBeGreaterThanOrEqual(1);
  });

  test('student cannot mark or delete another student\'s notification (404)', async () => {
    const rRead = await ctx.api.post(`/api/notifications/${s1NoteId}/read`).set(S2.h);
    expect(rRead.status).toBe(404);

    const rDel = await ctx.api.delete(`/api/notifications/${s1NoteId}`).set(S2.h);
    expect(rDel.status).toBe(404);
  });

  test('student can mark notification as read and unread count decrements', async () => {
    const before = await ctx.api.get('/api/notifications').set(S1.h);
    const unreadBefore = before.body.unread;
    expect(unreadBefore).toBeGreaterThanOrEqual(1);

    const mark = await ctx.api.post(`/api/notifications/${s1NoteId}/read`).set(S1.h);
    expect(mark.status).toBe(200);
    expect(mark.body.ok).toBe(true);

    const after = await ctx.api.get('/api/notifications').set(S1.h);
    expect(after.body.unread).toBe(unreadBefore - 1);

    const doc = await Notification.findById(s1NoteId);
    expect(doc.readAt).toBeTruthy();
  });

  test('student can delete their own notification', async () => {
    const del = await ctx.api.delete(`/api/notifications/${s1NoteId}`).set(S1.h);
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
  });
});

describe('E. Admin analytics', () => {
  test('GET /api/admin/dashboard returns required stats fields', async () => {
    const r = await ctx.api.get('/api/admin/dashboard').set(ctx.adminAuth.h);
    expect(r.status).toBe(200);
    expect(r.body.stats).toMatchObject({
      trainers: expect.any(Number),
      students: expect.any(Number),
      totalCourses: expect.any(Number),
      assignedCourses: expect.any(Number),
      teams: expect.any(Number),
    });
    expect(r.body.stats.trainers).toBeGreaterThanOrEqual(2);
    expect(r.body.stats.students).toBeGreaterThanOrEqual(3);
    expect(r.body.stats.totalCourses).toBeGreaterThanOrEqual(2);
  });

  test('GET /api/admin/reports/attendance returns rows', async () => {
    const r = await ctx.api.get('/api/admin/reports/attendance').set(ctx.adminAuth.h);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.rows)).toBe(true);
    expect(r.body.rows.length).toBeGreaterThanOrEqual(1);
    expect(r.body.columns.some((c) => c.key === 'minutes')).toBe(true);
  });

  test('GET /api/admin/reports/students returns rows', async () => {
    const r = await ctx.api.get('/api/admin/reports/students').set(ctx.adminAuth.h);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.rows)).toBe(true);
    expect(r.body.rows.some((row) => row.student === 'student 1')).toBe(true);
  });

  test('trainer cannot access admin stats/dashboard endpoints (403)', async () => {
    expect((await ctx.api.get('/api/admin/dashboard').set(T1.h)).status).toBe(403);
    expect((await ctx.api.get('/api/admin/quizzes/stats').set(T1.h)).status).toBe(403);
    expect((await ctx.api.get('/api/admin/reports/students').set(T1.h)).status).toBe(403);
  });

  test('student cannot access admin stats/dashboard endpoints (403)', async () => {
    expect((await ctx.api.get('/api/admin/dashboard').set(S1.h)).status).toBe(403);
    expect((await ctx.api.get('/api/admin/quizzes/stats').set(S1.h)).status).toBe(403);
    expect((await ctx.api.get('/api/admin/reports/attendance').set(S1.h)).status).toBe(403);
  });
});

describe('F. Attendance full flow integration', () => {
  let cls;
  let ss1;
  let leftSeconds;

  beforeAll(async () => {
    const startsAt = new Date(Date.now() - 60 * 1000).toISOString();
    const r = await ctx.api.post('/api/live').set(T1.h).send({
      courseId: course1._id,
      title: 'Live Attendance Flow Lab',
      startsAt,
      durationMin: 60,
    });
    cls = r.body.liveClass;
    ss1 = await ctx.connect(S1.token);
  });

  test('student joins → GET /attendance shows inClass: true', async () => {
    const j = await emitAck(ss1, 'attendance:join', { liveClassId: cls._id });
    expect(j.ok).toBe(true);
    expect(j.inClass).toBe(true);

    const att = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T1.h);
    expect(att.status).toBe(200);
    const row = att.body.rows.find((r) => String(r.student._id) === String(S1.id));
    expect(row.inClass).toBe(true);
    expect(row.joinedAt).toBeTruthy();
    expect(row.leftAt).toBeNull();
  });

  test('absent student shows status: absent and totalSeconds: 0', async () => {
    const att = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T1.h);
    const row2 = att.body.rows.find((r) => String(r.student._id) === String(S2.id));
    expect(row2.status).toBe('absent');
    expect(row2.totalSeconds).toBe(0);
    expect(row2.inClass).toBe(false);
  });

  test('student leaves → GET /attendance shows leftAt, positive seconds, and partial status', async () => {
    await sleep(1200);
    const lv = await emitAck(ss1, 'attendance:leave', { liveClassId: cls._id });
    expect(lv.ok).toBe(true);
    expect(lv.inClass).toBe(false);
    expect(lv.totalSeconds).toBeGreaterThanOrEqual(1);
    leftSeconds = lv.totalSeconds;

    const att = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T1.h);
    const row = att.body.rows.find((r) => String(r.student._id) === String(S1.id));
    expect(row.inClass).toBe(false);
    expect(row.leftAt).toBeTruthy();
    expect(row.totalSeconds).toBe(leftSeconds);
    expect(row.status).toBe('partial');
  });

  test('duration does NOT increase after leaving', async () => {
    await sleep(1200);
    const att = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T1.h);
    const row = att.body.rows.find((r) => String(r.student._id) === String(S1.id));
    expect(row.totalSeconds).toBe(leftSeconds);
    expect(row.inClass).toBe(false);
  });

  test('student portal GET /live returns myAttendance matching trainer view', async () => {
    const trainerAtt = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T1.h);
    const trainerRow = trainerAtt.body.rows.find((r) => String(r.student._id) === String(S1.id));

    const studentLive = await ctx.api.get('/api/live').set(S1.h);
    expect(studentLive.status).toBe(200);
    const item = studentLive.body.items.find((c) => String(c._id) === String(cls._id));
    expect(item.myAttendance).toBeTruthy();
    expect(item.myAttendance.totalSeconds).toBe(trainerRow.totalSeconds);
    expect(item.myAttendance.status).toBe(trainerRow.status);
    expect(item.myAttendance.inClass).toBe(false);
  });
});

describe('G. Audit regression checks (newly fixed bugs)', () => {
  test('ensureAdmin preserves existing admin passwordHash on restart', async () => {
    const origEmail = config.adminSeed.email;
    const origPass = config.adminSeed.password;
    try {
      const ch = await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({
        currentPassword: 'Admin@12345',
        newPassword: 'ChangedAdmin1!',
        confirmPassword: 'ChangedAdmin1!',
      });
      expect(ch.status).toBe(200);

      config.adminSeed.email = 'admin@test.io';
      config.adminSeed.password = 'Admin@12345';
      await ensureAdmin();

      const loginNew = await ctx.login('admin@test.io', 'ChangedAdmin1!', 'admin');
      expect(loginNew.status).toBe(200);
      const loginOld = await ctx.login('admin@test.io', 'Admin@12345', 'admin');
      expect(loginOld.status).toBe(401);

      // Restore original test admin password
      ctx.adminAuth = loginNew;
      await ctx.api.post('/api/profile/password').set(ctx.adminAuth.h).send({
        currentPassword: 'ChangedAdmin1!',
        newPassword: 'Admin@12345',
        confirmPassword: 'Admin@12345',
      });
      ctx.adminAuth = await ctx.login('admin@test.io', 'Admin@12345', 'admin');
    } finally {
      config.adminSeed.email = origEmail;
      config.adminSeed.password = origPass;
    }
  });

  test('assignment draft submission works and submitted work cannot revert to draft', async () => {
    const created = await ctx.api.post('/api/trainer/assignments').set(T1.h).send({
      courseId: course1._id,
      title: 'Solar Lab Draft Test',
      allowedFormats: ['text', 'link'],
      allowResubmission: false,
    });
    expect(created.status).toBe(201);
    const aid = created.body.assignment._id;
    expect((await ctx.api.post(`/api/trainer/assignments/${aid}/publish`).set(T1.h)).status).toBe(200);

    const draft = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      textSubmission: 'Work in progress',
      isDraft: true,
    });
    expect(draft.status).toBe(201);
    expect(draft.body.submission.status).toBe('draft');
    expect(draft.body.submission.isDraft).toBe(true);

    const fin = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      textSubmission: 'Final answer',
      isDraft: false,
    });
    expect(fin.status).toBe(201);
    expect(fin.body.submission.status).toBe('submitted');
    expect(fin.body.submission.attemptNo).toBe(1);

    const revert = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      textSubmission: 'Trying to revert',
      isDraft: true,
    });
    expect(revert.status).toBe(400);

    const resub = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      textSubmission: 'Second attempt',
      isDraft: false,
    });
    expect(resub.status).toBe(403);
  });

  test('assignment deadline and allowedFormats are enforced on submit', async () => {
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const aPast = await ctx.api.post('/api/trainer/assignments').set(T1.h).send({
      courseId: course1._id,
      title: 'Expired Assignment',
      deadline: past,
      allowedFormats: ['text'],
      allowLateSubmission: false,
    });
    expect(aPast.status).toBe(201);
    const aid = aPast.body.assignment._id;
    await ctx.api.post(`/api/trainer/assignments/${aid}/publish`).set(T1.h);

    const badFormat = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      linkSubmission: 'https://example.com/work',
      isDraft: false,
    });
    expect(badFormat.status).toBe(400);

    const late = await ctx.api.post(`/api/student/assignments/${aid}/submit`).set(S1.h).send({
      textSubmission: 'Late answer',
      isDraft: false,
    });
    expect(late.status).toBe(403);
  });

  test('trainer /results rejects unowned course filter with 403', async () => {
    const r = await ctx.api.get(`/api/trainer/results?course=${course2._id}`).set(T1.h);
    expect(r.status).toBe(403);
  });

  test('media token query param ?t= is rejected on JSON API routes (401)', async () => {
    expect((await ctx.api.get(`/api/auth/me?t=${S1.mediaToken}`)).status).toBe(401);
    expect((await ctx.api.get(`/api/student/dashboard?t=${S1.mediaToken}`)).status).toBe(401);
  });
});
