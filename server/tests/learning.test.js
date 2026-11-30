import path from 'path';
import { fileURLToPath } from 'url';
import { boot, createUser, emitAck, waitFor } from './helpers.js';
import { installGeminiMock } from './helpers.gemini.js';
import { drainQuizQueue } from '../services/quizJob.js';
import { __setFetch } from '../services/gemini.js';
import { Quiz, VideoProgress, QuizAttempt, StudyMaterial } from '../models/Learning.js';
import { User } from '../models/User.js';
import { signAccess } from '../middleware/auth.js';

const VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');
const PDF = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'notes.pdf');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ctx; let T; let S; let S2; let course; let log; const vids = [];

beforeAll(async () => {
  ctx = await boot('lms_t2');
  log = installGeminiMock();
  T = await createUser(ctx, 'trainer', 1);
  S = await createUser(ctx, 'student', 1);
  S2 = await createUser(ctx, 'student', 2); // unassigned student
  const c = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({ title: 'Solar Basics', code: 'sol101', description: 'Intro', trainerId: T.id });
  course = c.body.course;
  await ctx.api.post('/api/admin/teams').set(ctx.adminAuth.h).send({ name: 'Alpha', trainerId: T.id, studentIds: [S.id] });
});
afterAll(async () => { __setFetch(null); await ctx.close(); });

const upload = (h, over = {}) => {
  const r = ctx.api.post('/api/trainer/videos').set(h).field('courseId', over.courseId || course._id).field('chapterTitle', over.chapter || 'Chapter 1').field('title', over.title || 'Lesson').field('durationSec', over.duration ?? 4).field('description', 'About panels');
  if (over.transcript) r.field('transcript', over.transcript);
  return r.attach('video', VIDEO);
};

const uploadMaterial = (h, courseId = course._id) => ctx.api.post('/api/materials').set(h)
  .field('courseId', courseId)
  .field('title', 'Course notes')
  .field('description', 'Supplementary lesson notes')
  .attach('file', PDF);

describe('study material uploads and course identifiers', () => {
  test('assigned trainer uploads a PDF; assigned student can list and download it, but cannot upload', async () => {
    const r = await uploadMaterial(T.h);
    expect(r.status).toBe(201);
    const materialId = r.body.material._id;
    const stored = await StudyMaterial.findById(materialId);
    expect(String(stored.course)).toBe(String(course._id));
    expect(String(stored.trainer)).toBe(T.id);
    expect(String(stored.uploadedBy)).toBe(T.id);
    expect(stored.file.key).toBeTruthy();
    expect(stored.file.size).toBeGreaterThan(0);

    const list = await ctx.api.get(`/api/materials?course=${course._id}`).set(S.h);
    expect(list.status).toBe(200);
    expect(list.body.items.map((item) => item._id)).toContain(materialId);
    const download = await ctx.api.get(`/api/materials/${materialId}/file?t=${S.mediaToken}`).buffer(true);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toMatch(/application\/pdf/i);

    expect((await uploadMaterial(S.h)).status).toBe(403);
    await ctx.api.delete(`/api/materials/${materialId}`).set(T.h);
  });

  test('rejects a course name or malformed identifier with an actionable error', async () => {
    const r = await uploadMaterial(T.h, 'Fullstack');
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/invalid course id/i);
  });

  test('Sakthiganesh permission allows both upload types without team or course assignment', async () => {
    const user = await User.create({
      name: 'Sakthiganesh',
      email: 'sakthiganesh-upload@test.io',
      role: 'trainer',
      passwordHash: 'test-hash',
      canUploadWithoutTeam: true,
    });
    const auth = { Authorization: `Bearer ${signAccess(user)}` };
    expect((await ctx.api.get('/api/trainer/courses').set(auth)).body.items.map((c) => String(c._id))).toContain(String(course._id));

    const material = await uploadMaterial(auth);
    expect(material.status).toBe(201);
    const video = await upload(auth, { title: 'Special trainer lesson' });
    expect(video.status).toBe(201);
    const trainerMaterials = await ctx.api.get(`/api/materials?course=${course._id}`).set(auth);
    expect(trainerMaterials.body.items.map((item) => item._id)).toContain(material.body.material._id);
    const trainerVideos = await ctx.api.get(`/api/trainer/videos?course=${course._id}`).set(auth);
    expect(trainerVideos.body.items.map((item) => item._id)).toContain(video.body.video._id);
    await drainQuizQueue();
    const generated = await ctx.api.get(`/api/trainer/videos/${video.body.video._id}`).set(auth);
    expect(generated.body.video.quizStatus).toBe('ready');
    expect(generated.body.quiz.questions).toHaveLength(5);
    const quiz = await ctx.api.get(`/api/trainer/quizzes/${generated.body.quiz._id}`).set(auth);
    expect(quiz.status).toBe(200);
    const edited = await ctx.api.put(`/api/trainer/quizzes/${generated.body.quiz._id}`).set(auth)
      .send({ questions: generated.body.quiz.questions });
    expect(edited.status).toBe(200);
    expect((await ctx.api.post(`/api/trainer/videos/${video.body.video._id}/publish`).set(auth)).status).toBe(200);
    expect((await ctx.api.post(`/api/trainer/videos/${video.body.video._id}/unpublish`).set(auth)).status).toBe(200);

    await ctx.api.delete(`/api/materials/${material.body.material._id}`).set(auth);
    await ctx.api.delete(`/api/trainer/videos/${video.body.video._id}`).set(auth);
  });
});

describe('course assignment visibility', () => {
  test('trainer sees assigned course + students; student sees course; admin course assignment notifies', async () => {
    const tc = await ctx.api.get('/api/trainer/courses').set(T.h);
    expect(tc.body.items.map((c) => c.title)).toContain('Solar Basics');
    expect((await ctx.api.get('/api/trainer/students').set(T.h)).body.items.map((s) => s.email)).toEqual(['student1@test.io']);
    expect((await ctx.api.get('/api/student/courses').set(S.h)).body.items[0].title).toBe('Solar Basics');
    expect((await ctx.api.get('/api/student/courses').set(S2.h)).body.items).toHaveLength(0);
  });
  test('assigning another course reaches the trainer in real time', async () => {
    const sock = await ctx.connect(T.token);
    const evt = waitFor(sock, 'assignment:changed', (p) => p.type === 'course');
    const note = waitFor(sock, 'notification:new', (n) => n.type === 'course_assignment');
    await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({ title: 'Wind Energy', trainerId: T.id });
    await evt; await note;
    expect((await ctx.api.get('/api/trainer/courses').set(T.h)).body.items).toHaveLength(2);
  });
  test('trainer cannot upload to an unassigned course', async () => {
    const other = await ctx.api.post('/api/admin/courses').set(ctx.adminAuth.h).send({ title: 'Unassigned' });
    const r = await upload(T.h, { courseId: other.body.course._id });
    expect(r.status).toBe(403);
  });
});

describe('video upload + Gemini quiz generation (Files API)', () => {
  test('bulk upload creates separate videos each with its own 5-question quiz from the actual video', async () => {
    for (const n of [1, 2, 3]) {
      const r = await upload(T.h, { title: `Lesson ${n}`, chapter: n < 3 ? 'Chapter 1' : 'Chapter 2' });
      expect(r.status).toBe(201);
      expect(r.body.video.file.key).toBeUndefined(); // storage keys are not leaked to clients
      vids.push(r.body.video);
    }
    await drainQuizQueue();
    const list = await ctx.api.get(`/api/trainer/videos?course=${course._id}`).set(T.h);
    expect(list.body.items).toHaveLength(3);
    for (const v of list.body.items) { expect(v.quizStatus).toBe('ready'); expect(v.quizSource).toBe('video'); expect(v.quiz.questionCount).toBe(5); }
    const quizIds = new Set(list.body.items.map((v) => v.quiz._id));
    expect(quizIds.size).toBe(3);
    // The real file bytes went through the Files API and the generate call referenced the uploaded file.
    expect(log.uploads.filter((u) => u.phase === 'bytes')).toHaveLength(3);
    expect(log.uploads.find((u) => u.phase === 'bytes').bytes).toBeGreaterThan(40000);
    expect(log.generates).toHaveLength(3);
    expect(log.generates[0].body.contents[0].parts[0].file_data.file_uri).toBe('https://gen.mock/files/abc123');
    expect(log.generates[0].body.generationConfig.responseMimeType).toBe('application/json');
    expect(log.deletes.length).toBe(3);
  });

  test('transcript fallback when video analysis fails; failure with no transcript is reported', async () => {
    installGeminiMock({ failModel: true });
    const bad = await upload(T.h, { title: 'No transcript', chapter: 'Chapter 3' });
    await drainQuizQueue();
    const v1 = await ctx.api.get(`/api/trainer/videos/${bad.body.video._id}`).set(T.h);
    expect(v1.body.video.quizStatus).toBe('failed');
    expect(v1.body.video.quizError).toMatch(/transcript/i);
    const regen = await ctx.api.post(`/api/trainer/videos/${bad.body.video._id}/regenerate`).set(T.h).send({ transcript: 'Solar panels convert sunlight into electricity using photovoltaic cells. '.repeat(5) });
    expect(regen.status).toBe(200);
    await drainQuizQueue();
    const v2 = await ctx.api.get(`/api/trainer/videos/${bad.body.video._id}`).set(T.h);
    expect(v2.body.video.quizStatus).toBe('ready');
    expect(v2.body.video.quizSource).toBe('transcript');
    expect(v2.body.quiz.questions).toHaveLength(5);
    await ctx.api.delete(`/api/trainer/videos/${bad.body.video._id}`).set(T.h);
    log = installGeminiMock();
  });

  test('quiz review: edit/delete question, publish blocked until exactly 5 valid questions', async () => {
    const q = (await ctx.api.get(`/api/trainer/videos/${vids[0]._id}`).set(T.h)).body.quiz;
    const four = q.questions.slice(0, 4).map(({ text, options, correctIndex, explanation }) => ({ text, options, correctIndex, explanation }));
    expect((await ctx.api.put(`/api/trainer/quizzes/${q._id}`).set(T.h).send({ questions: four })).status).toBe(200);
    expect((await ctx.api.post(`/api/trainer/videos/${vids[0]._id}/publish`).set(T.h)).status).toBe(409);
    const dupOpts = [...four, { text: 'Bad question here', options: ['x', 'x', 'y', 'z'], correctIndex: 0 }];
    expect((await ctx.api.put(`/api/trainer/quizzes/${q._id}`).set(T.h).send({ questions: dupOpts })).status).toBe(400);
    const fifth = { text: 'Which device converts sunlight into electricity?', options: ['Photovoltaic cell', 'Transformer', 'Capacitor', 'Resistor'], correctIndex: 0, explanation: 'PV cells do this.' };
    expect((await ctx.api.put(`/api/trainer/quizzes/${q._id}`).set(T.h).send({ questions: [...four, fifth] })).status).toBe(200);
  });
});

describe('publication, locking and the 4/5 gate', () => {
  test('students only see published videos; publishing notifies them live', async () => {
    expect((await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h)).body.totalVideos).toBe(0);
    const ss = await ctx.connect(S.token);
    const evt = waitFor(ss, 'video:published');
    const note = waitFor(ss, 'notification:new', (n) => n.type === 'video_published');
    for (const v of vids) expect((await ctx.api.post(`/api/trainer/videos/${v._id}/publish`).set(T.h)).status).toBe(200);
    await evt; await note;
    const st = (await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h)).body;
    expect(st.totalVideos).toBe(3);
    expect(st.videos.map((v) => v.locked)).toEqual([false, true, true]);
    expect(st.totalChapters).toBe(2);
  });

  test('unassigned student has no access at all', async () => {
    expect((await ctx.api.get(`/api/student/courses/${course._id}`).set(S2.h)).status).toBe(403);
    expect((await ctx.api.get(`/api/student/videos/${vids[0]._id}`).set(S2.h)).status).toBe(403);
    expect((await ctx.api.get(`/api/videos/${vids[0]._id}/stream`).set(S2.h)).status).toBe(403);
  });

  test('locked video cannot be fetched, streamed, tracked or quizzed by URL/API tampering', async () => {
    expect((await ctx.api.get(`/api/student/videos/${vids[1]._id}`).set(S.h)).body.code).toBe('VIDEO_LOCKED');
    expect((await ctx.api.get(`/api/videos/${vids[1]._id}/stream`).set(S.h)).status).toBe(403);
    expect((await ctx.api.get(`/api/videos/${vids[1]._id}/stream?t=${S.mediaToken}`)).status).toBe(403);
    expect((await ctx.api.post(`/api/student/videos/${vids[1]._id}/heartbeat`).set(S.h).send({ position: 3, playing: true })).status).toBe(403);
    const q2 = await Quiz.findOne({ video: vids[1]._id });
    expect((await ctx.api.post(`/api/student/quizzes/${q2._id}/start`).set(S.h)).status).toBe(403);
  });

  test('streaming the unlocked video works with Range support (media token) and unauthenticated access is refused', async () => {
    expect((await ctx.api.get(`/api/videos/${vids[0]._id}/stream`)).status).toBe(401);
    const full = await ctx.api.get(`/api/videos/${vids[0]._id}/stream?t=${S.mediaToken}`).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(full.status).toBe(200);
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.body.length).toBeGreaterThan(40000);
    const part = await ctx.api.get(`/api/videos/${vids[0]._id}/stream?t=${S.mediaToken}`).set('Range', 'bytes=0-99').buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(part.status).toBe(206);
    expect(part.body.length).toBe(100);
    // a media token cannot be used for writes or as an API bearer
    expect((await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).query({ t: S.mediaToken }).send({ position: 1, playing: true })).status).toBe(401);
  });

  test('quiz cannot be started before the video is watched; forged seek-to-end does not count', async () => {
    const q1 = await Quiz.findOne({ video: vids[0]._id });
    const early = await ctx.api.post(`/api/student/quizzes/${q1._id}/start`).set(S.h);
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('WATCH_REQUIRED');
    const jump = await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).set(S.h).send({ position: 4, playing: true });
    expect(jump.body.watchCompleted).toBe(false);
    expect(jump.body.maxPosition).toBeLessThanOrEqual(1.5);
    const flood = await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).set(S.h).send({ position: 4, playing: true });
    expect(flood.body.watchCompleted).toBe(false);
    const paused = await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).set(S.h).send({ position: 4, playing: false });
    expect(paused.body.watchCompleted).toBe(false);
  });

  test('real playback over time completes the watch requirement and resumes from last position', async () => {
    await sleep(1700);
    const a = await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).set(S.h).send({ position: 3, playing: true });
    expect(a.body.maxPosition).toBeGreaterThan(2.5);
    await sleep(1700);
    const b = await ctx.api.post(`/api/student/videos/${vids[0]._id}/heartbeat`).set(S.h).send({ position: 4, playing: true });
    expect(b.body.watchCompleted).toBe(true);
    const info = await ctx.api.get(`/api/student/videos/${vids[0]._id}`).set(S.h);
    expect(info.body.progress.watchCompleted).toBe(true);
    expect(info.body.progress.lastPosition).toBeGreaterThan(3);
  });

  let attempt1;
  test('quiz start never exposes answers; options are shuffled per attempt', async () => {
    const q1 = await Quiz.findOne({ video: vids[0]._id });
    const r = await ctx.api.post(`/api/student/quizzes/${q1._id}/start`).set(S.h);
    expect(r.status).toBe(200);
    expect(r.body.questions).toHaveLength(5);
    expect(JSON.stringify(r.body)).not.toMatch(/correctIndex|explanation|correct/i);
    attempt1 = r.body;
    // same in-progress attempt is returned (no re-roll to hunt for a good layout)
    const again = await ctx.api.post(`/api/student/quizzes/${q1._id}/start`).set(S.h);
    expect(again.body.attemptId).toBe(attempt1.attemptId);
    expect(JSON.stringify(again.body.questions)).toBe(JSON.stringify(attempt1.questions));
  });

  const answerFor = async (att, quizDoc, wrongCount) => {
    // Student-side mapping: find displayed position of the correct option by text, using the DB only to *simulate a knowledgeable student*.
    return att.questions.map((q, i) => {
      const orig = quizDoc.questions.id(q._id);
      const correctPos = q.options.indexOf(orig.options[orig.correctIndex]);
      const wrongPos = [0, 1, 2, 3].find((p) => p !== correctPos);
      return { questionId: q._id, selectedPosition: i < wrongCount ? wrongPos : correctPos };
    });
  };

  test('submission requires all 5 answers; 3/5 fails and does not unlock; retry gives a different layout', async () => {
    const quiz = await Quiz.findOne({ video: vids[0]._id });
    const partial = await ctx.api.post(`/api/student/attempts/${attempt1.attemptId}/submit`).set(S.h).send({ answers: (await answerFor(attempt1, quiz, 0)).slice(0, 4) });
    expect(partial.status).toBe(400);
    const fail = await ctx.api.post(`/api/student/attempts/${attempt1.attemptId}/submit`).set(S.h).send({ answers: await answerFor(attempt1, quiz, 2) });
    expect(fail.status).toBe(200);
    expect(fail.body.passed).toBe(false);
    expect(fail.body.result.correct).toBe(3);
    expect(fail.body.result.marks).toBe(3);
    expect(fail.body.unlockedNext).toBeNull();
    expect(fail.body.result.review[0].explanation).toBeTruthy(); // explanations only after submission
    expect((await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h)).body.videos[1].locked).toBe(true);
    expect((await ctx.api.post(`/api/student/attempts/${attempt1.attemptId}/submit`).set(S.h).send({ answers: await answerFor(attempt1, quiz, 0) })).status).toBe(409);

    const r2 = await ctx.api.post(`/api/student/quizzes/${quiz._id}/start`).set(S.h);
    expect(r2.body.attemptNo).toBe(2);
    expect(r2.body.attemptId).not.toBe(attempt1.attemptId);
    // correct answer never sits in the same slot as in the previous attempt, for every question
    const prev = await QuizAttempt.findById(attempt1.attemptId);
    const cur = await QuizAttempt.findById(r2.body.attemptId);
    prev.layout.forEach((l, i) => {
      const q = quiz.questions.id(l.question);
      expect(cur.layout[i].optionOrder.indexOf(q.correctIndex)).not.toBe(l.optionOrder.indexOf(q.correctIndex));
    });
    ctx.attempt2 = r2.body;
  });

  test('4/5 passes and unlocks the next video; trainer + admin see it live', async () => {
    const quiz = await Quiz.findOne({ video: vids[0]._id });
    const ts = await ctx.connect(T.token);
    const evt = waitFor(ts, 'quiz:submitted');
    const as = await ctx.connect(ctx.adminAuth.token);
    const aevt = waitFor(as, 'quiz:submitted');
    const ok = await ctx.api.post(`/api/student/attempts/${ctx.attempt2.attemptId}/submit`).set(S.h).send({ answers: await answerFor(ctx.attempt2, quiz, 1) });
    expect(ok.body.passed).toBe(true);
    expect(ok.body.result.marks).toBe(4);
    expect(ok.body.unlockedNext.title).toBe('Lesson 2');
    const e = await evt; expect(e.passed).toBe(true);
    await aevt;
    const st = (await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h)).body;
    expect(st.videos.map((v) => v.locked)).toEqual([false, false, true]);
    expect(st.videos[0].passed).toBe(true);
    expect(st.completedVideos).toBe(1);
    // previously unlocked video remains accessible
    expect((await ctx.api.get(`/api/student/videos/${vids[0]._id}`).set(S.h)).status).toBe(200);
    // already passed: cannot start again
    expect((await ctx.api.post(`/api/student/quizzes/${quiz._id}/start`).set(S.h)).status).toBe(409);
    // video 3 is still locked
    expect((await ctx.api.get(`/api/student/videos/${vids[2]._id}`).set(S.h)).status).toBe(403);
  });

  test('student cannot read or submit someone else\'s attempt', async () => {
    expect((await ctx.api.get(`/api/student/attempts/${ctx.attempt2.attemptId}`).set(S2.h)).status).toBe(404);
    expect((await ctx.api.post(`/api/student/attempts/${ctx.attempt2.attemptId}/submit`).set(S2.h).send({ answers: [] })).status).toBe(404);
  });

  test('trainer sees updated progress and marks; other trainers cannot see this student', async () => {
    const d = await ctx.api.get(`/api/trainer/students/${S.id}`).set(T.h);
    expect(d.status).toBe(200);
    const c = d.body.progress.courses.find((x) => x.title === 'Solar Basics');
    expect(c.completedVideos).toBe(1);
    expect(c.videoQuizObtained).toBe(4);
    expect(c.videos[0].attempts).toHaveLength(2);
    const T2 = await createUser(ctx, 'trainer', 2);
    expect((await ctx.api.get(`/api/trainer/students/${S.id}`).set(T2.h)).status).toBe(403);
    expect((await ctx.api.patch(`/api/trainer/videos/${vids[0]._id}`).set(T2.h).send({ title: 'hijack' })).status).toBe(403);
    expect((await ctx.api.get(`/api/trainer/quizzes/${(await Quiz.findOne({ video: vids[0]._id }))._id}`).set(T2.h)).status).toBe(403);
  });

  test('unpublishing a video removes it from the student sequence', async () => {
    await ctx.api.post(`/api/trainer/videos/${vids[2]._id}/unpublish`).set(T.h);
    expect((await ctx.api.get(`/api/student/courses/${course._id}`).set(S.h)).body.totalVideos).toBe(2);
    await ctx.api.post(`/api/trainer/videos/${vids[2]._id}/publish`).set(T.h);
  });
});

describe('weekly quizzes', () => {
  let wq;
  test('Gemini generation returns reviewable questions; creating + publishing weekly quiz', async () => {
    const g = await ctx.api.post('/api/trainer/quizzes/generate').set(T.h).send({ courseId: course._id, topic: 'Panels and inverters', count: 6, videoIds: [vids[0]._id] });
    expect(g.status).toBe(200);
    expect(g.body.questions).toHaveLength(6);
    const bad = await ctx.api.post('/api/trainer/quizzes/weekly').set(T.h).send({ courseId: course._id, title: 'Week 1', week: 1, durationMin: 20, maxMarks: 10, passMarks: 12, questions: g.body.questions });
    expect(bad.status).toBe(400);
    const r = await ctx.api.post('/api/trainer/quizzes/weekly').set(T.h).send({ courseId: course._id, title: 'Week 1 Quiz', week: 1, durationMin: 20, maxMarks: 12, passMarks: 6, maxAttempts: 1, questions: g.body.questions });
    expect(r.status).toBe(201);
    wq = r.body.quiz;
    const ss = await ctx.connect(S.token);
    const note = waitFor(ss, 'notification:new', (n) => n.type === 'quiz_published');
    expect((await ctx.api.post(`/api/trainer/quizzes/${wq._id}/publish`).set(T.h)).status).toBe(200);
    await note;
  });
  test('student takes weekly quiz: proportional marks, single attempt, outside window blocked', async () => {
    const list = await ctx.api.get('/api/student/quizzes').set(S.h);
    const w = list.body.items.find((q) => q.kind === 'weekly');
    expect(w.status).toBe('available');
    const quizDoc = await Quiz.findById(wq._id);
    const att = (await ctx.api.post(`/api/student/quizzes/${wq._id}/start`).set(S.h)).body;
    const answers = att.questions.slice(0, 4).map((q) => { const o = quizDoc.questions.id(q._id); return { questionId: q._id, selectedPosition: q.options.indexOf(o.options[o.correctIndex]) }; });
    const sub = await ctx.api.post(`/api/student/attempts/${att.attemptId}/submit`).set(S.h).send({ answers });
    expect(sub.body.result.attempted).toBe(4);
    expect(sub.body.result.correct).toBe(4);
    expect(sub.body.result.marks).toBe(8); // 4/6 * 12
    expect(sub.body.result.passed).toBe(true);
    expect((await ctx.api.post(`/api/student/quizzes/${wq._id}/start`).set(S.h)).status).toBe(403);
    const closed = await ctx.api.post('/api/trainer/quizzes/weekly').set(T.h).send({ courseId: course._id, title: 'Future', week: 2, durationMin: 10, maxMarks: 5, passMarks: 2, questions: [{ text: 'What is 2 + 2 in base ten?', options: ['3', '4', '5', '6'], correctIndex: 1 }], availableFrom: new Date(Date.now() + 86400000) });
    await ctx.api.post(`/api/trainer/quizzes/${closed.body.quiz._id}/publish`).set(T.h);
    expect((await ctx.api.post(`/api/student/quizzes/${closed.body.quiz._id}/start`).set(S.h)).status).toBe(403);
  });
});
