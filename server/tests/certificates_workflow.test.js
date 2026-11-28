import path from 'path';
import { fileURLToPath } from 'url';
import { boot, createUser } from './helpers.js';
import { VideoProgress } from '../models/Learning.js';

const FIXTURE_MP4 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');

describe('Certificate approval, PDF generation, and verification workflow', () => {
  let ctx;
  let trainer;
  let student1;
  let student2;
  let course;
  let video;

  beforeAll(async () => {
    ctx = await boot('lms_test_certificates');
    trainer = await createUser(ctx, 'trainer', 1);
    student1 = await createUser(ctx, 'student', 1);
    student2 = await createUser(ctx, 'student', 2);

    const cRes = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
      title: 'Full Stack Development',
      code: 'FS101',
      trainerId: trainer.id,
    });
    course = cRes.body.course;

    await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
      name: 'Batch 1',
      trainerId: trainer.id,
      studentIds: [student1.id, student2.id],
    });

    const vRes = await ctx.api.post('/api/trainer/videos')
      .set(trainer.h)
      .field('courseId', course._id)
      .field('chapterTitle', 'Chapter 1')
      .field('title', 'Intro')
      .field('durationSec', '10')
      .attach('video', FIXTURE_MP4);
    video = vRes.body.video;

    await ctx.api.put(`/api/trainer/quizzes/video/${video._id}`).set(trainer.h).send({
      questions: Array.from({ length: 5 }, (_, i) => ({
        text: `Question ${i + 1} text?`,
        options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'],
        correctIndex: 0,
      })),
    });
    await ctx.api.post(`/api/trainer/videos/${video._id}/publish`).set(trainer.h);
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('prevents issuing to incomplete students, supports edit/send/resend/download/verify, and isolates student access', async () => {
    // Incomplete student cannot be issued
    const badIssue = await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({
      studentId: student1.id,
      courseId: course._id,
    });
    expect(badIssue.status).toBe(400);

    // Mark student1 video quiz passed
    await VideoProgress.create({
      student: student1.id,
      video: video._id,
      course: course._id,
      watchCompleted: true,
      passed: true,
      maxPosition: 10,
      bestScore: 5,
    });

    // Appears in eligible list as pending
    const elig = await ctx.api.get('/api/certificates/eligible').set(ctx.adminAuth.h);
    expect(elig.status).toBe(200);
    const rec = elig.body.items.find((r) => String(r.student?._id || r.student) === student1.id);
    expect(rec).toBeTruthy();
    expect(rec.status).toBe('pending');

    // Pending certificate is not yet valid on verify
    const verifyPending = await ctx.api.get(`/api/certificates/verify/${rec.number}`);
    expect(verifyPending.status).toBe(200);
    expect(verifyPending.body.valid).toBe(false);

    // Admin edits & approves details
    const editRes = await ctx.api.patch(`/api/certificates/${rec._id}`).set(ctx.adminAuth.h).send({
      studentName: 'Priya S.',
      courseName: 'Full Stack Development Pro',
      completionDate: '2026-11-27',
      approve: true,
    });
    expect(editRes.status).toBe(200);
    expect(editRes.body.certificate.status).toBe('approved');
    expect(editRes.body.certificate.studentName).toBe('Priya S.');

    // Trainer cannot issue
    const trainerTry = await ctx.api.post('/api/certificates/issue').set(trainer.h).send({
      studentId: student1.id,
      courseId: course._id,
    });
    expect(trainerTry.status).toBe(403);

    // Admin sends certificate
    const issueRes = await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({
      studentId: student1.id,
      courseId: course._id,
      studentName: 'Priya S.',
      courseName: 'Full Stack Development Pro',
      completionDate: '2026-11-27',
    });
    expect(issueRes.status).toBe(201);
    expect(issueRes.body.certificate.status).toBe('issued');
    expect(issueRes.body.certificate.hasFile).toBe(true);

    // Duplicate send without resend=true is blocked
    const dupRes = await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({
      studentId: student1.id,
      courseId: course._id,
    });
    expect(dupRes.status).toBe(409);

    // Resend increments version
    const resendRes = await ctx.api.post('/api/certificates/issue').set(ctx.adminAuth.h).send({
      studentId: student1.id,
      courseId: course._id,
      studentName: 'Priya S.',
      courseName: 'Full Stack Development Pro',
      resend: true,
    });
    expect(resendRes.status).toBe(201);
    expect(resendRes.body.certificate.version).toBe(2);

    // Student1 sees it in /mine and can download PDF
    const mine1 = await ctx.api.get('/api/certificates/mine').set(student1.h);
    expect(mine1.status).toBe(200);
    expect(mine1.body.items.length).toBe(1);

    const dl1 = await ctx.api.get(`/api/certificates/${rec._id}/download`).set(student1.h);
    expect(dl1.status).toBe(200);

    // Student2 cannot see or download student1's certificate
    const mine2 = await ctx.api.get('/api/certificates/mine').set(student2.h);
    expect(mine2.body.items.length).toBe(0);
    const dl2 = await ctx.api.get(`/api/certificates/${rec._id}/download`).set(student2.h);
    expect(dl2.status).toBe(404);

    // Verification succeeds for issued certificate
    const verifyOk = await ctx.api.get(`/api/certificates/verify/${rec.number}`);
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.valid).toBe(true);
    expect(verifyOk.body.studentName).toBe('Priya S.');
  });
});
