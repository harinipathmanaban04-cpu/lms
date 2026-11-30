import path from 'path';
import { fileURLToPath } from 'url';
import { boot, createUser } from './helpers.js';
import { installGeminiMock } from './helpers.gemini.js';
import { __setFetch } from '../services/gemini.js';
import { Quiz, Video } from '../models/Learning.js';

const VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');

let ctx;
let T;
let S;
let course;

beforeAll(async () => {
  ctx = await boot('lms_indep_vq');
  installGeminiMock();
  T = await createUser(ctx, 'trainer', 1);
  S = await createUser(ctx, 'student', 1);
  const c = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({
    title: 'Independent Modules',
    code: 'IND101',
    description: 'Course for independent video and quiz tests',
    trainerId: T.id,
  });
  course = c.body.course;
  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({
    name: 'IndepTeam',
    trainerId: T.id,
    studentIds: [S.id],
  });
});

afterAll(async () => {
  __setFetch(null);
  await ctx.close();
});

describe('Independent Video & Quiz Upload Workflows', () => {
  let standaloneVideoId;
  let secondVideoId;
  let standaloneQuizId;

  test('1 & 7. Upload and save/publish a video independently without a quiz', async () => {
    const up = await ctx.api.post('/api/trainer/videos').set(T.h)
      .field('courseId', course._id)
      .field('chapterTitle', 'Chapter 1')
      .field('title', 'Standalone Lesson 1')
      .field('durationSec', 4)
      .field('skipQuiz', 'true')
      .field('status', 'draft')
      .attach('video', VIDEO);

    expect(up.status).toBe(201);
    expect(up.body.video.quizStatus).toBe('none');
    expect(up.body.video.status).toBe('draft');
    standaloneVideoId = up.body.video._id;

    // No quiz created
    const attachedQuiz = await Quiz.findOne({ video: standaloneVideoId });
    expect(attachedQuiz).toBeNull();

    // Publish video without a quiz
    const pub = await ctx.api.post(`/api/trainer/videos/${standaloneVideoId}/publish`).set(T.h);
    expect(pub.status).toBe(200);
    expect(pub.body.video.status).toBe('published');
  });

  test('2 & 3. Create and publish a manual quiz without a video (MCQ, True/False, Multiple Choice)', async () => {
    const res = await ctx.api.post('/api/trainer/quizzes/weekly').set(T.h).send({
      courseId: course._id,
      title: 'Manual Mixed Quiz',
      chapterTitle: 'Chapter 1',
      description: 'Answer all questions',
      durationMin: 15,
      maxMarks: 4,
      passMarks: 2,
      maxAttempts: 2,
      questions: [
        {
          type: 'single',
          text: 'What is 2 + 2?',
          options: ['3', '4', '5', '6'],
          correctIndex: 1,
          marks: 1,
          negativeMarks: 0,
          difficulty: 'easy',
        },
        {
          type: 'boolean',
          text: 'Node.js runs JavaScript outside the browser.',
          options: ['True', 'False'],
          correctIndex: 0,
          marks: 1,
          negativeMarks: 0,
          difficulty: 'easy',
        },
        {
          type: 'multiple',
          text: 'Select all prime numbers.',
          options: ['2', '3', '4', '6'],
          correctIndices: [0, 1],
          marks: 2,
          negativeMarks: 0.5,
          difficulty: 'medium',
        },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.quiz.status).toBe('draft');
    expect(res.body.quiz.video).toBeNull();
    standaloneQuizId = res.body.quiz._id;

    const pub = await ctx.api.post(`/api/trainer/quizzes/${standaloneQuizId}/publish`).set(T.h);
    expect(pub.status).toBe(200);
    expect(pub.body.quiz.status).toBe('published');
  });

  test('4 & 5. Generate quiz via Gemini from uploaded video and from manual transcript', async () => {
    const fromVideo = await ctx.api.post('/api/trainer/quizzes/generate').set(T.h).send({
      courseId: course._id,
      videoIds: [standaloneVideoId],
      count: 5,
    });
    expect(fromVideo.status).toBe(200);
    expect(fromVideo.body.questions).toHaveLength(5);

    const fromTranscript = await ctx.api.post('/api/trainer/quizzes/generate').set(T.h).send({
      courseId: course._id,
      transcript: 'Photovoltaic cells convert sunlight directly into electrical energy using semiconductor junctions. '.repeat(3),
      count: 5,
    });
    expect(fromTranscript.status).toBe(200);
    expect(fromTranscript.body.questions).toHaveLength(5);
  });

  test('6. Associate an existing quiz with an existing video', async () => {
    const assoc = await ctx.api.patch(`/api/trainer/quizzes/${standaloneQuizId}/associate`).set(T.h).send({
      videoId: standaloneVideoId,
    });
    expect(assoc.status).toBe(200);
    expect(String(assoc.body.quiz.video._id)).toBe(String(standaloneVideoId));

    // Unlink cleanly
    const unlink = await ctx.api.patch(`/api/trainer/quizzes/${standaloneQuizId}/associate`).set(T.h).send({
      videoId: null,
    });
    expect(unlink.status).toBe(200);
    expect(unlink.body.quiz.video).toBeNull();
  });

  test('9 & 10. Student watches standalone video (unlocks next video) and takes standalone quiz independently', async () => {
    // Upload & publish a second standalone video
    const up2 = await ctx.api.post('/api/trainer/videos').set(T.h)
      .field('courseId', course._id)
      .field('chapterTitle', 'Chapter 2')
      .field('title', 'Standalone Lesson 2')
      .field('durationSec', 4)
      .field('skipQuiz', 'true')
      .field('status', 'published')
      .attach('video', VIDEO);
    expect(up2.status).toBe(201);
    secondVideoId = up2.body.video._id;

    // Before watching lesson 1, lesson 2 is locked
    const st1 = await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h);
    expect(st1.body.videos.map((v) => v.locked)).toEqual([false, true]);

    // Watch lesson 1 to completion (no quiz required)
    await ctx.api.post(`/api/student/videos/${standaloneVideoId}/heartbeat`).set(S.h).send({ position: 4, playing: true });
    const st2 = await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h);
    expect(st2.body.videos[0].watchCompleted).toBe(true);
    expect(st2.body.videos[1].locked).toBe(false);

    // Student lists and takes standalone quiz (even without a video)
    const sq = await ctx.api.get('/api/student/quizzes').set(S.h);
    expect(sq.body.items.map((q) => q._id)).toContain(standaloneQuizId);

    const start = await ctx.api.post(`/api/student/quizzes/${standaloneQuizId}/start`).set(S.h);
    expect(start.status).toBe(200);
    expect(start.body.questions).toHaveLength(3);

    const answers = start.body.questions.map((q) => {
      if (q.type === 'multiple') {
        const p0 = q.options.indexOf('2');
        const p1 = q.options.indexOf('3');
        return { questionId: q._id, selectedPosition: null, selectedPositions: [p0, p1] };
      }
      if (q.type === 'boolean') {
        return { questionId: q._id, selectedPosition: q.options.indexOf('True'), selectedPositions: [] };
      }
      return { questionId: q._id, selectedPosition: q.options.indexOf('4'), selectedPositions: [] };
    });

    const sub = await ctx.api.post(`/api/student/attempts/${start.body.attemptId}/submit`).set(S.h).send({ answers });
    expect(sub.status).toBe(200);
    expect(sub.body.result.passed).toBe(true);
    expect(sub.body.result.marks).toBe(4);
  });

  test('8. Edit and delete videos and quizzes independently without breaking the other', async () => {
    // Re-associate quiz to video 2, then delete video 2 -> quiz must survive unlinked!
    await ctx.api.patch(`/api/trainer/quizzes/${standaloneQuizId}/associate`).set(T.h).send({ videoId: secondVideoId });
    const delV = await ctx.api.delete(`/api/trainer/videos/${secondVideoId}`).set(T.h);
    expect(delV.status).toBe(200);
    expect(await Video.findById(secondVideoId)).toBeNull();
    const survivingQuiz = await Quiz.findById(standaloneQuizId);
    expect(survivingQuiz).not.toBeNull();
    expect(survivingQuiz.video).toBeNull();

    // Delete quiz independently -> video 1 still exists
    const delQ = await ctx.api.delete(`/api/trainer/quizzes/${standaloneQuizId}`).set(T.h);
    expect(delQ.status).toBe(200);
    expect(await Quiz.findById(standaloneQuizId)).toBeNull();
    expect(await Video.findById(standaloneVideoId)).not.toBeNull();
  });
});
