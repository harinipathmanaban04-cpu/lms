import { Router } from 'express';
import { z } from 'zod';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { Quiz, QuizAttempt, Video } from '../models/Learning.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, uniqIds } from '../utils/http.js';
import { assertTrainerOwnsCourse, studentIdsOfCourse } from '../services/access.js';
import { generateQuizFromMaterial, prepareWeeklyMaterial } from '../services/gemini.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUsers } from '../services/realtime.js';
import { questionSchema, publishVideoQuiz, unpublishVideoQuiz } from './videos.js';

const router = Router();
router.use(authenticate, requireRole('trainer'));

const dateOpt = z.coerce.date().nullable().optional();
const weeklyBody = z.object({
  courseId: z.string(),
  title: z.string().trim().min(2, 'Quiz title is required').max(200),
  description: z.string().max(5000).optional().default(''),
  chapterTitle: z.string().max(200).optional().default(''),
  week: z.coerce.number().int().min(1).max(60).optional().default(1),
  // AUDIT FIX: Validate weekly quiz questions using questionSchema instead of z.any()
  questions: z.array(questionSchema).max(100).default([]),
  durationMin: z.coerce.number().int().min(1).max(600),
  maxMarks: z.coerce.number().positive().max(1000),
  passMarks: z.coerce.number().min(0),
  maxAttempts: z.coerce.number().int().min(1).max(10).default(1),
  targetType: z.enum(['all', 'students']).optional().default('all'),
  assignedStudentIds: z.array(z.string()).optional().default([]),
  randomizeQuestions: z.boolean().optional().default(false),
  displayResultsImmediate: z.boolean().optional().default(true),
  availableFrom: dateOpt,
  availableTo: dateOpt,
  source: z.enum(['manual', 'gemini-text']).optional().default('manual'),
}).refine((d) => d.passMarks <= d.maxMarks, { path: ['passMarks'], message: 'Pass marks cannot exceed maximum marks' })
  .refine((d) => !d.availableFrom || !d.availableTo || d.availableTo > d.availableFrom, { path: ['availableTo'], message: 'Closing date must be after the opening date' });

async function ownQuiz(req) {
  const q = await Quiz.findById(mustId(req.params.id));
  if (!q) throw new ApiError(404, 'Quiz not found');
  await assertTrainerOwnsCourse(req.user._id, q.course);
  return q;
}

router.get('/', asyncHandler(async (req, res) => {
  const myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
  const filter = { course: { $in: myCourseIds } };
  // AUDIT FIX: Validate enum query params to prevent MongoDB query operator injection
  if (['video', 'weekly'].includes(req.query.kind)) filter.kind = String(req.query.kind);
  if (req.query.course) {
    const cid = mustId(req.query.course);
    await assertTrainerOwnsCourse(req.user._id, cid);
    filter.course = cid;
  }
  if (['draft', 'published'].includes(req.query.status)) filter.status = String(req.query.status);
  const quizzes = await Quiz.find(filter).populate('course', 'title').populate('video', 'title chapterTitle').sort({ createdAt: -1 }).lean();
  const stats = await QuizAttempt.aggregate([{ $match: { quiz: { $in: quizzes.map((q) => q._id) }, status: 'submitted' } }, { $group: { _id: '$quiz', attempts: { $sum: 1 }, passed: { $sum: { $cond: ['$passed', 1, 0] } }, students: { $addToSet: '$student' } } }]);
  res.json({ items: quizzes.map((q) => {
    const s = stats.find((x) => String(x._id) === String(q._id));
    return { ...q, questionCount: q.questions.length, questions: undefined, attempts: s?.attempts || 0, passedAttempts: s?.passed || 0, studentCount: s?.students.length || 0 };
  }) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  res.json({ quiz: await q.populate([{ path: 'video', select: 'title chapterTitle quizStatus quizSource quizError' }, { path: 'course', select: 'title' }]) });
}));

router.post('/weekly', validate(weeklyBody), asyncHandler(async (req, res) => {
  const { courseId, assignedStudentIds, ...rest } = req.body;
  await assertTrainerOwnsCourse(req.user._id, mustId(courseId, 'course'));
  // AUDIT FIX: Validate and deduplicate assignedStudentIds
  const assignedStudents = rest.targetType === 'students' ? uniqIds(assignedStudentIds || []).map((id) => mustId(id, 'student')) : [];
  const quiz = await Quiz.create({
    ...rest,
    kind: 'weekly',
    course: courseId,
    trainer: req.user._id,
    uploadedBy: req.user._id,
    uploadedByName: req.user.name,
    assignedStudents,
  });
  await logActivity(req.user, 'quiz_create', { entity: 'quiz', entityId: quiz._id, detail: quiz.title });
  res.status(201).json({ quiz });
}));

router.get('/:id/attempts', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  const attempts = await QuizAttempt.find({ quiz: q._id })
    .populate('student', 'name email avatar')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();
  res.json({ quiz: q, attempts });
}));

router.post('/generate', validate(z.object({
  courseId: z.string(), topic: z.string().trim().max(1000).optional().default(''), count: z.coerce.number().int().min(3).max(30).default(10), videoIds: z.array(z.string()).max(30).default([]),
})), asyncHandler(async (req, res) => {
  await assertTrainerOwnsCourse(req.user._id, mustId(req.body.courseId, 'course'));
  const videos = req.body.videoIds.length ? await Video.find({ _id: { $in: req.body.videoIds }, course: req.body.courseId }).select('title chapterTitle transcript description').lean() : [];
  const material = prepareWeeklyMaterial(videos);
  const questions = await generateQuizFromMaterial({ topic: req.body.topic, material, count: req.body.count });
  res.json({ questions }); // returned for review; nothing is saved until the trainer saves the quiz
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.status === 'published') throw new ApiError(409, 'Unpublish the quiz before editing it');
  if (q.kind === 'video') {
    // AUDIT FIX: Validate video quiz questions with questionSchema (matching learning.test.js expectation)
    const body = z.object({ title: z.string().trim().min(2).optional(), questions: z.array(questionSchema).max(20) }).parse(req.body);
    if (body.title) q.title = body.title;
    q.questions = body.questions;
    q.source = q.source === 'manual' ? 'manual' : q.source; // keep provenance label; edits are reviewed by the trainer
  } else {
    const body = weeklyBody.parse({ courseId: String(q.course), ...req.body });
    const assignedStudents = body.targetType === 'students' ? uniqIds(body.assignedStudentIds || []).map((id) => mustId(id, 'student')) : [];
    Object.assign(q, {
      title: body.title,
      description: body.description,
      chapterTitle: body.chapterTitle,
      week: body.week,
      questions: body.questions,
      durationMin: body.durationMin,
      maxMarks: body.maxMarks,
      passMarks: body.passMarks,
      maxAttempts: body.maxAttempts,
      targetType: body.targetType,
      assignedStudents,
      randomizeQuestions: body.randomizeQuestions,
      displayResultsImmediate: body.displayResultsImmediate,
      availableFrom: body.availableFrom,
      availableTo: body.availableTo,
    });
  }
  await q.save();
  await QuizAttempt.deleteMany({ quiz: q._id, status: 'in_progress' });
  await logActivity(req.user, 'quiz_update', { entity: 'quiz', entityId: q._id, detail: q.title });
  res.json({ quiz: q });
}));

// Manual video quiz: create a quiz for a video that has none (or whose generation failed).
router.post('/video/:videoId', validate(z.object({ title: z.string().trim().optional(), questions: z.array(questionSchema).max(10) })), asyncHandler(async (req, res) => {
  const v = await Video.findById(mustId(req.params.videoId, 'video'));
  if (!v) throw new ApiError(404, 'Video not found');
  await assertTrainerOwnsCourse(req.user._id, v.course);
  if (v.quizStatus === 'generating') throw new ApiError(409, 'Quiz generation is still running');
  const existing = await Quiz.findOne({ video: v._id });
  if (existing?.status === 'published') throw new ApiError(409, 'Unpublish the quiz before replacing its questions');
  const quiz = await Quiz.findOneAndUpdate({ video: v._id }, { $set: { kind: 'video', course: v.course, trainer: v.trainer, title: req.body.title || `${v.title} – Quiz`, questions: req.body.questions, source: 'manual', status: 'draft' }, $setOnInsert: { uploadedBy: req.user._id, uploadedByName: req.user.name } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  v.quizStatus = 'ready'; v.quizSource = 'manual'; v.quizError = '';
  await v.save();
  res.status(201).json({ quiz });
}));

router.post('/:id/publish', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.kind === 'video') {
    const v = await Video.findById(q.video);
    if (!v) throw new ApiError(404, 'Video not found');
    await publishVideoQuiz(req.user, v);
    return res.json({ quiz: await Quiz.findById(q._id) });
  }
  if (!q.questions.length) throw new ApiError(409, 'Add at least one question first');
  if (q.availableTo && q.availableTo < new Date()) throw new ApiError(409, 'The closing date is already in the past');
  const first = q.status !== 'published';
  q.status = 'published';
  q.publishedAt = new Date();
  await q.save();
  // AUDIT FIX: When targetType is 'students', notify only assignedStudents without falling back to entire course
  const students = q.targetType === 'students'
    ? (q.assignedStudents || []).map(String)
    : await studentIdsOfCourse(q.course);
  emitToUsers(students, 'quiz:published', { quizId: String(q._id), courseId: String(q.course), title: q.title, kind: 'weekly' });
  emitToUsers(students, 'quiz:new', { quizId: String(q._id), courseId: String(q.course), title: q.title, kind: 'weekly' });
  emitToAdmins('quiz:published', { quizId: String(q._id), title: q.title });
  emitToAdmins('admin:stats_updated', { type: 'quiz_published' });
  if (first) await notifyUsers(students, { title: 'New weekly quiz', body: q.title, type: 'quiz_published', link: '/student/quizzes', sender: req.user._id });
  await logActivity(req.user, 'quiz_publish', { entity: 'quiz', entityId: q._id, detail: q.title });
  res.json({ quiz: q });
}));

router.post('/:id/unpublish', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.kind === 'video') await unpublishVideoQuiz(req.user, await Video.findById(q.video));
  else {
    q.status = 'draft';
    await q.save();
    await QuizAttempt.deleteMany({ quiz: q._id, status: 'in_progress' });
    emitToUsers(await studentIdsOfCourse(q.course), 'assignment:changed', { type: 'quiz_unpublished' });
  }
  res.json({ quiz: await Quiz.findById(q._id) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.kind === 'video') throw new ApiError(400, 'A video quiz is deleted together with its video. Edit or regenerate its questions instead.');
  await Promise.all([QuizAttempt.deleteMany({ quiz: q._id }), q.deleteOne()]);
  res.json({ ok: true });
}));

export default router;
