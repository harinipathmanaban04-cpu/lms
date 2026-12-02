import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import http from 'node:http';
import mongoose from 'mongoose';
import { config, r2Enabled } from '../config/env.js';
import { connectDB } from '../config/db.js';
import { createApp } from '../app.js';
import { initSockets } from '../sockets/index.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz } from '../models/Learning.js';
import { Notification } from '../models/Comms.js';
import { ensureAdmin } from '../utils/ensureAdmin.js';
import { SPECIAL_COURSES } from '../config/specialCourses.js';
import { r2HeadObject, r2DeleteObject } from '../services/r2.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_MP4 = path.join(__dirname, 'fixtures', 'lesson.mp4');

function testDbUri() {
  if (process.env.TEST_MONGODB_URI) return process.env.TEST_MONGODB_URI;
  const base = config.mongoUri || 'mongodb://127.0.0.1:27017/lms';
  return base.replace(/\/([^/?]+)(\?|$)/, '/lms_special_portal_test$2');
}

describe('Special Course Video Uploader Portal (Sakthiganesh) E2E', () => {
  let ctx;
  let pythonCourseId;
  let javaCourseId;
  let unassignedCourseId;
  let extraCourseId;
  let trainerPython;
  let trainerJava;
  let studentPython;
  let studentJava;
  let sakthiAuth;
  let uploadedR2Keys = [];

  beforeAll(async () => {
    const uri = testDbUri();
    await connectDB(uri);
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    const server = http.createServer(app);
    initSockets(server);
    await new Promise((r) => server.listen(0, r));

    const api = request(app);
    // Ensure Admin + Sakthiganesh + 13 Special Courses are provisioned via bootstrap
    process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@12345';
    process.env.SPECIAL_UPLOAD_TRAINER_EMAIL = 'sakthiganesh@ecofriendlytech.com';
    process.env.SPECIAL_UPLOAD_TRAINER_PASSWORD = process.env.SPECIAL_UPLOAD_TRAINER_PASSWORD || 'Sakthiganesh123';
    config.adminSeed.password = process.env.ADMIN_PASSWORD;
    config.specialUploader.email = process.env.SPECIAL_UPLOAD_TRAINER_EMAIL;
    config.specialUploader.password = process.env.SPECIAL_UPLOAD_TRAINER_PASSWORD;

    await ensureAdmin();

    const login = async (email, password, portal) => {
      const r = await api.post('/api/auth/login').send({ email, password, portal });
      return { status: r.status, body: r.body, token: r.body.token, mediaToken: r.body.mediaToken, user: r.body.user, h: { Authorization: `Bearer ${r.body.token}` } };
    };

    const adminAuth = await login(config.adminSeed.email, config.adminSeed.password, 'admin');
    expect(adminAuth.status).toBe(200);

    const createUser = async (role, name, email) => {
      const r = await api.post('/api/admin/users').set(adminAuth.h).send({ name, email, role, phone: '9876543210' });
      expect(r.status).toBe(201);
      const l = await login(email, r.body.credentials.password, role);
      expect(l.status).toBe(200);
      return { ...l, id: r.body.user._id };
    };

    trainerPython = await createUser('trainer', 'Python Trainer A', 'py.trainer@test.io');
    trainerJava = await createUser('trainer', 'Java Trainer B', 'java.trainer@test.io');
    studentPython = await createUser('student', 'Python Student 1', 'py.student@test.io');
    studentJava = await createUser('student', 'Java Student 1', 'java.student@test.io');

    // Assign trainers to teams and courses
    await api.post('/api/admin/teams').set(adminAuth.h).send({ name: 'Python Batch', trainerId: trainerPython.id, studentIds: [studentPython.id] });
    await api.post('/api/admin/teams').set(adminAuth.h).send({ name: 'Java Batch', trainerId: trainerJava.id, studentIds: [studentJava.id] });

    const pyCourse = await Course.findOne({ title: 'Python Full Stack' });
    const jvCourse = await Course.findOne({ title: 'Java Full Stack' });
    const daCourse = await Course.findOne({ title: 'Data Analytics' });
    pythonCourseId = String(pyCourse._id);
    javaCourseId = String(jvCourse._id);
    unassignedCourseId = String(daCourse._id);

    await api.patch(`/api/admin/courses/${pythonCourseId}`).set(adminAuth.h).send({ title: pyCourse.title, trainerIds: [trainerPython.id] });
    await api.patch(`/api/admin/courses/${javaCourseId}`).set(adminAuth.h).send({ title: jvCourse.title, trainerIds: [trainerJava.id] });

    // Create a 14th course outside the permitted 13
    const extraRes = await api.post('/api/admin/courses').set(adminAuth.h).send({ title: 'Unrelated Course 14', code: 'EXT14', trainerIds: [trainerJava.id] });
    extraCourseId = extraRes.body.course._id;

    ctx = { app, api, server, adminAuth, login };
  }, 60000);

  afterAll(async () => {
    for (const key of uploadedR2Keys) {
      await r2DeleteObject(key).catch(() => {});
    }
    if (ctx?.server) await new Promise((r) => ctx.server.close(r));
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }, 30000);

  test('TC1 & TC2 & TC3: Sakthiganesh logs in, must change initial password, sees 13 courses, and is blocked from admin/trainer/student routes', async () => {
    // Public registration does not exist
    const regRes = await ctx.api.post('/api/auth/register').send({ email: 'hacker@test.io', password: 'Password123', role: 'SPECIAL_UPLOAD_TRAINER' });
    expect(regRes.status).toBe(404);

    // Login on special-upload portal
    sakthiAuth = await ctx.login('sakthiganesh@ecofriendlytech.com', config.specialUploader.password, 'SPECIAL_UPLOAD_TRAINER');
    expect(sakthiAuth.status).toBe(200);
    expect(sakthiAuth.user.role).toBe('SPECIAL_UPLOAD_TRAINER');
    expect(sakthiAuth.user.mustChangePassword).toBe(true);

    // Blocked before changing password
    const blocked = await ctx.api.get('/api/special-upload/courses').set(sakthiAuth.h);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('MUST_CHANGE_PASSWORD');

    // Change password
    const pwRes = await ctx.api.post('/api/special-upload/change-password').set(sakthiAuth.h).send({
      currentPassword: config.specialUploader.password,
      newPassword: 'SakthiNew@2026',
      confirmPassword: 'SakthiNew@2026',
    });
    expect(pwRes.status).toBe(200);
    expect(pwRes.body.user.mustChangePassword).toBe(false);

    // Now can list all 13 courses
    const coursesRes = await ctx.api.get('/api/special-upload/courses').set(sakthiAuth.h);
    expect(coursesRes.status).toBe(200);
    expect(coursesRes.body.items).toHaveLength(13);
    expect(coursesRes.body.items.map((c) => c.title)).toEqual(SPECIAL_COURSES.map((c) => c.title));

    // Sakthiganesh is NOT assigned as trainer on any course
    const pyCourse = await Course.findById(pythonCourseId).lean();
    expect(String(pyCourse.trainer)).toBe(trainerPython.id);

    // Blocked from admin, trainer, student, and 14th course
    expect((await ctx.api.get('/api/admin/users').set(sakthiAuth.h)).status).toBe(403);
    expect((await ctx.api.get('/api/trainer/dashboard').set(sakthiAuth.h)).status).toBe(403);
    expect((await ctx.api.get('/api/student/dashboard').set(sakthiAuth.h)).status).toBe(403);
    expect((await ctx.api.get(`/api/special-upload/courses/${extraCourseId}`).set(sakthiAuth.h)).status).toBe(403);
  });

  test('TC4 - TC14: Full end-to-end upload -> R2 verification -> Trainer review/quiz/publish -> Student watch/quiz/unlock & isolation', async () => {
    const fileBuf = fs.readFileSync(FIXTURE_MP4);

    // 1. Init upload to Python Full Stack
    const initRes = await ctx.api.post('/api/special-upload/videos/init').set(sakthiAuth.h).send({
      courseId: pythonCourseId,
      title: 'Python Variables & Types',
      description: 'Learn variables and primitive types in Python.',
      chapterTitle: 'Module 1: Python Basics',
      durationSec: 120,
      sequence: 1,
      originalName: 'lesson.mp4',
      contentType: 'video/mp4',
      fileSize: fileBuf.length,
    });
    expect(initRes.status).toBe(201);
    const { videoId, mode, uploadUrl, key } = initRes.body;
    if (key) uploadedR2Keys.push(key);

    // 2. Upload file (real R2 PUT if R2 is configured, else local fallback)
    if (mode === 'single') {
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4' },
        body: fileBuf,
      });
      expect(putRes.ok).toBe(true);
      const completeRes = await ctx.api.post(`/api/special-upload/videos/${videoId}/complete`).set(sakthiAuth.h).send({ mode: 'single' });
      expect(completeRes.status).toBe(200);
      expect(completeRes.body.verifiedInR2).toBe(true);
      expect(completeRes.body.specialStatus).toBe('AWAITING_TRAINER_REVIEW');

      const head = await r2HeadObject(key);
      expect(head.exists).toBe(true);
      expect(head.size).toBe(fileBuf.length);
    } else {
      const localRes = await ctx.api
        .post(`/api/special-upload/videos/${videoId}/local-upload`)
        .set(sakthiAuth.h)
        .attach('video', FIXTURE_MP4);
      expect(localRes.status).toBe(200);
      expect(localRes.body.video.specialStatus).toBe('AWAITING_TRAINER_REVIEW');
    }

    // 3. Students CANNOT see unpublished draft video
    const stuBefore = await ctx.api.get(`/api/student/courses/${pythonCourseId}`).set(studentPython.h);
    expect(stuBefore.status).toBe(200);
    expect(stuBefore.body.videos).toHaveLength(0);

    // 4. Only Python Trainer receives the video; Java Trainer does NOT
    const pyReceived = await ctx.api.get('/api/trainer/videos/special-received').set(trainerPython.h);
    expect(pyReceived.status).toBe(200);
    expect(pyReceived.body.items.some((v) => String(v._id) === videoId)).toBe(true);

    const jvReceived = await ctx.api.get('/api/trainer/videos/special-received').set(trainerJava.h);
    expect(jvReceived.status).toBe(200);
    expect(jvReceived.body.items.some((v) => String(v._id) === videoId)).toBe(false);

    // 5. Python Trainer can stream/preview; Java Trainer gets 403
    const pyStream = await ctx.api.get(`/api/videos/${videoId}/stream`).set(trainerPython.h);
    expect([200, 206, 302]).toContain(pyStream.status);
    const jvStream = await ctx.api.get(`/api/videos/${videoId}/stream`).set(trainerJava.h);
    expect(jvStream.status).toBe(403);

    // 6. Python Trainer approves video
    const approveRes = await ctx.api.post(`/api/trainer/videos/${videoId}/approve`).set(trainerPython.h);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.video.specialStatus).toBe('TRAINER_REVIEWED');

    // 7. Python Trainer adds 5-question quiz
    const questions = Array.from({ length: 5 }, (_, i) => ({
      type: 'single',
      text: `Python Question ${i + 1}: What is output ${i + 1}?`,
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      correctIndex: 0,
      explanation: 'Option A is correct.',
    }));
    const quizRes = await ctx.api.post(`/api/trainer/quizzes/video/${videoId}`).set(trainerPython.h).send({
      title: 'Python Variables Quiz',
      questions,
    });
    expect(quizRes.status).toBe(201);

    const vidAfterQuiz = await Video.findById(videoId).lean();
    expect(vidAfterQuiz.specialStatus).toBe('READY_TO_PUBLISH');

    // 8. Python Trainer publishes video + quiz
    const pubRes = await ctx.api.post(`/api/trainer/videos/${videoId}/publish`).set(trainerPython.h).send({});
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.video.status).toBe('published');
    expect(pubRes.body.video.specialStatus).toBe('PUBLISHED_TO_STUDENTS');

    // 9. Assigned Python Student sees video & quiz; Java Student gets 403
    const stuAfter = await ctx.api.get(`/api/student/courses/${pythonCourseId}`).set(studentPython.h);
    expect(stuAfter.status).toBe(200);
    expect(stuAfter.body.videos).toHaveLength(1);
    expect(stuAfter.body.videos[0].title).toBe('Python Variables & Types');
    expect(stuAfter.body.videos[0].hasQuiz).toBe(true);

    const jvStuCourse = await ctx.api.get(`/api/student/courses/${pythonCourseId}`).set(studentJava.h);
    expect(jvStuCourse.status).toBe(403);
    const jvStuStream = await ctx.api.get(`/api/videos/${videoId}/stream`).set(studentJava.h);
    expect(jvStuStream.status).toBe(403);

    // 10. Dashboard reflects real DB stats
    const dashRes = await ctx.api.get('/api/special-upload/dashboard').set(sakthiAuth.h);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.stats.totalCourses).toBe(13);
    expect(dashRes.body.stats.totalUploaded).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.stats.publishedToStudents).toBeGreaterThanOrEqual(1);
  }, 60000);

  test('TC15: Failed upload, retry, and AWAITING_TRAINER_ASSIGNMENT -> AWAITING_TRAINER_REVIEW on trainer assignment', async () => {
    const fileBuf = fs.readFileSync(FIXTURE_MP4);
    const initRes = await ctx.api.post('/api/special-upload/videos/init').set(sakthiAuth.h).send({
      courseId: unassignedCourseId,
      title: 'Data Analytics Intro',
      chapterTitle: 'Module 1',
      durationSec: 90,
      originalName: 'lesson.mp4',
      contentType: 'video/mp4',
      fileSize: fileBuf.length,
    });
    expect(initRes.status).toBe(201);
    const { videoId } = initRes.body;

    // Mark failed
    const failRes = await ctx.api.post(`/api/special-upload/videos/${videoId}/fail`).set(sakthiAuth.h).send({ reason: 'Simulated network drop' });
    expect(failRes.status).toBe(200);
    expect(failRes.body.specialStatus).toBe('UPLOAD_FAILED');

    // Retry
    const retryRes = await ctx.api.post(`/api/special-upload/videos/${videoId}/retry`).set(sakthiAuth.h).send({
      fileSize: fileBuf.length,
      originalName: 'lesson.mp4',
      contentType: 'video/mp4',
    });
    expect(retryRes.status).toBe(200);
    if (retryRes.body.key) uploadedR2Keys.push(retryRes.body.key);

    if (retryRes.body.mode === 'single') {
      await fetch(retryRes.body.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: fileBuf });
      const comp = await ctx.api.post(`/api/special-upload/videos/${videoId}/complete`).set(sakthiAuth.h).send({ mode: 'single' });
      expect(comp.status).toBe(200);
      expect(comp.body.specialStatus).toBe('AWAITING_TRAINER_ASSIGNMENT');
    } else {
      const comp = await ctx.api.post(`/api/special-upload/videos/${videoId}/local-upload`).set(sakthiAuth.h).attach('video', FIXTURE_MP4);
      expect(comp.status).toBe(200);
      expect(comp.body.video.specialStatus).toBe('AWAITING_TRAINER_ASSIGNMENT');
    }

    // Admin assigns Python Trainer to Data Analytics -> video automatically moves to AWAITING_TRAINER_REVIEW
    const assignRes = await ctx.api.patch(`/api/admin/courses/${unassignedCourseId}`).set(ctx.adminAuth.h).send({
      title: 'Data Analytics',
      trainerIds: [trainerPython.id],
    });
    expect(assignRes.status).toBe(200);

    const updated = await Video.findById(videoId).lean();
    expect(updated.specialStatus).toBe('AWAITING_TRAINER_REVIEW');
    expect(String(updated.trainer)).toBe(trainerPython.id);
  }, 60000);
});
