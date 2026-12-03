import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { Quiz, QuizAttempt, Video } from '../models/Learning.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, uniqIds } from '../utils/http.js';
import { assertTrainerOwnsCourse, assertTrainerCanUploadToCourse, studentIdsOfCourse, studentIdsOfTrainer, effectiveVideoStudentIds } from '../services/access.js';
import { generateQuizFromMaterial, generateFlexibleQuizFromVideos, prepareWeeklyMaterial, geminiMimeFor } from '../services/gemini.js';
import { localCopy } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUser, emitToUsers } from '../services/realtime.js';
import { config } from '../config/env.js';
import { questionSchema, publishVideoQuiz, unpublishVideoQuiz } from './videos.js';
import { videoQuizPassMarks } from '../services/learning.js';

const router = Router();
router.use(authenticate, requireRole('trainer'));
const inFlightGenerations = new Set();

const flexibleQuestionSchema = z.object({
  type: z.enum(['single', 'multiple', 'boolean', 'text']).optional().default('single'),
  text: z.string().trim().min(3, 'Question text is too short').max(1000),
  options: z.array(z.string().trim().min(1, 'Options cannot be empty').max(500)).max(8).optional().default([]),
  correctIndex: z.number().int().min(0).max(7).optional().default(0),
  correctIndices: z.array(z.number().int().min(0).max(7)).optional().default([]),
  correctText: z.string().trim().max(500).optional().default(''),
  marks: z.coerce.number().min(0.5).max(100).optional().default(1),
  negativeMarks: z.coerce.number().min(0).max(100).optional().default(0),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  explanation: z.string().trim().max(1500).optional().default(''),
}).superRefine((q, ctx) => {
  if (q.type === 'text') {
    if (!q.correctText || !q.correctText.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Provide the expected answer for short-answer questions' });
    }
    return;
  }
  if (!q.options || q.options.length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each question needs at least 2 options' });
    return;
  }
  if (new Set(q.options.map((o) => o.toLowerCase())).size !== q.options.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Answer options must be different from each other' });
  }
  if (q.type === 'multiple') {
    const valid = (q.correctIndices || []).filter((i) => i >= 0 && i < q.options.length);
    if (!valid.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Select at least one correct option for multiple-answer questions' });
  } else if (q.correctIndex < 0 || q.correctIndex >= q.options.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Select a valid correct option' });
  }
});

const dateOpt = z.coerce.date().nullable().optional();
const weeklyBody = z.object({
  courseId: z.string(),
  videoId: z.string().nullable().optional(),
  title: z.string().trim().min(2, 'Quiz title is required').max(200),
  description: z.string().max(5000).optional().default(''),
  chapterTitle: z.string().max(200).optional().default(''),
  week: z.coerce.number().int().min(1).max(60).optional().default(1),
  questions: z.array(flexibleQuestionSchema).max(100).default([]),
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
  source: z.enum(['manual', 'gemini-text', 'video', 'transcript']).optional().default('manual'),
}).refine((d) => d.passMarks <= d.maxMarks, { path: ['passMarks'], message: 'Pass marks cannot exceed maximum marks' })
  .refine((d) => !d.availableFrom || !d.availableTo || d.availableTo > d.availableFrom, { path: ['availableTo'], message: 'Closing date must be after the opening date' });

async function ownQuiz(req) {
  const q = await Quiz.findById(mustId(req.params.id));
  if (!q) throw new ApiError(404, 'Quiz not found');
  const isOwnSpecialVideoQuiz = req.user.canUploadWithoutTeam === true
    && q.kind === 'video'
    && q.video
    && String(q.trainer) === String(req.user._id)
    && await Video.exists({ _id: q.video, trainer: req.user._id });
  if (!isOwnSpecialVideoQuiz) await assertTrainerOwnsCourse(req.user._id, q.course);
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

async function resolveAssociatedVideo(videoId, courseId, excludeQuizId = null) {
  if (!videoId) return null;
  const vid = mustId(videoId, 'video');
  const video = await Video.findOne({ _id: vid, course: courseId }).select('_id title chapterTitle');
  if (!video) throw new ApiError(404, 'Selected lesson video was not found in this course');
  const conflict = await Quiz.findOne({ video: vid, ...(excludeQuizId ? { _id: { $ne: excludeQuizId } } : {}) }).select('_id title');
  if (conflict) throw new ApiError(409, `This video is already linked to "${conflict.title}". Unlink it first or pick another video.`);
  return video._id;
}

async function validateAssignedStudentsForTrainer(trainerId, courseId, assignedStudentIds) {
  const ids = uniqIds(assignedStudentIds || []).map((id) => mustId(id, 'student'));
  if (!ids.length) return [];
  const [courseStudents, trainerStudents] = await Promise.all([
    studentIdsOfCourse(courseId),
    studentIdsOfTrainer(trainerId),
  ]);
  const courseSet = new Set(courseStudents.map(String));
  const trainerSet = new Set(trainerStudents.map(String));
  if (ids.some((id) => !courseSet.has(id) || !trainerSet.has(id))) {
    throw new ApiError(403, 'One or more selected students are not assigned to you for this course');
  }
  return ids;
}

router.post('/weekly', validate(weeklyBody), asyncHandler(async (req, res) => {
  const { courseId, assignedStudentIds, videoId, ...rest } = req.body;
  await assertTrainerOwnsCourse(req.user._id, mustId(courseId, 'course'));
  const assignedStudents = rest.targetType === 'students'
    ? await validateAssignedStudentsForTrainer(req.user._id, courseId, assignedStudentIds)
    : [];
  const linkedVideo = await resolveAssociatedVideo(videoId, courseId);
  const quiz = await Quiz.create({
    ...rest,
    kind: 'weekly',
    course: courseId,
    video: linkedVideo,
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
  const myStudentIds = await studentIdsOfTrainer(req.user._id);
  const attempts = await QuizAttempt.find({ quiz: q._id, student: { $in: myStudentIds } })
    .populate('student', 'name email avatar')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();
  res.json({ quiz: q, attempts });
}));

router.post('/generate', validate(z.object({
  courseId: z.string(),
  topic: z.string().trim().max(1000).optional().default(''),
  transcript: z.string().trim().max(60000).optional().default(''),
  count: z.coerce.number().int().min(1).max(30).default(10),
  videoIds: z.array(z.string()).max(30).default([]),
  questionTypes: z.array(z.enum(['single', 'boolean', 'text'])).min(1).max(3).optional().default(['single']),
  difficulty: z.enum(['mixed', 'easy', 'medium', 'hard']).optional().default('mixed'),
})), asyncHandler(async (req, res) => {
  const totalStart = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);
  const { courseId, topic, transcript, count, videoIds, questionTypes, difficulty } = req.body;
  await assertTrainerOwnsCourse(req.user._id, mustId(courseId, 'course'));
  if (!videoIds.length && !transcript.trim() && !topic.trim()) {
    throw new ApiError(400, 'Select at least one lesson video, paste a transcript, or enter a focus topic.');
  }

  const genKey = `${req.user._id}:${courseId}`;
  if (inFlightGenerations.has(genKey)) {
    throw new ApiError(409, 'Quiz generation is already in progress for this course. Please wait for it to finish.');
  }
  inFlightGenerations.add(genKey);
  try {

  const emitStage = (stage, label, extra = {}) => {
    emitToUser(String(req.user._id), 'quiz:generate:stage', { requestId, stage, label, ...extra });
  };

  emitStage(1, 'Retrieving lesson transcript');
  const mongoStart = Date.now();
  const videos = videoIds.length
    ? await Video.find({ _id: { $in: videoIds }, course: courseId }).select('title chapterTitle transcript transcriptStatus description file').lean()
    : [];
  const mongoTranscriptMs = Date.now() - mongoStart;

  // Reuse cached transcripts wherever available; only fetch video files for lessons without a usable transcript.
  const cachedVideos = videos.filter((v) => v.transcript && v.transcript.trim().length >= 40);
  const uncachedVideos = videos.filter((v) => !v.transcript || v.transcript.trim().length < 40);

  emitStage(2, 'Preparing lesson content', { cached: uncachedVideos.length === 0 });
  const prepStart = Date.now();
  const cachedMaterial = prepareWeeklyMaterial(cachedVideos);
  const manualTranscript = transcript ? `Transcript:\n${transcript}` : '';
  const combinedMaterial = [cachedMaterial, manualTranscript].filter(Boolean).join('\n\n');
  const transcriptPrepMs = Date.now() - prepStart;

  let r2DownloadMs = 0;
  let geminiUploadMs = 0;
  let geminiApiMs = 0;
  let jsonParseMs = 0;
  let modelUsed = null;
  let geminiRequests = 0;

  if (uncachedVideos.length > 0) {
    const releases = [];
    const files = [];
    try {
      const r2Start = Date.now();
      for (const v of uncachedVideos) {
        if (v.file?.key && geminiMimeFor(v.file.originalName)) {
          let lc;
          try {
            lc = await localCopy(v.file);
          } catch (copyErr) {
            throw new ApiError(502, `Could not retrieve video "${v.title}" from storage: ${copyErr.message || 'storage error'}`);
          }
          releases.push(lc.release);
          files.push({ filePath: lc.path, fileName: v.file.originalName, title: v.title });
        }
      }
      r2DownloadMs = files.length ? Date.now() - r2Start : 0;

      if (files.length > 0) {
        emitStage(3, 'Generating questions with Gemini', { cached: false });
        const result = await generateFlexibleQuizFromVideos({
          files,
          topic,
          material: combinedMaterial,
          count,
          questionTypes,
          difficulty,
        });
        emitStage(4, 'Preparing quiz preview', { cached: false });
        if (result._perf) {
          geminiUploadMs = result._perf.geminiUploadMs || 0;
          geminiApiMs = result._perf.geminiApiMs || 0;
          jsonParseMs = result._perf.jsonParseMs || 0;
          modelUsed = result._perf.modelUsed || null;
          geminiRequests = result._perf.geminiRequests || 1;
        }
        // Cache extracted lesson summary onto a single analyzed video so future generations are instant
        if (uncachedVideos.length === 1 && result.lessonSummary && result.lessonSummary.length >= 40) {
          await Video.updateOne(
            { _id: uncachedVideos[0]._id },
            { $set: { transcript: result.lessonSummary, transcriptStatus: 'completed', transcribedAt: new Date(), transcriptError: '' } }
          ).catch(() => {});
        }
        const perf = {
          requestId,
          videoIds,
          cachedTranscriptUsed: cachedVideos.length > 0 && uncachedVideos.length === 0,
          mongoTranscriptMs,
          transcriptPrepMs,
          r2DownloadMs,
          geminiUploadMs,
          geminiApiMs,
          jsonParseMs,
          modelUsed,
          geminiRequests,
          totalMs: Date.now() - totalStart,
        };
        if (process.env.NODE_ENV !== 'test') {
          console.log('[QUIZ PERFORMANCE]', JSON.stringify(perf));
        }
        emitStage(5, 'Generation completed', { cached: false });
        return res.json({ questions: result.questions, perf });
      }
    } finally {
      await Promise.all(releases.map((r) => r().catch(() => {})));
    }
  }

  // Only use rich descriptions (>80 chars) if no video files were analyzable and no transcript existed; never generate from filenames/titles alone
  const descMaterial = !combinedMaterial && uncachedVideos.length ? prepareWeeklyMaterial(uncachedVideos) : '';
  const finalMaterial = [combinedMaterial, descMaterial].filter(Boolean).join('\n\n');
  if (videoIds.length > 0 && !finalMaterial && !topic.trim()) {
    const statuses = uncachedVideos.map((v) => `${v.title}: ${v.transcriptStatus || 'none'}`).join(', ');
    throw new ApiError(422, `Transcript is unavailable for the selected video(s) (${statuses}). Wait for transcription to finish, upload a supported video file, or paste a transcript.`);
  }

  emitStage(3, 'Generating questions with Gemini', { cached: uncachedVideos.length === 0 });
  const questions = await generateQuizFromMaterial({
    topic,
    material: finalMaterial,
    count,
    questionTypes,
    difficulty,
  });
  emitStage(4, 'Preparing quiz preview', { cached: uncachedVideos.length === 0 });

  if (questions._perf) {
    geminiApiMs = questions._perf.geminiApiMs || 0;
    jsonParseMs = questions._perf.jsonParseMs || 0;
    modelUsed = questions._perf.modelUsed || null;
    geminiRequests = questions._perf.geminiRequests || 1;
  }

  const perf = {
    requestId,
    videoIds,
    cachedTranscriptUsed: cachedVideos.length > 0 && uncachedVideos.length === 0,
    mongoTranscriptMs,
    transcriptPrepMs,
    r2DownloadMs,
    geminiUploadMs,
    geminiApiMs,
    jsonParseMs,
    modelUsed,
    geminiRequests,
    totalMs: Date.now() - totalStart,
  };
  if (process.env.NODE_ENV !== 'test') {
    console.log('[QUIZ PERFORMANCE]', JSON.stringify(perf));
  }
  emitStage(5, 'Generation completed', { cached: perf.cachedTranscriptUsed });
  return res.json({ questions, perf });
  } finally {
    inFlightGenerations.delete(genKey);
  }
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.status === 'published') throw new ApiError(409, 'Unpublish the quiz before editing it');
  if (q.kind === 'video') {
    const body = z.object({
      title: z.string().trim().min(2).max(200).optional(),
      description: z.string().max(5000).optional(),
      durationMin: z.coerce.number().int().min(0).max(600).optional(),
      totalQuestions: z.coerce.number().int().min(1).max(100).optional(),
      passMarks: z.coerce.number().int().min(1).max(100).optional(),
      targetType: z.enum(['all', 'students']).optional(),
      assignedStudentIds: z.array(z.string()).optional(),
      questions: z.array(questionSchema).min(1, 'Add at least one question').max(100, 'Maximum 100 questions allowed'),
    }).parse(req.body);
    if (body.totalQuestions !== undefined && body.questions.length !== body.totalQuestions) {
      throw new ApiError(400, `Question count (${body.questions.length}) must match Total Questions (${body.totalQuestions})`);
    }
    if (body.passMarks !== undefined && body.passMarks > body.questions.length) {
      throw new ApiError(400, 'Passing marks cannot exceed total questions');
    }
    if (body.targetType !== undefined) {
      q.targetType = body.targetType;
      q.assignedStudents = body.targetType === 'students'
        ? await validateAssignedStudentsForTrainer(req.user._id, q.course, body.assignedStudentIds || [])
        : [];
    } else if (body.assignedStudentIds !== undefined) {
      q.targetType = 'students';
      q.assignedStudents = await validateAssignedStudentsForTrainer(req.user._id, q.course, body.assignedStudentIds);
    }
    if (body.title !== undefined) q.title = body.title;
    if (body.description !== undefined) q.description = body.description;
    if (body.durationMin !== undefined) q.durationMin = body.durationMin;
    q.questions = body.questions;
    q.maxMarks = body.questions.length;
    q.passMarks = body.passMarks || videoQuizPassMarks({ questions: body.questions });
    q.version = (q.version || 1) + 1;
    q.source = 'manual';
  } else {
    const body = weeklyBody.parse({ courseId: String(q.course), ...req.body });
    const assignedStudents = body.targetType === 'students'
      ? await validateAssignedStudentsForTrainer(req.user._id, q.course, body.assignedStudentIds)
      : [];
    const linkedVideo = body.videoId !== undefined ? await resolveAssociatedVideo(body.videoId, q.course, q._id) : q.video;
    Object.assign(q, {
      title: body.title,
      description: body.description,
      chapterTitle: body.chapterTitle,
      week: body.week,
      video: linkedVideo,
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

// Manual video quiz: create a quiz for a video that has none (or update draft).
router.post('/video/:videoId', validate(z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(5000).optional().default(''),
  durationMin: z.coerce.number().int().min(0).max(600).optional().default(0),
  totalQuestions: z.coerce.number().int().min(1).max(100).optional(),
  passMarks: z.coerce.number().int().min(1).max(100).optional(),
  targetType: z.enum(['all', 'students']).optional(),
  assignedStudentIds: z.array(z.string()).optional(),
  questions: z.array(questionSchema).min(1, 'Add at least one question').max(100, 'Maximum 100 questions allowed'),
})), asyncHandler(async (req, res) => {
  if (req.body.totalQuestions !== undefined && req.body.questions.length !== req.body.totalQuestions) {
    throw new ApiError(400, `Question count (${req.body.questions.length}) must match Total Questions (${req.body.totalQuestions})`);
  }
  if (req.body.passMarks !== undefined && req.body.passMarks > req.body.questions.length) {
    throw new ApiError(400, 'Passing marks cannot exceed total questions');
  }
  const v = await Video.findById(mustId(req.params.videoId, 'video'));
  if (!v) throw new ApiError(404, 'Video not found');
  const isOwnSpecialVideo = req.user.canUploadWithoutTeam === true
    && (String(v.trainer) === String(req.user._id) || String(v.uploadedBy) === String(req.user._id));
  if (!isOwnSpecialVideo) await assertTrainerOwnsCourse(req.user._id, v.course);
  if (v.quizStatus === 'generating') throw new ApiError(409, 'Quiz generation is still running');
  const existing = await Quiz.findOne({ video: v._id });
  if (existing?.status === 'published') throw new ApiError(409, 'Unpublish the quiz before replacing its questions');
  const nextVersion = existing ? (existing.version || 1) + 1 : 1;
  const computedPass = req.body.passMarks || videoQuizPassMarks({ questions: req.body.questions });
  let targetType = req.body.targetType;
  let assignedStudents = [];
  if (targetType === 'students' || req.body.assignedStudentIds !== undefined) {
    targetType = 'students';
    assignedStudents = await validateAssignedStudentsForTrainer(req.user._id, v.course, req.body.assignedStudentIds || []);
  } else if (!targetType && Array.isArray(v.assignedStudents) && v.assignedStudents.length) {
    targetType = 'students';
    assignedStudents = v.assignedStudents.map(String);
  } else {
    targetType = targetType || 'all';
  }
  const quiz = await Quiz.findOneAndUpdate(
    { video: v._id },
    {
      $set: {
        kind: 'video',
        course: v.course,
        trainer: v.trainer,
        chapterTitle: v.chapterTitle,
        title: req.body.title || `${v.title} – Quiz`,
        description: req.body.description || '',
        durationMin: req.body.durationMin ?? 0,
        questions: req.body.questions,
        maxMarks: req.body.questions.length,
        passMarks: computedPass,
        targetType,
        assignedStudents,
        version: nextVersion,
        source: 'manual',
        status: 'draft',
      },
      $setOnInsert: { uploadedBy: req.user._id, uploadedByName: req.user.name },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  v.quizStatus = 'ready'; v.quizSource = 'manual'; v.quizError = '';
  if (v.isSpecialUpload && v.status !== 'published') {
    const nextStatus = req.body.questions?.length >= 1 ? 'READY_TO_PUBLISH' : 'QUIZ_ADDED';
    v.specialStatus = nextStatus;
    v.specialStatusHistory = v.specialStatusHistory || [];
    v.specialStatusHistory.push({ status: nextStatus, note: `Quiz saved (${req.body.questions?.length || 0} questions)`, by: req.user._id, at: new Date() });
    if (v.uploadedBy) {
      await notifyUsers([v.uploadedBy], {
        title: 'Quiz added to your uploaded video',
        body: `${req.user.name} added a quiz to "${v.title}".`,
        type: 'quiz_added',
        link: `/special-upload/courses/${v.course}`,
        sender: req.user._id,
      });
      emitToUser(String(v.uploadedBy), 'special-video:updated', { videoId: String(v._id), specialStatus: nextStatus });
    }
  }
  await v.save();
  res.status(201).json({ quiz });
}));

router.post('/:id/publish', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.kind === 'video') {
    const v = await Video.findById(q.video);
    if (!v) throw new ApiError(404, 'Video not found');
    const independent = req.body?.independent === true || req.query?.independent === '1';
    if (independent) {
      if (!q.questions.length || q.questions.length > 100) throw new ApiError(409, 'A video quiz needs between 1 and 100 questions before it can be published');
      const bad = q.questions.find((item) => {
        const expectedLen = item.type === 'boolean' ? 2 : 4;
        return item.options.length !== expectedLen || item.correctIndex == null || item.correctIndex < 0 || item.correctIndex >= item.options.length;
      });
      if (bad) throw new ApiError(409, 'Fix the incomplete quiz questions first');
      q.status = 'published';
      q.publishedAt = new Date();
      await q.save();
      const students = q.targetType === 'students'
        ? (q.assignedStudents || []).map(String)
        : await effectiveVideoStudentIds(v);
      emitToUsers(students, 'quiz:published', { videoId: String(v._id), quizId: String(q._id), courseId: String(q.course), title: q.title });
      await notifyUsers(students, { title: 'New video quiz available', body: q.title, type: 'quiz_published', link: `/student/learn/${q.course}`, sender: req.user._id });
      await logActivity(req.user, 'quiz_publish', { entity: 'quiz', entityId: q._id, detail: q.title });
      return res.json({ quiz: q });
    }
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
  if (q.kind === 'video') {
    const independent = req.body?.independent === true || req.query?.independent === '1';
    if (independent) {
      q.status = 'draft';
      await q.save();
      await QuizAttempt.deleteMany({ quiz: q._id, status: 'in_progress' });
      const v = await Video.findById(q.video);
      const targetStudents = v ? await effectiveVideoStudentIds(v) : await studentIdsOfCourse(q.course);
      emitToUsers(targetStudents, 'assignment:changed', { type: 'quiz_unpublished', courseId: String(q.course) });
      return res.json({ quiz: q });
    }
    await unpublishVideoQuiz(req.user, await Video.findById(q.video));
  } else {
    q.status = 'draft';
    await q.save();
    await QuizAttempt.deleteMany({ quiz: q._id, status: 'in_progress' });
    emitToUsers(await studentIdsOfCourse(q.course), 'assignment:changed', { type: 'quiz_unpublished' });
  }
  res.json({ quiz: await Quiz.findById(q._id) });
}));

router.patch('/:id/associate', validate(z.object({ videoId: z.string().nullable() })), asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  const linkedVideo = await resolveAssociatedVideo(req.body.videoId, q.course, q._id);
  q.video = linkedVideo;
  if (linkedVideo) {
    const v = await Video.findById(linkedVideo).select('chapterTitle');
    if (v && !q.chapterTitle) q.chapterTitle = v.chapterTitle;
  }
  await q.save();
  const populated = await Quiz.findById(q._id).populate('video', 'title chapterTitle').populate('course', 'title');
  res.json({ quiz: populated });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const q = await ownQuiz(req);
  if (q.video) {
    await Video.updateOne({ _id: q.video }, { $set: { quizStatus: 'none', quizSource: '', quizError: '' } });
  }
  await Promise.all([QuizAttempt.deleteMany({ quiz: q._id }), q.deleteOne()]);
  res.json({ ok: true });
}));

export default router;
