import path from 'path';
import { fileURLToPath } from 'url';
import { boot, createUser, emitAck, waitFor } from './helpers.js';
import { Video, Quiz, VideoProgress, QuizAttempt } from '../models/Learning.js';
import { Message } from '../models/Comms.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bin = (res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); };
let ctx; let T; let T2; let S; let S2; let S3; let course; let video;

beforeAll(async () => {
  ctx = await boot('lms_t3');
  T = await createUser(ctx, 'trainer', 1); T2 = await createUser(ctx, 'trainer', 2);
  S = await createUser(ctx, 'student', 1); S2 = await createUser(ctx, 'student', 2); S3 = await createUser(ctx, 'student', 3);
  course = (await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({ title: 'Solar Basics', trainerId: T.id })).body.course;
  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Team A', trainerId: T.id, studentIds: [S.id, S2.id] });
  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Team B', trainerId: T2.id, studentIds: [S3.id] });
  video = await Video.create({ course: course._id, trainer: T.id, chapterTitle: 'Ch1', title: 'V1', sequence: 1, durationSec: 4, status: 'published', quizStatus: 'ready', file: { provider: 'local', key: 'x' } });
  await Quiz.create({ kind: 'video', course: course._id, trainer: T.id, video: video._id, title: 'V1 quiz', status: 'published', questions: Array.from({ length: 5 }, (_, i) => ({ text: `Question number ${i}?`, options: ['a', 'b', 'c', 'd'], correctIndex: i % 4 })) });
});
afterAll(async () => { await ctx.close(); });

describe('chat (real-time, persisted, private)', () => {
  let ts; let ss; let convId;
  test('student ↔ trainer messaging over Socket.IO with delivery, read receipts, idempotency', async () => {
    ts = await ctx.connect(T.token); ss = await ctx.connect(S.token);
    const got = waitFor(ts, 'chat:message', (p) => p.message.text === 'Doubt about inverters');
    const ack = await emitAck(ss, 'chat:send', { toUserId: T.id, text: 'Doubt about inverters', clientId: 'c-1' });
    expect(ack.ok).toBe(true);
    const p = await got; convId = p.conversationId;
    expect(p.message.deliveredAt).toBeTruthy(); // trainer was online
    const dup = await emitAck(ss, 'chat:send', { toUserId: T.id, text: 'Doubt about inverters', clientId: 'c-1' });
    expect(dup.duplicate).toBe(true);
    expect(await Message.countDocuments({ conversation: convId })).toBe(1);
    const readEvt = waitFor(ss, 'chat:read');
    expect((await emitAck(ts, 'chat:read', { peerId: S.id })).ok).toBe(true);
    await readEvt;
    expect((await Message.findOne({ conversation: convId })).readAt).toBeTruthy();
    const list = await ctx.api.get('/api/chat/conversations').set(T.h);
    expect(list.body.items.find((i) => i.peer.name === 'student 1').unread).toBe(0);
  });
  test('unread counters, history, trainer reply measures first-response time', async () => {
    await ctx.api.post('/api/chat/messages').set(S.h).send({ toUserId: T.id, text: 'Second one' });
    expect((await ctx.api.get('/api/chat/conversations').set(T.h)).body.totalUnread).toBe(1);
    await sleep(1100);
    const rep = await emitAck(ts, 'chat:send', { toUserId: S.id, text: 'Here is the answer' });
    expect(rep.ok).toBe(true);
    const doubt = await Message.findOne({ conversation: convId, isDoubt: true });
    expect(doubt.respondedAt).toBeTruthy();
    expect(doubt.responseSeconds).toBeGreaterThanOrEqual(1);
    const hist = await ctx.api.get(`/api/chat/with/${T.id}`).set(S.h);
    expect(hist.body.messages.map((m) => m.text)).toEqual(['Doubt about inverters', 'Second one', 'Here is the answer']);
  });
  test('typing indicators and read receipts do not eat the message-send budget; real flooding is still limited', async () => {
    for (let i = 0; i < 60; i++) ss.emit('chat:typing', { toUserId: T.id, typing: true });
    for (let i = 0; i < 30; i++) ss.emit('chat:read', { peerId: T.id });
    await sleep(300);
    const ok = await emitAck(ss, 'chat:send', { toUserId: T.id, text: 'still works after heavy typing', clientId: 'after-typing' });
    expect(ok.ok).toBe(true);
    const acks = [];
    for (let i = 0; i < 40; i++) acks.push(emitAck(ss, 'chat:send', { toUserId: T.id, text: `flood ${i}`, clientId: `flood-${i}` }));
    expect((await Promise.all(acks)).some((a) => !a.ok && /too quickly/.test(a.message))).toBe(true);
    await Message.deleteMany({ text: /^flood |still works/ });
  });
  test('image attachment works; only participants/admin can open it', async () => {
    const r = await ctx.api.post('/api/chat/messages').set(S.h).field('toUserId', T.id).field('text', 'photo').attach('file', FIX.replace('lesson.mp4', 'pixel.png'));
    expect(r.status).toBe(201);
    expect(r.body.message.attachment.kind).toBe('image');
    expect(r.body.message.attachment.url).toMatch(/\/api\/chat\/messages\/.+\/file$/);
    const url = r.body.message.attachment.url;
    expect((await ctx.api.get(url).set(T.h)).status).toBe(200);
    expect((await ctx.api.get(url).set(ctx.adminAuth.h)).status).toBe(200);
    expect((await ctx.api.get(url).set(S2.h)).status).toBe(403);
    expect((await ctx.api.get(url).set(T2.h)).status).toBe(403);
    const bad = await ctx.api.post('/api/chat/messages').set(S.h).field('toUserId', T.id).attach('file', FIX.replace('lesson.mp4', 'evil.exe'));
    expect(bad.status).toBe(400);
  });
  test('privacy: unrelated trainer/student pairs are refused (REST + socket); admin can monitor', async () => {
    expect((await ctx.api.post('/api/chat/messages').set(S3.h).send({ toUserId: T.id, text: 'x' })).status).toBe(403);
    expect((await ctx.api.get(`/api/chat/with/${S.id}`).set(T2.h)).status).toBe(403);
    const s3 = await ctx.connect(S3.token);
    expect((await emitAck(s3, 'chat:send', { toUserId: T.id, text: 'sneaky' })).ok).toBe(false);
    const spy = jestSpy(ts, 'chat:message');
    await ctx.api.post('/api/chat/messages').set(S3.h).send({ toUserId: T2.id, text: 'for trainer 2' });
    await sleep(200);
    expect(spy.calls).toBe(0); // trainer 1 never receives another team's message
    expect((await ctx.api.get('/api/admin/chat/conversations').set(T.h)).status).toBe(403);
  });
  test('admin monitoring: conversation list, response times, history', async () => {
    const l = await ctx.api.get('/api/admin/chat/conversations').set(ctx.adminAuth.h);
    expect(l.body.total).toBe(2);
    const c = l.body.items.find((i) => String(i._id) === String(convId));
    expect(c.trainer.name).toBe('trainer 1'); expect(c.courses).toContain('Solar Basics');
    expect(c.firstResponseSeconds).toBeGreaterThanOrEqual(1);
    expect(c.doubtSubmittedAt).toBeTruthy();
    expect((await ctx.api.get('/api/admin/chat/stats').set(ctx.adminAuth.h)).body.avgResponseSeconds).toBeGreaterThanOrEqual(1);
    expect((await ctx.api.get('/api/admin/chat/conversations?q=inverters').set(ctx.adminAuth.h)).body.total).toBe(1);
    expect((await ctx.api.get(`/api/admin/chat/conversations/${convId}/messages`).set(ctx.adminAuth.h)).body.messages.length).toBeGreaterThanOrEqual(3);
  });
  test('admin delete (single + bulk) removes DB records and notifies both users live', async () => {
    const del1 = waitFor(ts, 'chat:deleted'); const del2 = waitFor(ss, 'chat:deleted');
    expect((await ctx.api.delete(`/api/admin/chat/conversations/${convId}`).set(ctx.adminAuth.h)).status).toBe(200);
    await del1; await del2;
    expect(await Message.countDocuments({ conversation: convId })).toBe(0);
    const rest = (await ctx.api.get('/api/admin/chat/conversations').set(ctx.adminAuth.h)).body.items.map((i) => i._id);
    expect((await ctx.api.post('/api/admin/chat/conversations/bulk-delete').set(ctx.adminAuth.h).send({ ids: rest })).body.deleted).toBe(1);
    expect((await ctx.api.get('/api/chat/with/' + T.id).set(S.h)).body.messages).toHaveLength(0);
  });
});
function jestSpy(socket, ev) { const o = { calls: 0 }; socket.on(ev, () => { o.calls += 1; }); return o; }

describe('live classes, timetable and attendance', () => {
  let cls; let ts; let ss;
  const startsAt = () => new Date(Date.now() + 5 * 60000).toISOString();
  test('trainer schedules class: auto timetable entry, Jitsi link, conflict prevention, notifications', async () => {
    ts = await ctx.connect(T.token); ss = await ctx.connect(S.token);
    const note = waitFor(ss, 'notification:new', (n) => n.type === 'live_class');
    const evt = waitFor(ss, 'liveclass:changed');
    const r = await ctx.api.post('/api/live').set(T.h).send({ courseId: course._id, title: 'Inverter Lab', startsAt: startsAt(), durationMin: 60, description: 'Hands on' });
    expect(r.status).toBe(201);
    cls = r.body.liveClass;
    expect(cls.meetingLink).toMatch(/^https:\/\/meet\.jit\.si\/lms-solar-basics-/);
    await note; await evt;
    expect((await ctx.api.post('/api/live').set(T.h).send({ courseId: course._id, title: 'Overlap', startsAt: new Date(Date.now() + 20 * 60000).toISOString(), durationMin: 30 })).status).toBe(409);
    expect((await ctx.api.post('/api/live').set(T2.h).send({ courseId: course._id, title: 'Not mine', startsAt: startsAt(), durationMin: 30 })).status).toBe(403);
    expect((await ctx.api.get('/api/live').set(S.h)).body.items.map((c) => c.title)).toContain('Inverter Lab');
    expect((await ctx.api.get('/api/live').set(S3.h)).body.items).toHaveLength(0);
    expect((await ctx.api.get('/api/live').set(ctx.adminAuth.h)).body.items).toHaveLength(1);
    expect((await ctx.api.post('/api/live').set(S.h).send({})).status).toBe(403);
  });
  test('student join/leave over sockets records attendance live for trainer and admin; unassigned student refused', async () => {
    const as = await ctx.connect(ctx.adminAuth.token);
    const tj = waitFor(ts, 'attendance:update', (p) => p.kind === 'join'); const aj = waitFor(as, 'attendance:update', (p) => p.kind === 'join');
    const j = await emitAck(ss, 'attendance:join', { liveClassId: cls._id });
    expect(j.ok).toBe(true); await tj; await aj;
    const mid = await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T.h);
    expect(mid.body.rows.find((r) => r.student.name === 'student 1').inClass).toBe(true);
    expect(mid.body.rows.find((r) => r.student.name === 'student 2').status).toBe('absent');
    await sleep(1200);
    const tl = waitFor(ts, 'attendance:update', (p) => p.kind === 'leave');
    expect((await emitAck(ss, 'attendance:leave', { liveClassId: cls._id })).ok).toBe(true);
    const lv = await tl;
    expect(lv.totalSeconds).toBeGreaterThanOrEqual(1);
    const fin = (await ctx.api.get(`/api/live/${cls._id}/attendance`).set(ctx.adminAuth.h)).body.rows.find((r) => r.student.name === 'student 1');
    expect(fin.joinedAt).toBeTruthy(); expect(fin.leftAt).toBeTruthy(); expect(fin.status).toBe('partial');
    const s3 = await ctx.connect(S3.token);
    expect((await emitAck(s3, 'attendance:join', { liveClassId: cls._id })).ok).toBe(false);
    expect((await ctx.api.post(`/api/live/${cls._id}/join`).set(S3.h)).status).toBe(403);
  });
  test('a dropped connection auto-closes the session after the grace period; reconnect-join does not duplicate', async () => {
    const s2 = await ctx.connect(S2.token);
    expect((await emitAck(s2, 'attendance:join', { liveClassId: cls._id })).ok).toBe(true);
    s2.close();
    await sleep(700);
    const row = (await ctx.api.get(`/api/live/${cls._id}/attendance`).set(T.h)).body.rows.find((r) => r.student.name === 'student 2');
    expect(row.inClass).toBe(false); expect(row.leftAt).toBeTruthy();
    const { Attendance } = await import('../models/Comms.js');
    const s2b = await ctx.connect(S2.token);
    await emitAck(s2b, 'attendance:join', { liveClassId: cls._id });
    await emitAck(s2b, 'attendance:join', { liveClassId: cls._id });
    expect((await Attendance.findOne({ student: S2.id })).sessions).toHaveLength(2);
  });
  test('admin edits (reschedule) and cancels; students notified live; cancelled class cannot be joined', async () => {
    const evt = waitFor(ss, 'liveclass:changed', (p) => p.type === 'updated');
    const e = await ctx.api.patch(`/api/live/${cls._id}`).set(ctx.adminAuth.h).send({ title: 'Inverter Lab (moved)', startsAt: new Date(Date.now() + 10 * 60000).toISOString() });
    expect(e.body.liveClass.title).toMatch(/moved/); await evt;
    const cancelled = waitFor(ss, 'notification:new', (n) => n.title === 'Live class cancelled');
    expect((await ctx.api.post(`/api/live/${cls._id}/cancel`).set(T.h)).body.liveClass.status).toBe('cancelled');
    await cancelled;
    expect((await emitAck(ss, 'attendance:join', { liveClassId: cls._id })).ok).toBe(false);
    expect((await ctx.api.post('/api/live').set(T.h).send({ courseId: course._id, title: 'Reuse slot', startsAt: new Date(Date.now() + 10 * 60000).toISOString(), durationMin: 30 })).status).toBe(201);
  });
  test('trainer cannot edit another trainer\'s class', async () => {
    const mine = (await ctx.api.get('/api/live').set(T.h)).body.items.find((c) => c.status !== 'cancelled');
    expect((await ctx.api.patch(`/api/live/${mine._id}`).set(T2.h).send({ title: 'Hijacked title' })).status).toBe(403);
  });
});

describe('notifications', () => {
  test('admin targets all / trainers / students / one person in real time; read, unread, delete', async () => {
    const ss = await ctx.connect(S.token); const ts = await ctx.connect(T.token);
    const sGot = waitFor(ss, 'notification:new', (n) => n.title === 'Holiday'); const tGot = waitFor(ts, 'notification:new', (n) => n.title === 'Holiday');
    const all = await ctx.api.post('/api/admin/notifications').set(ctx.adminAuth.h).send({ audience: 'all', title: 'Holiday', body: 'Closed Monday' });
    expect(all.body.recipients).toBe(5); await sGot; await tGot;
    const tr = await ctx.api.post('/api/admin/notifications').set(ctx.adminAuth.h).send({ audience: 'trainers', title: 'Trainers only', body: 'x' });
    expect(tr.body.recipients).toBe(2);
    const st = await ctx.api.post('/api/admin/notifications').set(ctx.adminAuth.h).send({ audience: 'students', title: 'Students only', body: 'x' });
    expect(st.body.recipients).toBe(3);
    const one = await ctx.api.post('/api/admin/notifications').set(ctx.adminAuth.h).send({ audience: 'user', userId: S2.id, title: 'Just you', body: 'x' });
    expect(one.body.recipients).toBe(1);
    const mine = await ctx.api.get('/api/notifications').set(S.h);
    expect(mine.body.items.map((n) => n.title)).toEqual(expect.arrayContaining(['Holiday', 'Students only']));
    expect(mine.body.items.map((n) => n.title)).not.toContain('Trainers only');
    expect(mine.body.items.map((n) => n.title)).not.toContain('Just you');
    const unread = mine.body.unread; expect(unread).toBeGreaterThan(0);
    await ctx.api.post(`/api/notifications/${mine.body.items[0]._id}/read`).set(S.h);
    expect((await ctx.api.get('/api/notifications').set(S.h)).body.unread).toBe(unread - 1);
    await ctx.api.post('/api/notifications/read-all').set(S.h);
    expect((await ctx.api.get('/api/notifications').set(S.h)).body.unread).toBe(0);
    const sent = await ctx.api.get('/api/admin/notifications').set(ctx.adminAuth.h);
    const row = sent.body.items.find((i) => i.title === 'Holiday');
    expect(row.recipients).toBe(5); expect(row.read).toBeGreaterThanOrEqual(1);
    expect((await ctx.api.delete(`/api/admin/notifications/${row.batchId}`).set(ctx.adminAuth.h)).body.removed).toBe(5);
    expect((await ctx.api.post('/api/admin/notifications').set(S.h).send({ audience: 'all', title: 'hack', body: 'x' })).status).toBe(403);
  });
});

describe('study materials', () => {
  let mat;
  test('trainer uploads; assigned students see/download; others blocked', async () => {
    const r = await ctx.api.post('/api/materials').set(T.h).field('courseId', course._id).field('videoId', String(video._id)).field('title', 'Slides').field('description', 'wk1').attach('file', FIX.replace('lesson.mp4', 'notes.pdf'));
    expect(r.status).toBe(201); mat = r.body.material;
    expect(mat.type).toBe('pdf'); expect(mat.chapterTitle).toBe('Ch1');
    const dl = await ctx.api.get(`/api/materials/${mat._id}/file?t=${S.mediaToken}`).buffer(true).parse(bin);
    expect(dl.status).toBe(200); expect(dl.body.slice(0, 4).toString()).toBe('%PDF');
    expect((await ctx.api.get('/api/materials').set(S.h)).body.items).toHaveLength(1);
    expect((await ctx.api.get('/api/materials').set(S3.h)).body.items).toHaveLength(0);
    expect((await ctx.api.get(`/api/materials/${mat._id}/file`).set(S3.h)).status).toBe(403);
    expect((await ctx.api.get(`/api/materials/${mat._id}/file`).set(T2.h)).status).toBe(403);
    expect((await ctx.api.post('/api/materials').set(T.h).field('courseId', course._id).field('title', 'bad').attach('file', FIX.replace('lesson.mp4', 'evil.exe'))).status).toBe(400);
    expect((await ctx.api.delete(`/api/materials/${mat._id}`).set(T2.h)).status).toBe(404);
    expect((await ctx.api.delete(`/api/materials/${mat._id}`).set(T.h)).status).toBe(200);
  });
});

describe('certificates', () => {
  let cert;
  test('not eligible until the course is completed; student sees nothing before issuance', async () => {
    expect((await ctx.api.get('/api/certificates/eligible').set(ctx.adminAuth.h)).body.items).toHaveLength(0);
    expect((await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({ studentId: S.id, courseId: course._id })).status).toBe(400);
    await VideoProgress.create({ student: S.id, video: video._id, course: course._id, watchCompleted: true, passed: true, maxPosition: 4 });
    const el = await ctx.api.get('/api/certificates/eligible').set(ctx.adminAuth.h);
    expect(el.body.items.map((i) => i.student.name)).toEqual(['student 1']);
    expect((await ctx.api.get('/api/certificates/mine').set(S.h)).body.items).toHaveLength(0); // never auto-displayed
  });
  test('issue → student sees & downloads PDF; others cannot; revoke hides it', async () => {
    const ss = await ctx.connect(S.token);
    const note = waitFor(ss, 'notification:new', (n) => n.type === 'certificate');
    const r = await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({ studentId: S.id, courseId: course._id });
    expect(r.status).toBe(201); cert = r.body.certificate; await note;
    expect((await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({ studentId: S.id, courseId: course._id })).status).toBe(409);
    expect((await ctx.api.get('/api/certificates/mine').set(S.h)).body.items).toHaveLength(1);
    const pdf = await ctx.api.get(`/api/certificates/${cert._id}/download`).set(S.h).buffer(true).parse(bin);
    expect(pdf.headers['content-type']).toMatch(/pdf/); expect(pdf.body.slice(0, 4).toString()).toBe('%PDF');
    expect((await ctx.api.get(`/api/certificates/${cert._id}/download`).set(S2.h)).status).toBe(404);
    expect((await ctx.api.get(`/api/certificates/${cert._id}/download`).set(T.h)).status).toBe(403);
    expect((await ctx.api.get('/api/certificates?q=student').set(ctx.adminAuth.h)).body.items).toHaveLength(1);
    await ctx.api.post(`/api/certificates/${cert._id}/revoke`).set(ctx.adminAuth.h);
    expect((await ctx.api.get('/api/certificates/mine').set(S.h)).body.items).toHaveLength(0);
    expect((await ctx.api.get(`/api/certificates/${cert._id}/download`).set(S.h)).status).toBe(404);
    expect((await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).field('studentId', S.id).field('courseId', String(course._id)).attach('file', FIX.replace('lesson.mp4', 'notes.pdf'))).status).toBe(201); // re-issue with uploaded file
    const up = await ctx.api.get(`/api/certificates/${cert._id}/download`).set(S.h).buffer(true).parse(bin);
    expect(up.status).toBe(200);
  });
});

describe('dashboards, monitoring, reports', () => {
  beforeAll(async () => {
    const quiz = await Quiz.findOne({ video: video._id });
    await QuizAttempt.create({ quiz: quiz._id, kind: 'video', student: S.id, course: course._id, video: video._id, attemptNo: 1, status: 'submitted', submittedAt: new Date(), totalQuestions: 5, attempted: 5, correct: 4, incorrect: 1, marks: 4, maxMarks: 5, percentage: 80, passed: true, layout: [] });
  });
  test('admin dashboard is computed from MongoDB, with filters', async () => {
    const d = (await ctx.api.get('/api/admin/dashboard').set(ctx.adminAuth.h)).body;
    expect(d.stats).toMatchObject({ trainers: 2, students: 3, activeAccounts: 5, inactiveAccounts: 0, totalCourses: 1, assignedCourses: 1, teams: 2, uploadedVideos: 1, completedLessons: 1, quizPerformance: 80, quizAttempts: 1 });
    expect(d.courseCompletion[0]).toMatchObject({ title: 'Solar Basics', students: 2, completed: 1 });
    const f = (await ctx.api.get(`/api/admin/dashboard?trainer=${T2.id}`).set(ctx.adminAuth.h)).body;
    expect(f.stats.quizAttempts).toBe(0); expect(f.courseCompletion).toHaveLength(0);
    expect((await ctx.api.get(`/api/admin/dashboard?course=${course._id}`).set(ctx.adminAuth.h)).body.stats.quizAttempts).toBe(1);
  });
  test('trainer and student dashboards only show their own data', async () => {
    const t = (await ctx.api.get('/api/trainer/dashboard').set(T.h)).body;
    expect(t.stats).toMatchObject({ assignedCourses: 1, assignedStudents: 2, uploadedVideos: 1, completedLessons: 1 });
    expect((await ctx.api.get('/api/trainer/dashboard').set(T2.h)).body.stats).toMatchObject({ assignedCourses: 0, assignedStudents: 1, uploadedVideos: 0 });
    const s = (await ctx.api.get('/api/student/dashboard').set(S.h)).body;
    expect(s.trainer.name).toBe('trainer 1'); expect(s.stats.completedVideos).toBe(1); expect(s.stats.progressPct).toBe(100);
    expect((await ctx.api.get('/api/student/dashboard').set(S2.h)).body.stats.completedVideos).toBe(0);
    expect((await ctx.api.get('/api/student/dashboard').set(S3.h)).body.stats.assignedCourses).toBe(0);
    const res = (await ctx.api.get('/api/trainer/results').set(T.h)).body;
    expect(res.rows.find((r) => r.student.name === 'student 1').totalMarks).toBe(4);
    expect(res.rows.some((r) => r.student.name === 'student 3')).toBe(false);
  });
  test('admin quiz & video monitoring', async () => {
    const q = (await ctx.api.get('/api/admin/quizzes?kind=video').set(ctx.adminAuth.h)).body;
    expect(q.items[0]).toMatchObject({ course: 'Solar Basics', trainer: 'trainer 1', quizType: 'video', totalQuestions: 5, correct: 4, incorrect: 1, marks: 4, status: 'Completed' });
    expect((await ctx.api.get(`/api/admin/quizzes?student=${S2.id}`).set(ctx.adminAuth.h)).body.total).toBe(0);
    const v = (await ctx.api.get('/api/admin/videos').set(ctx.adminAuth.h)).body.items[0];
    expect(v).toMatchObject({ title: 'V1', assignedStudents: 2, completedStudents: 1 });
    const prog = (await ctx.api.get(`/api/admin/videos/${v._id}/progress`).set(ctx.adminAuth.h)).body.students;
    expect(prog.find((s) => s.student.name === 'student 1').passed).toBe(true);
    expect((await ctx.api.get(`/api/admin/students/${S.id}/progress`).set(ctx.adminAuth.h)).body.progress.courses[0].completedVideos).toBe(1);
    const tp = (await ctx.api.get(`/api/admin/trainers/${T.id}`).set(ctx.adminAuth.h)).body;
    expect(tp.students).toHaveLength(2); expect(tp.videos).toHaveLength(1); expect(tp.quizPerformance.attempts).toBe(1);
  });
  test('activity log is searchable and filterable', async () => {
    const a = (await ctx.api.get('/api/admin/activity?role=student&action=login').set(ctx.adminAuth.h)).body;
    expect(a.total).toBeGreaterThan(0); expect(a.items.every((i) => i.role === 'student' && i.action === 'login')).toBe(true);
    expect((await ctx.api.get('/api/admin/activity?q=certificate').set(ctx.adminAuth.h)).body.total).toBeGreaterThan(0);
    expect((await ctx.api.get('/api/admin/activity').set(S.h)).status).toBe(403);
  });
  test.each(['students', 'trainers', 'courses', 'videos', 'weekly', 'attendance', 'activity'])('report %s: JSON, CSV and PDF exports', async (type) => {
    const j = await ctx.api.get(`/api/admin/reports/${type}`).set(ctx.adminAuth.h);
    expect(j.status).toBe(200); expect(j.body.columns.length).toBeGreaterThan(3);
    const csv = await ctx.api.get(`/api/admin/reports/${type}?format=csv`).set(ctx.adminAuth.h);
    expect(csv.headers['content-type']).toMatch(/csv/); expect(csv.text.split('\r\n')[0]).toContain(j.body.columns[0].label);
    const pdf = await ctx.api.get(`/api/admin/reports/${type}?format=pdf`).set(ctx.adminAuth.h).buffer(true).parse(bin);
    expect(pdf.body.slice(0, 4).toString()).toBe('%PDF');
  });
  test('report content and filters are correct', async () => {
    const r = (await ctx.api.get('/api/admin/reports/students').set(ctx.adminAuth.h)).body;
    const row = r.rows.find((x) => x.student === 'student 1'); expect(row).toMatchObject({ progress: '100%', videos: '1/1', videoQuizMarks: '4/5', trainer: 'trainer 1' });
    expect((await ctx.api.get(`/api/admin/reports/students?student=${S2.id}`).set(ctx.adminAuth.h)).body.rows.every((x) => x.student === 'student 2')).toBe(true);
    const att = (await ctx.api.get('/api/admin/reports/attendance').set(ctx.adminAuth.h)).body;
    expect(att.rows.find((x) => x.student === 'student 1')).toMatchObject({ class: 'Reuse slot', status: 'absent' }); // cancelled classes are excluded from the report
    expect((await ctx.api.get('/api/admin/reports/nope').set(ctx.adminAuth.h)).status).toBe(404);
    expect((await ctx.api.get('/api/admin/reports/students').set(T.h)).status).toBe(403);
  });
});
