import { boot } from './helpers.js';
import { User } from '../models/User.js';
import { LiveClass, Notification, Attendance } from '../models/Comms.js';
import { REPORTS } from '../services/reports.js';

let ctx;
let trainer;
let otherTrainer;
let studentA;
let studentB;
let studentC;
let studentD;
let otherStudent;
let course;
let trainerAuth;
let authA;
let authB;
let authC;
let authD;

beforeAll(async () => {
  ctx = await boot('lms_test_live_selection');
  const hPass = await User.hash('Pass@12345');

  [trainer, otherTrainer, studentA, studentB, studentC, studentD, otherStudent] = await User.create([
    { name: 'John Trainer', email: 'john.trainer@test.io', role: 'trainer', passwordHash: hPass },
    { name: 'Other Trainer', email: 'other.trainer@test.io', role: 'trainer', passwordHash: hPass },
    { name: 'Student A', email: 'student.a@test.io', role: 'student', passwordHash: hPass },
    { name: 'Student B', email: 'student.b@test.io', role: 'student', passwordHash: hPass },
    { name: 'Student C', email: 'student.c@test.io', role: 'student', passwordHash: hPass },
    { name: 'Student D', email: 'student.d@test.io', role: 'student', passwordHash: hPass },
    { name: 'Other Student', email: 'other.student@test.io', role: 'student', passwordHash: hPass },
  ]);

  const cRes = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
    title: 'Solar Systems Engineering',
    code: 'SOL101',
    trainerId: String(trainer._id),
  });
  course = cRes.body.course;

  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
    name: 'Solar Team Alpha',
    trainerId: String(trainer._id),
    studentIds: [String(studentA._id), String(studentB._id), String(studentC._id), String(studentD._id)],
  });

  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
    name: 'Other Team Beta',
    trainerId: String(otherTrainer._id),
    studentIds: [String(otherStudent._id)],
  });

  trainerAuth = await ctx.login('john.trainer@test.io', 'Pass@12345', 'trainer');
  authA = await ctx.login('student.a@test.io', 'Pass@12345', 'student');
  authB = await ctx.login('student.b@test.io', 'Pass@12345', 'student');
  authC = await ctx.login('student.c@test.io', 'Pass@12345', 'student');
  authD = await ctx.login('student.d@test.io', 'Pass@12345', 'student');
});

afterAll(async () => {
  await ctx?.close();
});

describe('Trainer Live Class Student Selection & Private Class Assignment', () => {
  let privateClassId;

  test('TEST 1 & 14: Trainer fetches assigned students for course and schedules private class for 2 of 4 students', async () => {
    const stuRes = await ctx.api.get(`/api/live/trainer-students?courseId=${course._id}`).set(trainerAuth.h);
    expect(stuRes.status).toBe(200);
    expect(stuRes.body.items).toHaveLength(4);

    // Join window opens 15 min before start, so schedule 5 min from now to also test JaaS token
    const startsAt = new Date(Date.now() + 5 * 60000).toISOString();
    const res = await ctx.api.post('/api/live').set(trainerAuth.h).send({
      courseId: String(course._id),
      title: 'Private Lab: Student A & C',
      description: 'Targeted coaching session',
      startsAt,
      durationMin: 60,
      selectedStudents: [String(studentA._id), String(studentC._id)],
      meetingSettings: { startWithAudioMuted: true, startWithVideoMuted: false, prejoinPageEnabled: false },
    });

    expect(res.status).toBe(201);
    privateClassId = res.body.liveClass._id;
    expect(res.body.liveClass.selectedStudents).toHaveLength(2);
    const savedIds = res.body.liveClass.selectedStudents.map((s) => String(s._id || s)).sort();
    expect(savedIds).toEqual([String(studentA._id), String(studentC._id)].sort());
  });

  test('TEST 2 & 3: Selected Student A and Student C can see the class in live classes & dashboard', async () => {
    for (const auth of [authA, authC]) {
      const liveRes = await ctx.api.get('/api/live').set(auth.h);
      expect(liveRes.status).toBe(200);
      expect(liveRes.body.items.some((c) => String(c._id) === String(privateClassId))).toBe(true);
      // Student response should not leak selectedStudents list
      const found = liveRes.body.items.find((c) => String(c._id) === String(privateClassId));
      expect(found.selectedStudents).toBeUndefined();

      const dashRes = await ctx.api.get('/api/student/dashboard').set(auth.h);
      expect(dashRes.status).toBe(200);
      expect(dashRes.body.upcoming.some((c) => String(c._id) === String(privateClassId))).toBe(true);
    }
  });

  test('TEST 4 & 5: Non-selected Student B and Student D cannot see the class anywhere', async () => {
    for (const auth of [authB, authD]) {
      const liveRes = await ctx.api.get('/api/live').set(auth.h);
      expect(liveRes.status).toBe(200);
      expect(liveRes.body.items.some((c) => String(c._id) === String(privateClassId))).toBe(false);

      const dashRes = await ctx.api.get('/api/student/dashboard').set(auth.h);
      expect(dashRes.status).toBe(200);
      expect(dashRes.body.upcoming.some((c) => String(c._id) === String(privateClassId))).toBe(false);
    }
  });

  test('TEST 6 & 7: Non-selected student cannot obtain a JaaS JWT or access class by manual ID', async () => {
    // Selected Student A succeeds
    const okTok = await ctx.api.post(`/api/live/${privateClassId}/token`).set(authA.h);
    expect(okTok.status).toBe(200);
    expect(okTok.body.jwt).toBeTruthy();
    expect(okTok.body.role).toBe('participant');

    // Non-selected Student B and D are rejected with 403
    for (const auth of [authB, authD]) {
      const tokRes = await ctx.api.post(`/api/live/${privateClassId}/token`).set(auth.h);
      expect(tokRes.status).toBe(403);

      const getRes = await ctx.api.get(`/api/live/${privateClassId}`).set(auth.h);
      expect(getRes.status).toBe(403);

      const joinRes = await ctx.api.post(`/api/live/${privateClassId}/join`).set(auth.h);
      expect(joinRes.status).toBe(403);
    }
  });

  test('TEST 8: Unauthorized or empty student IDs are rejected during scheduling', async () => {
    const startsAt = new Date(Date.now() + 3 * 3600000).toISOString();

    // Empty selection
    const emptyRes = await ctx.api.post('/api/live').set(trainerAuth.h).send({
      courseId: String(course._id),
      title: 'Invalid Empty',
      startsAt,
      durationMin: 45,
      selectedStudents: [],
    });
    expect(emptyRes.status).toBe(400);

    // Student belonging to another trainer
    const unauthRes = await ctx.api.post('/api/live').set(trainerAuth.h).send({
      courseId: String(course._id),
      title: 'Invalid Other Student',
      startsAt,
      durationMin: 45,
      selectedStudents: [String(studentA._id), String(otherStudent._id)],
    });
    expect(unauthRes.status).toBe(403);
  });

  test('TEST 9: Notifications are delivered ONLY to selected students', async () => {
    const notifsA = await Notification.find({ recipient: studentA._id, type: 'live_class' }).lean();
    const notifsC = await Notification.find({ recipient: studentC._id, type: 'live_class' }).lean();
    const notifsB = await Notification.find({ recipient: studentB._id, type: 'live_class' }).lean();
    const notifsD = await Notification.find({ recipient: studentD._id, type: 'live_class' }).lean();

    expect(notifsA.length).toBe(1);
    expect(notifsC.length).toBe(1);
    expect(notifsA[0].body).toContain('Private Lab: Student A & C');
    expect(notifsB.length).toBe(0);
    expect(notifsD.length).toBe(0);
  });

  test('TEST 10: Removing a selected student revokes future access & adding a new student notifies only them', async () => {
    // Replace Student C with Student B
    const patchRes = await ctx.api.patch(`/api/live/${privateClassId}`).set(trainerAuth.h).send({
      selectedStudents: [String(studentA._id), String(studentB._id)],
    });
    expect(patchRes.status).toBe(200);

    // Student C immediately loses access (cannot see or get JaaS token)
    const liveC = await ctx.api.get('/api/live').set(authC.h);
    expect(liveC.body.items.some((c) => String(c._id) === String(privateClassId))).toBe(false);
    const tokC = await ctx.api.post(`/api/live/${privateClassId}/token`).set(authC.h);
    expect(tokC.status).toBe(403);

    // Student B now sees it and gets a notification
    const liveB = await ctx.api.get('/api/live').set(authB.h);
    expect(liveB.body.items.some((c) => String(c._id) === String(privateClassId))).toBe(true);
    const notifsB = await Notification.find({ recipient: studentB._id, type: 'live_class' }).lean();
    expect(notifsB.length).toBe(1);

    // Restore [A, C] for attendance test
    await ctx.api.patch(`/api/live/${privateClassId}`).set(trainerAuth.h).send({
      selectedStudents: [String(studentA._id), String(studentC._id)],
    });
  });

  test('TEST 12: Attendance reports include ONLY selected students (non-selected do not appear as absent)', async () => {
    // Student A joins the class
    const joinA = await ctx.api.post(`/api/live/${privateClassId}/join`).set(authA.h);
    expect(joinA.status).toBe(200);

    const attRes = await ctx.api.get(`/api/live/${privateClassId}/attendance`).set(trainerAuth.h);
    expect(attRes.status).toBe(200);
    const rowIds = attRes.body.rows.map((r) => String(r.student._id)).sort();
    expect(rowIds).toEqual([String(studentA._id), String(studentC._id)].sort());
    expect(rowIds).not.toContain(String(studentB._id));
    expect(rowIds).not.toContain(String(studentD._id));

    // Admin attendance & liveClasses report
    const attReport = await REPORTS.attendance({ course: String(course._id) });
    const reportStudents = attReport.rows.map((r) => r.student).sort();
    expect(reportStudents).toEqual(['Student A', 'Student C']);

    const lcReport = await REPORTS.liveClasses({ course: String(course._id) });
    expect(lcReport.rows[0].expected).toBe(2);
  });

  test('TEST 11: Recurring classes preserve selected student assignments and series edits', async () => {
    const startsAt = new Date(Date.now() + 24 * 3600000).toISOString();
    const recRes = await ctx.api.post('/api/live').set(trainerAuth.h).send({
      courseId: String(course._id),
      title: 'Weekly Coaching Series',
      startsAt,
      durationMin: 45,
      selectedStudents: [String(studentA._id)],
      recurrence: { enabled: true, frequency: 'weekly', count: 3 },
    });
    expect(recRes.status).toBe(201);
    expect(recRes.body.createdCount).toBe(3);

    const seriesId = recRes.body.liveClass.recurrence.seriesId;
    const occurrences = await LiveClass.find({ 'recurrence.seriesId': seriesId }).lean();
    expect(occurrences).toHaveLength(3);
    for (const occ of occurrences) {
      expect(occ.selectedStudents.map(String)).toEqual([String(studentA._id)]);
    }

    // Series edit adds Student C to all 3 occurrences
    const editRes = await ctx.api.patch(`/api/live/${occurrences[0]._id}`).set(trainerAuth.h).send({
      title: 'Updated Weekly Coaching',
      selectedStudents: [String(studentA._id), String(studentC._id)],
      editScope: 'series',
    });
    expect(editRes.status).toBe(200);

    const updatedOccs = await LiveClass.find({ 'recurrence.seriesId': seriesId }).lean();
    for (const occ of updatedOccs) {
      expect(occ.title).toBe('Updated Weekly Coaching');
      expect(occ.selectedStudents.map(String).sort()).toEqual([String(studentA._id), String(studentC._id)].sort());
    }
  });

  test('TEST 13: Legacy class without selectedStudents remains compatible, while empty selectedStudents is never exposed', async () => {
    const now = Date.now();
    // Insert a legacy document directly in MongoDB without selectedStudents field
    const legacy = await LiveClass.collection.insertOne({
      course: course._id,
      trainer: trainer._id,
      title: 'Legacy Open Class',
      description: '',
      startsAt: new Date(now + 72 * 3600000),
      endsAt: new Date(now + 73 * 3600000),
      meetingLink: 'https://8x8.vc/legacy-room',
      roomName: 'legacy-room',
      status: 'scheduled',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Insert a private document with empty selectedStudents: []
    const emptyPrivate = await LiveClass.collection.insertOne({
      course: course._id,
      trainer: trainer._id,
      title: 'Private Empty Class',
      description: '',
      startsAt: new Date(now + 74 * 3600000),
      endsAt: new Date(now + 75 * 3600000),
      meetingLink: 'https://8x8.vc/private-empty',
      roomName: 'private-empty',
      selectedStudents: [],
      status: 'scheduled',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const liveB = await ctx.api.get('/api/live').set(authB.h);
    const idsB = liveB.body.items.map((c) => String(c._id));
    expect(idsB).toContain(String(legacy.insertedId));
    expect(idsB).not.toContain(String(emptyPrivate.insertedId));
  });

  test('TEST 14: Admin, Trainer, and Student portals continue working', async () => {
    const [adminDash, adminLive, trainerDash] = await Promise.all([
      ctx.api.get('/api/admin/dashboard').set(ctx.adminAuth.h),
      ctx.api.get('/api/live').set(ctx.adminAuth.h),
      ctx.api.get('/api/trainer/dashboard').set(trainerAuth.h),
    ]);
    expect(adminDash.status).toBe(200);
    expect(adminLive.status).toBe(200);
    expect(adminLive.body.items[0].selectedStudents).toBeDefined();
    expect(trainerDash.status).toBe(200);
  });
});
