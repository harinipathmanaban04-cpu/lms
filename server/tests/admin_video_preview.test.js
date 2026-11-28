import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { boot, createUser } from './helpers.js';
import { Video, VideoProgress } from '../models/Learning.js';
import { PRIVATE_DIR } from '../services/storage.js';

const FIXTURE_MP4 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');

describe('Admin video preview & streaming', () => {
  let ctx;
  let trainer;
  let student;
  let course;
  let draftVideo;
  let publishedVideo;

  beforeAll(async () => {
    ctx = await boot('lms_test_admin_preview');
    trainer = await createUser(ctx, 'trainer', 1);
    student = await createUser(ctx, 'student', 1);

    const cRes = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
      title: 'Full Stack Development',
      code: 'FS101',
      trainerId: trainer.id,
    });
    expect(cRes.status).toBe(201);
    course = cRes.body.course;

    await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
      name: 'Cohort Alpha',
      trainerId: trainer.id,
      studentIds: [student.id],
    });

    const uploadOne = async (title, chapterTitle) => {
      const r = await ctx.api.post('/api/trainer/videos')
        .set(trainer.h)
        .field('courseId', course._id)
        .field('chapterTitle', chapterTitle)
        .field('title', title)
        .field('durationSec', '15')
        .attach('video', FIXTURE_MP4);
      expect(r.status).toBe(201);
      return r.body.video;
    };

    draftVideo = await uploadOne('Draft Lesson Video', 'Chapter 1');
    publishedVideo = await uploadOne('Published Lesson Video', 'Chapter 2');
    await Video.findByIdAndUpdate(publishedVideo._id, { status: 'published', publishedAt: new Date() });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('returns streamUrl in admin videos list', async () => {
    const r = await ctx.api.get('/api/admin/videos').set(ctx.adminAuth.h);
    expect(r.status).toBe(200);
    const found = r.body.items.find((v) => String(v._id) === String(draftVideo._id));
    expect(found).toBeTruthy();
    expect(found.streamUrl).toBe(`/api/videos/${draftVideo._id}/stream`);
  });

  it('allows admin to preview both draft and published videos with range support without affecting status or student progress', async () => {
    for (const vid of [draftVideo, publishedVideo]) {
      const prev = await ctx.api.get(`/api/admin/videos/${vid._id}/preview`).set(ctx.adminAuth.h);
      expect(prev.status).toBe(200);
      expect(prev.body.streamUrl).toBe(`/api/videos/${vid._id}/stream`);
      expect(prev.body.mediaToken).toBeTruthy();
      expect(prev.body.video.title).toBe(vid.title);
      expect(prev.body.video.course?.title).toBe('Full Stack Development');
      expect(prev.body.video.trainer?.name).toBe('trainer 1');

      const fullStream = await ctx.api.get(`${prev.body.streamUrl}?t=${encodeURIComponent(prev.body.mediaToken)}`);
      expect(fullStream.status).toBe(200);
      expect(fullStream.headers['accept-ranges']).toBe('bytes');

      const rangeStream = await ctx.api
        .get(`${prev.body.streamUrl}?t=${encodeURIComponent(prev.body.mediaToken)}`)
        .set('Range', 'bytes=0-15');
      expect(rangeStream.status).toBe(206);
      expect(rangeStream.headers['content-range']).toMatch(/^bytes 0-15\/\d+$/);
    }

    const draftAfter = await Video.findById(draftVideo._id);
    const pubAfter = await Video.findById(publishedVideo._id);
    expect(draftAfter.status).toBe('draft');
    expect(pubAfter.status).toBe('published');

    const progressCount = await VideoProgress.countDocuments({ video: { $in: [draftVideo._id, publishedVideo._id] } });
    expect(progressCount).toBe(0);
  });

  it('blocks unauthorized users from admin preview endpoint', async () => {
    const unauth = await ctx.api.get(`/api/admin/videos/${publishedVideo._id}/preview`);
    expect(unauth.status).toBe(401);

    const asTrainer = await ctx.api.get(`/api/admin/videos/${publishedVideo._id}/preview`).set(trainer.h);
    expect(asTrainer.status).toBe(403);

    const asStudent = await ctx.api.get(`/api/admin/videos/${publishedVideo._id}/preview`).set(student.h);
    expect(asStudent.status).toBe(403);
  });

  it('returns clear 404 when video file is missing or deleted from storage', async () => {
    const dbVid = await Video.findById(draftVideo._id);
    const storedPath = path.join(PRIVATE_DIR, path.basename(dbVid.file.key));
    await fs.promises.unlink(storedPath);

    const missingFile = await ctx.api.get(`/api/admin/videos/${draftVideo._id}/preview`).set(ctx.adminAuth.h);
    expect(missingFile.status).toBe(404);
    expect(missingFile.body.message).toMatch(/could not be found in storage/i);

    await Video.findByIdAndUpdate(draftVideo._id, { $unset: { 'file.key': 1 } });
    const missingKey = await ctx.api.get(`/api/admin/videos/${draftVideo._id}/preview`).set(ctx.adminAuth.h);
    expect(missingKey.status).toBe(404);
    expect(missingKey.body.message).toMatch(/missing/i);
  });
});
