import { Router } from 'express';
import { z } from 'zod';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { Video, Quiz, VideoProgress, QuizAttempt, StudyMaterial } from '../models/Learning.js';
import { User } from '../models/User.js';
import { authenticate, requireRole, signMedia } from '../middleware/auth.js';
import { uploadVideo, cleanup } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId, escapeRegex, pct } from '../utils/http.js';
import {
  assertTrainerOwnsCourse,
  assertTrainerCanUploadToCourse,
  studentIdsOfCourse,
  trainerStudentsForCourse,
  effectiveVideoStudentIds,
  validateVideoAssignedStudents,
} from '../services/access.js';
import { persistFile, deleteStored, sendStored, checkStoredExists } from '../services/storage.js';
import { repairPublishedVideos } from '../services/videoRepair.js';
import { queueVideoQuiz, queueVideoTranscript } from '../services/quizJob.js';
import { geminiConfigured, geminiMimeFor } from '../services/gemini.js';
import { assertStudentCanUseVideo } from '../services/learning.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUser, emitToUsers, emitToAdmins } from '../services/realtime.js';
import { config } from '../config/env.js';

export const trainerVideos = Router();
export const adminVideos = Router();
export const streamRouter = Router();

/* ---------------------------------------------------------------- shared publish logic */
export const questionSchema = z.object({
  type: z.enum(['single', 'boolean']).optional().default('single'),
  text: z.string().trim().min(5, 'Question text is too short').max(1000),
  options: z.array(z.string().trim().min(1, 'Options cannot be empty').max(500)).min(2).max(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(1500).optional().default(''),
}).superRefine((q, ctx) => {
  const isBool = q.type === 'boolean';
  if (isBool && q.options.length !== 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'True/False questions must have 2 options' });
  }
  if (!isBool && q.options.length !== 4) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each MCQ question needs exactly 4 options' });
  }
  if (new Set(q.options.map((o) => o.toLowerCase())).size !== q.options.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Answer options must be different from each other' });
  }
  if (q.correctIndex < 0 || q.correctIndex >= q.options.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Select a valid correct answer' });
  }
});

async function assertVideoFileReady(video) {
  if (!video.file?.key) {
    throw new ApiError(422, 'Video file is missing from storage and cannot be published.');
  }
  if (video.file.provider === 'r2' || process.env.NODE_ENV !== 'test') {
    const check = await checkStoredExists(video.file);
    if (!check.ok) {
      throw new ApiError(check.reason === 'storage_unconfigured' ? 503 : 422, check.message || 'Video file is missing from storage.');
    }
  }
}

export async function publishVideoOnly(trainer, video) {
  await assertVideoFileReady(video);
  if (Array.isArray(video.assignedStudents) && video.assignedStudents.length === 0) {
    throw new ApiError(400, 'Select at least one student before publishing this video');
  }
  const first = video.status !== 'published';
  video.status = 'published';
  video.publishedAt = video.publishedAt || new Date();
  if (video.isSpecialUpload) {
    video.specialStatus = 'PUBLISHED_TO_STUDENTS';
    video.specialStatusHistory = video.specialStatusHistory || [];
    video.specialStatusHistory.push({ status: 'PUBLISHED_TO_STUDENTS', note: 'Published to students by trainer', by: trainer._id, at: new Date() });
  }
  await video.save();
  const students = await effectiveVideoStudentIds(video);
  const payload = { videoId: String(video._id), courseId: String(video.course), title: video.title };
  emitToUsers(students, 'video:published', payload);
  emitToAdmins('video:published', payload);
  if (first) {
    await notifyUsers(students, { title: 'New video published', body: video.title, type: 'video_published', link: `/student/learn/${video.course}`, sender: trainer._id });
    if (video.isSpecialUpload && video.uploadedBy) {
      await notifyUsers([video.uploadedBy], { title: 'Video published to students', body: `"${video.title}" was published by ${trainer.name || 'the assigned trainer'}.`, type: 'video_published', link: `/special-upload/courses/${video.course}`, sender: trainer._id });
      emitToUser(String(video.uploadedBy), 'special-video:updated', { videoId: String(video._id), specialStatus: 'PUBLISHED_TO_STUDENTS' });
    }
  }
  await logActivity(trainer, 'video_publish', { entity: 'video', entityId: video._id, detail: video.title });
  return video;
}

export async function publishVideoQuiz(trainer, video) {
  await assertVideoFileReady(video);
  if (Array.isArray(video.assignedStudents) && video.assignedStudents.length === 0) {
    throw new ApiError(400, 'Select at least one student before publishing this video');
  }
  const quiz = await Quiz.findOne({ video: video._id });
  if (!quiz) {
    if (video.quizStatus === 'generating') throw new ApiError(409, 'Quiz generation is still running');
    await publishVideoOnly(trainer, video);
    return null;
  }
  if (!quiz.questions.length || quiz.questions.length > 100) throw new ApiError(409, 'A video needs a quiz with 1 to 100 questions before it can be published');
  const bad = quiz.questions.find((q) => {
    const expectedLen = q.type === 'boolean' ? 2 : 4;
    return q.options.length !== expectedLen || q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= q.options.length;
  });
  if (bad) throw new ApiError(409, 'Fix the incomplete quiz questions first');
  const first = video.status !== 'published';
  video.status = 'published';
  video.publishedAt = video.publishedAt || new Date();
  if (video.isSpecialUpload) {
    video.specialStatus = 'PUBLISHED_TO_STUDENTS';
    video.specialStatusHistory = video.specialStatusHistory || [];
    video.specialStatusHistory.push({ status: 'PUBLISHED_TO_STUDENTS', note: 'Published with quiz to students by trainer', by: trainer._id, at: new Date() });
  }
  quiz.status = 'published';
  quiz.publishedAt = new Date();
  await Promise.all([video.save(), quiz.save()]);
  const students = await effectiveVideoStudentIds(video);
  const quizStudents = quiz.targetType === 'students'
    ? (quiz.assignedStudents || []).map(String)
    : students;
  const payload = { videoId: String(video._id), quizId: String(quiz._id), courseId: String(video.course), title: video.title };
  emitToUsers(students, 'video:published', payload);
  emitToUsers(quizStudents, 'quiz:published', payload);
  emitToAdmins('video:published', payload);
  if (first) {
    await notifyUsers(students, { title: 'New video published', body: video.title, type: 'video_published', link: `/student/learn/${video.course}`, sender: trainer._id });
    await notifyUsers(quizStudents, { title: 'New quiz published', body: quiz.title, type: 'quiz_published', link: `/student/learn/${video.course}`, sender: trainer._id });
    if (video.isSpecialUpload && video.uploadedBy) {
      await notifyUsers([video.uploadedBy], { title: 'Video & quiz published to students', body: `"${video.title}" and its quiz were published by ${trainer.name || 'the assigned trainer'}.`, type: 'video_published', link: `/special-upload/courses/${video.course}`, sender: trainer._id });
      emitToUser(String(video.uploadedBy), 'special-video:updated', { videoId: String(video._id), specialStatus: 'PUBLISHED_TO_STUDENTS' });
    }
  }
  await logActivity(trainer, 'video_publish', { entity: 'video', entityId: video._id, detail: video.title });
  return quiz;
}

export async function unpublishVideoQuiz(trainer, video) {
  video.status = 'draft';
  if (video.isSpecialUpload) {
    video.specialStatus = 'READY_TO_PUBLISH';
    video.specialStatusHistory = video.specialStatusHistory || [];
    video.specialStatusHistory.push({ status: 'READY_TO_PUBLISH', note: 'Unpublished by trainer', by: trainer._id, at: new Date() });
  }
  await video.save();
  const quiz = await Quiz.findOne({ video: video._id });
  if (quiz) {
    quiz.status = 'draft';
    await quiz.save();
    await QuizAttempt.deleteMany({ quiz: quiz._id, status: 'in_progress' });
  }
  emitToUsers(await effectiveVideoStudentIds(video), 'assignment:changed', { type: 'video_unpublished', courseId: String(video.course) });
  await logActivity(trainer, 'video_unpublish', { entity: 'video', entityId: video._id, detail: video.title });
}

const safeVideo = (v) => {
  const o = v.toObject ? v.toObject() : { ...v };
  if (o.file) o.file = { originalName: o.file.originalName, mime: o.file.mime, size: o.file.size, provider: o.file.provider };
  if (o._id) o.streamUrl = `/api/videos/${o._id}/stream`;
  o.hasTranscript = Boolean(o.transcript && o.transcript.trim().length >= 40);
  o.transcriptStatus = o.transcriptStatus || (o.hasTranscript ? 'completed' : 'none');
  o.transcriptError = o.transcriptError || '';
  return o;
};

async function ownVideo(req) {
  const v = await Video.findById(mustId(req.params.id));
  if (!v) throw new ApiError(404, 'Video not found');
  if (
    req.user.canUploadWithoutTeam &&
    (String(v.trainer) === String(req.user._id) || String(v.uploadedBy) === String(req.user._id))
  ) {
    return v;
  }
  await assertTrainerOwnsCourse(req.user._id, v.course);
  return v;
}

/* ---------------------------------------------------------------- trainer CRUD */
trainerVideos.use(authenticate, requireRole('trainer'));

function parseAssignedStudentsInput(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
      } catch {
        throw new ApiError(400, 'Invalid assignedStudents format');
      }
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

trainerVideos.get('/trainer-students', asyncHandler(async (req, res) => {
  const courseId = mustId(req.query.courseId, 'course');
  const items = await trainerStudentsForCourse(req.user._id, courseId);
  res.json({ items });
}));

trainerVideos.get('/special-received', asyncHandler(async (req, res) => {
  const myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
  const filter = { course: { $in: myCourseIds }, isSpecialUpload: true, specialStatus: { $ne: 'UPLOADING' } };
  if (req.query.course) {
    const cid = mustId(req.query.course);
    await assertTrainerOwnsCourse(req.user._id, cid);
    filter.course = cid;
  }
  const videos = await Video.find(filter).populate('course', 'title code').populate('assignedStudents', 'name email avatar').sort({ course: 1, sequence: 1, createdAt: -1 }).lean();
  const quizzes = await Quiz.find({ video: { $in: videos.map((v) => v._id) } }).select('video status questions').lean();
  res.json({
    items: videos.map((v) => {
      const q = quizzes.find((x) => String(x.video) === String(v._id));
      return {
        ...safeVideo(v),
        file: { originalName: v.file?.originalName, size: v.file?.size, mime: v.file?.mime, provider: v.file?.provider },
        quiz: q ? { _id: q._id, status: q.status, questionCount: q.questions?.length || 0 } : null,
      };
    }),
  });
}));

trainerVideos.post('/:id/approve', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  if (!v.isSpecialUpload) throw new ApiError(400, 'This action is only for special uploader videos');
  const quiz = await Quiz.findOne({ video: v._id }).select('questions').lean();
  const nextStatus = quiz && (quiz.questions?.length || 0) >= 1 ? 'READY_TO_PUBLISH' : 'TRAINER_REVIEWED';
  v.specialStatus = nextStatus;
  v.rejectionReason = '';
  v.reviewedBy = req.user._id;
  v.reviewedAt = new Date();
  v.specialStatusHistory = v.specialStatusHistory || [];
  v.specialStatusHistory.push({ status: nextStatus, note: 'Approved by assigned trainer', by: req.user._id, at: new Date() });
  await v.save();
  if (v.uploadedBy) {
    await notifyUsers([v.uploadedBy], {
      title: 'Video approved by trainer',
      body: `"${v.title}" was approved by ${req.user.name}.`,
      type: 'video_approved',
      link: `/special-upload/courses/${v.course}`,
      sender: req.user._id,
    });
    emitToUser(String(v.uploadedBy), 'special-video:updated', { videoId: String(v._id), specialStatus: nextStatus });
  }
  await logActivity(req.user, 'special_video_approve', { entity: 'video', entityId: v._id, detail: v.title });
  res.json({ video: safeVideo(v) });
}));

trainerVideos.post('/:id/reject', validate(z.object({
  reason: z.string().trim().min(2, 'Provide a reason for rejection').max(1000),
})), asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  if (!v.isSpecialUpload) throw new ApiError(400, 'This action is only for special uploader videos');
  v.specialStatus = 'REJECTED_BY_TRAINER';
  v.status = 'draft';
  v.rejectionReason = req.body.reason;
  v.reviewedBy = req.user._id;
  v.reviewedAt = new Date();
  v.specialStatusHistory = v.specialStatusHistory || [];
  v.specialStatusHistory.push({ status: 'REJECTED_BY_TRAINER', note: req.body.reason, by: req.user._id, at: new Date() });
  await v.save();
  if (v.uploadedBy) {
    await notifyUsers([v.uploadedBy], {
      title: 'Video rejected by trainer',
      body: `"${v.title}" was rejected by ${req.user.name}: ${req.body.reason}`,
      type: 'video_rejected',
      link: `/special-upload/courses/${v.course}`,
      sender: req.user._id,
    });
    emitToUser(String(v.uploadedBy), 'special-video:updated', { videoId: String(v._id), specialStatus: 'REJECTED_BY_TRAINER' });
  }
  await logActivity(req.user, 'special_video_reject', { entity: 'video', entityId: v._id, detail: `${v.title}: ${req.body.reason}` });
  res.json({ video: safeVideo(v) });
}));

trainerVideos.get('/', asyncHandler(async (req, res) => {
  const myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
  const filter = req.user.canUploadWithoutTeam
    ? { $or: [{ course: { $in: myCourseIds } }, { trainer: req.user._id }, { uploadedBy: req.user._id }] }
    : { course: { $in: myCourseIds } };
  if (req.query.course) {
    const cid = mustId(req.query.course);
    await assertTrainerCanUploadToCourse(req.user, cid);
    const assignedToTrainer = myCourseIds.some((id) => String(id) === cid);
    if (req.user.canUploadWithoutTeam && !assignedToTrainer) {
      filter.$or = [{ course: cid, trainer: req.user._id }, { course: cid, uploadedBy: req.user._id }];
    } else {
      delete filter.$or;
      filter.course = cid;
    }
  }
  if (req.query.status && ['draft', 'published'].includes(String(req.query.status))) filter.status = String(req.query.status);
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  const videos = await Video.find(filter).populate('course', 'title').populate('assignedStudents', 'name email avatar').sort({ course: 1, sequence: 1 }).limit(500).lean();
  const quizzes = await Quiz.find({ video: { $in: videos.map((v) => v._id) } }).select('video status questions').lean();
  res.json({ items: videos.map((v) => {
    const q = quizzes.find((x) => String(x.video) === String(v._id));
    return { ...safeVideo(v), file: { originalName: v.file?.originalName, size: v.file?.size, mime: v.file?.mime }, quiz: q ? { _id: q._id, status: q.status, questionCount: q.questions.length } : null };
  }) });
}));

const videoMeta = z.object({
  courseId: z.string(),
  chapterTitle: z.string().trim().min(1, 'Chapter name is required').max(160),
  title: z.string().trim().min(1, 'Video title is required').max(200),
  description: z.string().trim().max(4000).optional().default(''),
  durationSec: z.preprocess((val) => {
    const n = Number(val);
    return !n || n <= 0 ? 60 : n;
  }, z.number().min(1, 'Enter the video duration').max(60 * 60 * 12).default(60)),
  transcript: z.string().max(60000).optional().default(''),
  skipQuiz: z.preprocess((v) => v === true || v === 'true' || v === '1', z.boolean()).optional().default(false),
  status: z.enum(['draft', 'published']).optional().default('draft'),
});

// One request per video: supports both independent video upload (skipQuiz=true) and legacy video+quiz flow.
trainerVideos.post('/', (req, res, next) => uploadVideo(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  try {
    if (!file) throw new ApiError(400, 'Choose a video file to upload');
    const meta = videoMeta.parse(req.body);
    await assertTrainerCanUploadToCourse(req.user, mustId(meta.courseId, 'course ID'));
    const parsedAssigned = parseAssignedStudentsInput(req.body.assignedStudents);
    if (meta.status === 'published' && parsedAssigned === undefined) {
      throw new ApiError(400, 'Select at least one student to assign this video');
    }
    const assignedStudents = parsedAssigned !== undefined
      ? await validateVideoAssignedStudents(req.user._id, meta.courseId, parsedAssigned)
      : undefined;
    const last = await Video.findOne({ course: meta.courseId }).sort({ sequence: -1 }).select('sequence');
    const stored = await persistFile(file, { kind: 'video', keepTemp: false, courseId: meta.courseId });
    if (!stored?.key) {
      throw new ApiError(502, 'Video upload failed: storage key was not returned.');
    }
    const video = await Video.create({
      course: meta.courseId,
      trainer: req.user._id,
      uploadedBy: req.user._id,
      uploadedByName: req.user.name,
      chapterTitle: meta.chapterTitle,
      title: meta.title,
      description: meta.description,
      durationSec: Math.round(meta.durationSec || 60),
      transcript: meta.transcript,
      sequence: (last?.sequence || 0) + 1,
      file: stored,
      quizStatus: 'none',
      ...(assignedStudents !== undefined ? { assignedStudents } : {}),
    });
    if (meta.status === 'published') {
      await publishVideoOnly(req.user, video);
    }
    const payload = safeVideo(video);
    emitToUser(String(req.user._id), 'video:new', payload);
    emitToAdmins('video:new', payload);
    await logActivity(req.user, 'video_upload', { entity: 'video', entityId: video._id, detail: `${video.title} (${meta.chapterTitle})` });
    res.status(201).json({ video: payload });
  } catch (e) {
    await cleanup(file);
    throw e;
  }
}));

trainerVideos.put('/:id/file', (req, res, next) => uploadVideo(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  try {
    if (!file) throw new ApiError(400, 'Choose a video file to upload');
    const v = await ownVideo(req);
    const stored = await persistFile(file, { kind: 'video', keepTemp: false, courseId: v.course });
    const oldFile = v.file;
    v.file = stored;
    if (req.body.durationSec && Number(req.body.durationSec) > 0) v.durationSec = Math.round(Number(req.body.durationSec));
    await v.save();
    if (oldFile?.key) await deleteStored(oldFile).catch(() => {});
    await logActivity(req.user, 'video_replace', { entity: 'video', entityId: v._id, detail: v.title });
    res.json({ video: safeVideo(v) });
  } catch (e) {
    await cleanup(file);
    throw e;
  }
}));

trainerVideos.get('/:id', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  await v.populate('assignedStudents', 'name email avatar');
  const quiz = await Quiz.findOne({ video: v._id });
  res.json({ video: { ...safeVideo(v), transcript: v.transcript }, quiz });
}));

const patchVideoMeta = videoMeta.omit({ courseId: true }).partial().extend({
  assignedStudents: z.union([z.array(z.string()), z.string()]).optional(),
});

trainerVideos.patch('/:id', validate(patchVideoMeta), asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  const { assignedStudents: rawAssigned, ...restBody } = req.body;
  const hadExplicitStudents = Array.isArray(v.assignedStudents);
  const prevIds = hadExplicitStudents ? v.assignedStudents.map((id) => String(id?._id || id)) : [];

  let nextIds = null;
  if (rawAssigned !== undefined) {
    const parsedAssigned = parseAssignedStudentsInput(rawAssigned);
    nextIds = await validateVideoAssignedStudents(req.user._id, v.course, parsedAssigned);
    v.assignedStudents = nextIds;
  }

  Object.assign(v, restBody);
  if (restBody.durationSec) v.durationSec = Math.round(restBody.durationSec);
  if (restBody.transcript !== undefined) {
    v.transcriptStatus = restBody.transcript.trim().length >= 40 ? 'completed' : 'none';
    v.transcribedAt = v.transcriptStatus === 'completed' ? new Date() : null;
  }
  await v.save();

  if (nextIds !== null && v.status === 'published') {
    const prevSet = new Set(prevIds);
    const nextSet = new Set(nextIds);
    const removedIds = hadExplicitStudents
      ? prevIds.filter((id) => !nextSet.has(id))
      : (await studentIdsOfCourse(v.course)).filter((id) => !nextSet.has(id));
    const addedIds = hadExplicitStudents ? nextIds.filter((id) => !prevSet.has(id)) : [];

    if (removedIds.length) {
      const quiz = await Quiz.findOne({ video: v._id }).select('_id').lean();
      if (quiz) {
        await QuizAttempt.deleteMany({ quiz: quiz._id, student: { $in: removedIds }, status: 'in_progress' });
      }
      emitToUsers(removedIds, 'assignment:changed', {
        type: 'video_unassigned',
        courseId: String(v.course),
        videoId: String(v._id),
      });
    }
    if (addedIds.length) {
      const payload = { videoId: String(v._id), courseId: String(v.course), title: v.title };
      emitToUsers(addedIds, 'video:published', payload);
      await notifyUsers(addedIds, {
        title: 'New video published',
        body: v.title,
        type: 'video_published',
        link: `/student/learn/${v.course}`,
        sender: req.user._id,
      });
      const quiz = await Quiz.findOne({ video: v._id, status: 'published' }).select('_id').lean();
      if (quiz) {
        emitToUsers(addedIds, 'quiz:published', { ...payload, quizId: String(quiz._id) });
      }
    }
  }

  await v.populate('assignedStudents', 'name email avatar');
  await logActivity(req.user, 'video_update', { entity: 'video', entityId: v._id, detail: v.title });
  res.json({ video: safeVideo(v) });
}));

trainerVideos.delete('/:id', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  const quiz = await Quiz.findOne({ video: v._id });
  if (quiz) {
    if (quiz.kind === 'video') {
      await Promise.all([QuizAttempt.deleteMany({ quiz: quiz._id }), quiz.deleteOne()]);
    } else {
      quiz.video = null;
      await quiz.save();
    }
  }
  await Promise.all([VideoProgress.deleteMany({ video: v._id }), StudyMaterial.updateMany({ video: v._id }, { $set: { video: null } })]);
  const targetStudents = await effectiveVideoStudentIds(v);
  await deleteStored(v.file);
  await v.deleteOne();
  emitToUser(String(req.user._id), 'video:deleted', { videoId: String(v._id), courseId: String(v.course) });
  emitToAdmins('video:deleted', { videoId: String(v._id), courseId: String(v.course) });
  emitToUsers(targetStudents, 'assignment:changed', { type: 'video_deleted', courseId: String(v.course), videoId: String(v._id) });
  await logActivity(req.user, 'video_delete', { entity: 'video', entityId: v._id, detail: v.title });
  res.json({ ok: true });
}));

trainerVideos.post('/:id/publish', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  if (req.body?.assignedStudents !== undefined) {
    const parsed = parseAssignedStudentsInput(req.body.assignedStudents);
    v.assignedStudents = await validateVideoAssignedStudents(req.user._id, v.course, parsed);
  }
  const independent = req.body?.independent === true || req.query?.independent === '1';
  if (independent) {
    await publishVideoOnly(req.user, v);
  } else {
    await publishVideoQuiz(req.user, v);
  }
  res.json({ video: safeVideo(v) });
}));
trainerVideos.post('/:id/unpublish', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  const independent = req.body?.independent === true || req.query?.independent === '1';
  if (independent) {
    v.status = 'draft';
    await v.save();
    emitToUsers(await effectiveVideoStudentIds(v), 'assignment:changed', { type: 'video_unpublished', courseId: String(v.course) });
    await logActivity(req.user, 'video_unpublish', { entity: 'video', entityId: v._id, detail: v.title });
  } else {
    await unpublishVideoQuiz(req.user, v);
  }
  res.json({ video: safeVideo(v) });
}));

trainerVideos.post('/:id/transcribe', asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  if (v.transcript && v.transcript.trim().length >= 40) {
    if (v.transcriptStatus !== 'completed') {
      v.transcriptStatus = 'completed';
      v.transcribedAt = v.transcribedAt || new Date();
      await v.save();
    }
    return res.json({ video: safeVideo(v), cached: true });
  }
  if (!geminiConfigured()) throw new ApiError(503, 'Gemini is not configured (GEMINI_API_KEY).');
  if (!v.file?.key || !geminiMimeFor(v.file.originalName)) {
    throw new ApiError(422, 'Video format is not supported for automatic transcription.');
  }
  v.transcriptStatus = 'pending';
  v.transcriptError = '';
  await v.save();
  queueVideoTranscript(v._id);
  res.status(202).json({ video: safeVideo(v), queued: true });
}));

trainerVideos.post('/:id/regenerate', validate(z.object({ transcript: z.string().max(60000).optional() })), asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  const existingQuiz = await Quiz.findOne({ video: v._id }).select('status').lean();
  if (existingQuiz?.status === 'published') throw new ApiError(409, 'Unpublish the quiz before regenerating it');
  if (v.quizStatus === 'generating') throw new ApiError(409, 'Quiz generation is already running');
  if (req.body.transcript !== undefined) v.transcript = req.body.transcript;
  v.quizStatus = 'generating';
  v.quizError = '';
  await v.save();
  queueVideoQuiz(v._id);
  res.json({ video: safeVideo(v) });
}));

trainerVideos.post('/:id/move', validate(z.object({ direction: z.enum(['up', 'down']) })), asyncHandler(async (req, res) => {
  const v = await ownVideo(req);
  const neighbour = await Video.findOne({ course: v.course, sequence: req.body.direction === 'up' ? { $lt: v.sequence } : { $gt: v.sequence } }).sort({ sequence: req.body.direction === 'up' ? -1 : 1 });
  if (!neighbour) return res.json({ ok: true });
  const a = v.sequence; v.sequence = neighbour.sequence; neighbour.sequence = a;
  await Promise.all([v.save(), neighbour.save()]);
  res.json({ ok: true });
}));

/* ---------------------------------------------------------------- admin monitoring */
adminVideos.use(authenticate, requireRole('admin'));

adminVideos.get('/', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.course) filter.course = mustId(req.query.course);
  if (req.query.trainer) filter.trainer = mustId(req.query.trainer);
  if (req.query.status && ['draft', 'published'].includes(String(req.query.status))) filter.status = String(req.query.status);
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  const videos = await Video.find(filter).populate('course', 'title').populate('trainer', 'name').sort({ createdAt: -1 }).limit(500).lean();
  const prog = await VideoProgress.aggregate([{ $match: { video: { $in: videos.map((v) => v._id) } } }, { $group: { _id: '$video', completed: { $sum: { $cond: ['$passed', 1, 0] } }, watched: { $sum: { $cond: ['$watchCompleted', 1, 0] } } } }]);
  const assigned = new Map();
  for (const cid of [...new Set(videos.map((v) => v.course?._id && String(v.course._id)).filter(Boolean))]) assigned.set(cid, (await studentIdsOfCourse(cid)).length);
  res.json({ items: videos.map((v) => {
    const p = prog.find((x) => String(x._id) === String(v._id));
    return {
      _id: v._id,
      title: v.title,
      chapterTitle: v.chapterTitle,
      course: v.course,
      trainer: v.trainer || (v.uploadedByName ? { name: `${v.uploadedByName} (deleted)` } : null),
      uploadedByName: v.uploadedByName || v.trainer?.name || '',
      isSpecialUpload: Boolean(v.isSpecialUpload),
      specialStatus: v.specialStatus || 'DRAFT',
      uploadError: v.uploadError || '',
      rejectionReason: v.rejectionReason || '',
      verifiedInR2: Boolean(v.verifiedInR2),
      durationSec: v.durationSec,
      status: v.status,
      quizStatus: v.quizStatus,
      createdAt: v.createdAt,
      publishedAt: v.publishedAt,
      streamUrl: `/api/videos/${v._id}/stream`,
      file: { originalName: v.file?.originalName, size: v.file?.size, mime: v.file?.mime, provider: v.file?.provider || 'local' },
      assignedStudents: Array.isArray(v.assignedStudents) ? v.assignedStudents.length : (assigned.get(String(v.course?._id)) || 0),
      completedStudents: p?.completed || 0,
      watchedStudents: p?.watched || 0,
    };
  }) });
}));

adminVideos.post('/repair', asyncHandler(async (req, res) => {
  const checkStorage = req.query.checkStorage !== '0';
  const result = await repairPublishedVideos({ checkStorage });
  await logActivity(req.user, 'video_repair', { entity: 'video', detail: `Checked ${result.checked} published videos; repaired ${result.repairedMetadata}, unpublished ${result.unpublishedMissingFile.length} broken` });
  res.json(result);
}));

adminVideos.get('/:id/preview', asyncHandler(async (req, res) => {
  const v = await Video.findById(mustId(req.params.id)).populate('course', 'title').populate('trainer', 'name');
  if (!v) throw new ApiError(404, 'Video not found');
  const check = await checkStoredExists(v.file);
  if (!check.ok) throw new ApiError(check.reason === 'storage_unconfigured' ? 503 : 404, check.message, check.reason.toUpperCase());
  const mediaToken = signMedia(req.user);
  res.json({
    video: { ...safeVideo(v), course: v.course, trainer: v.trainer },
    streamUrl: `/api/videos/${v._id}/stream`,
    mediaToken,
  });
}));

adminVideos.delete('/:id', asyncHandler(async (req, res) => {
  const v = await Video.findById(mustId(req.params.id));
  if (!v) throw new ApiError(404, 'Video not found');
  const quiz = await Quiz.findOne({ video: v._id });
  if (quiz) await Promise.all([QuizAttempt.deleteMany({ quiz: quiz._id }), quiz.deleteOne()]);
  await Promise.all([VideoProgress.deleteMany({ video: v._id }), StudyMaterial.updateMany({ video: v._id }, { $set: { video: null } })]);
  const targetStudents = await effectiveVideoStudentIds(v);
  await deleteStored(v.file);
  await v.deleteOne();
  emitToUser(String(v.trainer), 'video:deleted', { videoId: String(v._id), courseId: String(v.course) });
  emitToAdmins('video:deleted', { videoId: String(v._id), courseId: String(v.course) });
  emitToUsers(targetStudents, 'assignment:changed', { type: 'video_deleted', courseId: String(v.course), videoId: String(v._id) });
  await logActivity(req.user, 'video_delete', { entity: 'video', entityId: v._id, detail: v.title });
  res.json({ ok: true });
}));

adminVideos.get('/:id/progress', asyncHandler(async (req, res) => {
  const v = await Video.findById(mustId(req.params.id)).populate('course', 'title').populate('trainer', 'name');
  if (!v) throw new ApiError(404, 'Video not found');
  const ids = await effectiveVideoStudentIds(v);
  const [students, prog, attempts] = await Promise.all([User.find({ _id: { $in: ids } }).select('name email avatar'), VideoProgress.find({ video: v._id }).lean(), QuizAttempt.find({ video: v._id, status: 'submitted' }).lean()]);
  res.json({ video: safeVideo(v), students: students.map((s) => {
    const p = prog.find((x) => String(x.student) === String(s._id));
    const a = attempts.filter((x) => String(x.student) === String(s._id));
    return { student: s, watchedPct: p ? pct(Math.min(p.maxPosition, v.durationSec), v.durationSec) : 0, watchCompleted: Boolean(p?.watchCompleted), passed: Boolean(p?.passed), attempts: a.length, bestScore: a.length ? Math.max(...a.map((x) => x.marks)) : null, lastActivity: p?.updatedAt || null };
  }) });
}));

/* ---------------------------------------------------------------- protected streaming (all roles) */
streamRouter.get('/:id/stream', authenticate, asyncHandler(async (req, res) => {
  const v = await Video.findById(mustId(req.params.id));
  if (!v) throw new ApiError(404, 'Video not found');
  if (req.user.role === 'SPECIAL_UPLOAD_TRAINER') {
    if (!v.isSpecialUpload || String(v.uploadedBy) !== String(req.user._id)) {
      throw new ApiError(403, 'You do not have permission to stream this video');
    }
  } else if (req.user.role === 'trainer') {
    const isOwnSpecial =
      req.user.canUploadWithoutTeam &&
      (String(v.trainer) === String(req.user._id) || String(v.uploadedBy) === String(req.user._id));
    if (!isOwnSpecial) await assertTrainerOwnsCourse(req.user._id, v.course);
  } else if (req.user.role === 'student') {
    await assertStudentCanUseVideo(req.user._id, v._id); // enforced on the server, not just the UI
  }
  await sendStored(req, res, v.file);
}));
