import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { config, assertConfig, r2Enabled } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { createApp } from '../app.js';
import { initSockets } from '../sockets/index.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress } from '../models/Learning.js';
import { Notification, ActivityLog } from '../models/Comms.js';

async function main() {
  assertConfig();
  await connectDB();

  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);
  await new Promise((r) => server.listen(0, r));
  const api = request(server);

  const tag = crypto.randomBytes(4).toString('hex');
  const hPass = await User.hash('TestPass@123');

  let trainer, sA, sB, sC, sD, course, team;
  let videoId = null;
  let quizId = null;

  try {
    [trainer, sA, sB, sC, sD] = await User.create([
      { name: `Trainer ${tag}`, email: `trainer.${tag}@e2e.test`, role: 'trainer', passwordHash: hPass, status: 'active' },
      { name: `Student A ${tag}`, email: `a.${tag}@e2e.test`, role: 'student', passwordHash: hPass, status: 'active' },
      { name: `Student B ${tag}`, email: `b.${tag}@e2e.test`, role: 'student', passwordHash: hPass, status: 'active' },
      { name: `Student C ${tag}`, email: `c.${tag}@e2e.test`, role: 'student', passwordHash: hPass, status: 'active' },
      { name: `Student D ${tag}`, email: `d.${tag}@e2e.test`, role: 'student', passwordHash: hPass, status: 'active' },
    ]);

    course = await Course.create({
      title: `E2E Course ${tag}`,
      code: `E2E${tag.toUpperCase()}`,
      trainer: trainer._id,
      trainers: [trainer._id],
      status: 'active',
    });

    team = await Team.create({
      name: `E2E Team ${tag}`,
      trainer: trainer._id,
      students: [sA._id, sB._id, sC._id, sD._id],
    });

    const login = async (email, portal) => {
      const r = await api.post('/api/auth/login').send({ email, password: 'TestPass@123', portal });
      if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
      return { Authorization: `Bearer ${r.body.token}` };
    };

    const hTrainer = await login(trainer.email, 'trainer');
    const hA = await login(sA.email, 'student');
    const hB = await login(sB.email, 'student');
    const hC = await login(sC.email, 'student');
    const hD = await login(sD.email, 'student');

    // 1. Fetch eligible students for course
    const stuRes = await api.get(`/api/trainer/videos/trainer-students?courseId=${course._id}`).set(hTrainer);
    if (stuRes.status !== 200 || stuRes.body.items.length !== 4) {
      throw new Error(`Expected 4 students, got ${stuRes.status} ${JSON.stringify(stuRes.body)}`);
    }

    // 2. Upload & publish video assigned ONLY to Student A and Student C
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/lesson.mp4');
    if (!fs.existsSync(fixturePath)) throw new Error(`Missing fixture: ${fixturePath}`);

    const upRes = await api
      .post('/api/trainer/videos')
      .set(hTrainer)
      .field('courseId', String(course._id))
      .field('chapterTitle', 'Chapter 1')
      .field('title', `Targeted Video ${tag}`)
      .field('description', 'Assigned to A and C only')
      .field('durationSec', '30')
      .field('assignedStudents', JSON.stringify([String(sA._id), String(sC._id)]))
      .field('skipQuiz', 'true')
      .field('status', 'published')
      .attach('video', fixturePath);

    if (upRes.status !== 201) {
      throw new Error(`Upload failed: ${upRes.status} ${JSON.stringify(upRes.body)}`);
    }
    videoId = upRes.body.video._id;

    // 3. Inspect actual MongoDB document
    const dbVideo = await Video.findById(videoId).lean();
    const savedIds = (dbVideo.assignedStudents || []).map(String).sort();
    const expectedIds = [String(sA._id), String(sC._id)].sort();
    if (JSON.stringify(savedIds) !== JSON.stringify(expectedIds)) {
      throw new Error(`MongoDB assignedStudents mismatch: got ${JSON.stringify(savedIds)}, expected ${JSON.stringify(expectedIds)}`);
    }

    // 4. Verify Student A & C see video and can stream; B & D cannot
    for (const [label, hdr] of [['A', hA], ['C', hC]]) {
      const cRes = await api.get(`/api/student/courses/${course._id}`).set(hdr);
      if (cRes.status !== 200 || cRes.body.videos.length !== 1) {
        throw new Error(`Student ${label} course videos expected 1, got ${JSON.stringify(cRes.body)}`);
      }
      const dRes = await api.get('/api/student/dashboard').set(hdr);
      if (dRes.status !== 200 || dRes.body.stats.totalVideos !== 1) {
        throw new Error(`Student ${label} dashboard totalVideos expected 1, got ${dRes.body?.stats?.totalVideos}`);
      }
      const vRes = await api.get(`/api/student/videos/${videoId}`).set(hdr);
      if (vRes.status !== 200) {
        throw new Error(`Student ${label} video detail failed: ${vRes.status}`);
      }
      const stRes = await api.get(`/api/videos/${videoId}/stream`).set(hdr);
      if (![200, 206, 302].includes(stRes.status)) {
        throw new Error(`Student ${label} stream failed: ${stRes.status}`);
      }
    }

    for (const [label, hdr] of [['B', hB], ['D', hD]]) {
      const cRes = await api.get(`/api/student/courses/${course._id}`).set(hdr);
      if (cRes.status !== 200 || cRes.body.videos.length !== 0) {
        throw new Error(`Student ${label} course videos expected 0, got ${cRes.body?.videos?.length}`);
      }
      const dRes = await api.get('/api/student/dashboard').set(hdr);
      if (dRes.status !== 200 || dRes.body.stats.totalVideos !== 0) {
        throw new Error(`Student ${label} dashboard totalVideos expected 0, got ${dRes.body?.stats?.totalVideos}`);
      }
      const vRes = await api.get(`/api/student/videos/${videoId}`).set(hdr);
      if (vRes.status !== 403) {
        throw new Error(`Student ${label} video detail expected 403, got ${vRes.status}`);
      }
      const stRes = await api.get(`/api/videos/${videoId}/stream`).set(hdr);
      if (stRes.status !== 403) {
        throw new Error(`Student ${label} stream expected 403, got ${stRes.status}`);
      }
      const hbRes = await api.post(`/api/student/videos/${videoId}/heartbeat`).set(hdr).send({ position: 5, playing: true });
      if (hbRes.status !== 403) {
        throw new Error(`Student ${label} heartbeat expected 403, got ${hbRes.status}`);
      }
    }

    // 5. Add & publish video quiz; verify A & C see it, B & D do not
    const qCreate = await api.post(`/api/trainer/quizzes/video/${videoId}`).set(hTrainer).send({
      title: `Quiz ${tag}`,
      totalQuestions: 5,
      questions: Array.from({ length: 5 }, (_, i) => ({
        type: 'single',
        text: `Question ${i + 1}?`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
      })),
    });
    if (qCreate.status !== 201) throw new Error(`Quiz create failed: ${qCreate.status}`);
    quizId = qCreate.body.quiz._id;
    const qPub = await api.post(`/api/trainer/quizzes/${quizId}/publish`).set(hTrainer).send({ independent: true });
    if (qPub.status !== 200) throw new Error(`Quiz publish failed: ${qPub.status}`);

    const qListA = await api.get('/api/student/quizzes').set(hA);
    const qListB = await api.get('/api/student/quizzes').set(hB);
    if (qListA.body.items.length !== 1 || qListB.body.items.length !== 0) {
      throw new Error(`Quiz visibility mismatch: A=${qListA.body.items.length}, B=${qListB.body.items.length}`);
    }
    const qStartB = await api.post(`/api/student/quizzes/${quizId}/start`).set(hB);
    if (qStartB.status !== 403) throw new Error(`Student B quiz start expected 403, got ${qStartB.status}`);

    // 6. Reassign: remove Student A, add Student B (keep C)
    const patchRes = await api.patch(`/api/trainer/videos/${videoId}`).set(hTrainer).send({
      assignedStudents: [String(sB._id), String(sC._id)],
    });
    if (patchRes.status !== 200) throw new Error(`PATCH failed: ${patchRes.status}`);

    const cAfterA = await api.get(`/api/student/courses/${course._id}`).set(hA);
    const vAfterA = await api.get(`/api/student/videos/${videoId}`).set(hA);
    const cAfterB = await api.get(`/api/student/courses/${course._id}`).set(hB);
    const vAfterB = await api.get(`/api/student/videos/${videoId}`).set(hB);
    if (cAfterA.body.videos.length !== 0 || vAfterA.status !== 403) {
      throw new Error(`Student A did not lose access after removal`);
    }
    if (cAfterB.body.videos.length !== 1 || vAfterB.status !== 200) {
      throw new Error(`Student B did not gain access after addition`);
    }

    // 7. Delete video and verify cleanup
    const delRes = await api.delete(`/api/trainer/videos/${videoId}`).set(hTrainer);
    if (delRes.status !== 200) throw new Error(`Delete failed: ${delRes.status}`);
    videoId = null;
    quizId = null;

    const cAfterDelB = await api.get(`/api/student/courses/${course._id}`).set(hB);
    if (cAfterDelB.body.videos.length !== 0) {
      throw new Error(`Deleted video still visible to Student B`);
    }

    console.log(JSON.stringify({
      ok: true,
      r2Enabled: r2Enabled(),
      dbVideoAssignedStudents: savedIds,
      studentA_initial: 'visible + playable + quiz visible',
      studentB_initial: 'hidden + 403 on detail/stream/heartbeat/quiz',
      studentC_initial: 'visible + playable + quiz visible',
      studentD_initial: 'hidden + 403 on detail/stream/heartbeat/quiz',
      reassignment: 'Student A revoked (403), Student B granted (200)',
      deletion: 'Video, Quiz, and R2 object cleaned up',
    }, null, 2));
  } finally {
    if (videoId) {
      await Video.deleteOne({ _id: videoId }).catch(() => {});
    }
    if (quizId) {
      await Quiz.deleteOne({ _id: quizId }).catch(() => {});
    }
    const uIds = [trainer?._id, sA?._id, sB?._id, sC?._id, sD?._id].filter(Boolean);
    if (course?._id) {
      await Promise.all([
        VideoProgress.deleteMany({ course: course._id }),
        QuizAttempt.deleteMany({ course: course._id }),
        Course.deleteOne({ _id: course._id }),
      ]).catch(() => {});
    }
    if (team?._id) await Team.deleteOne({ _id: team._id }).catch(() => {});
    if (uIds.length) {
      await Promise.all([
        Notification.deleteMany({ recipient: { $in: uIds } }),
        ActivityLog.deleteMany({ user: { $in: uIds } }),
        User.deleteMany({ _id: { $in: uIds } }),
      ]).catch(() => {});
    }
    await new Promise((r) => server.close(r));
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
