import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { Course, courseTrainerIds } from '../models/Course.js';
import { Video, Quiz, QuizAttempt, VideoProgress, StudyMaterial } from '../models/Learning.js';
import { User } from '../models/User.js';
import { authenticate, requireRole, signMedia } from '../middleware/auth.js';
import { uploadVideo, cleanup } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId } from '../utils/http.js';
import { ensureSpecialUploadCourses } from '../config/specialCourses.js';
import { config, r2Enabled } from '../config/env.js';
import { studentIdsOfCourse } from '../services/access.js';
import { deleteStored } from '../services/storage.js';
import {
  buildObjectKey,
  presignR2Url,
  r2AbortMultipartUpload,
  r2CompleteMultipartUpload,
  r2CreateMultipartUpload,
  r2DeleteObject,
  r2HeadObject,
  r2PresignGet,
  r2PresignUploadPart,
  r2PutObject,
} from '../services/r2.js';
import { persistFile } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { emitToUser, emitToUsers, emitToAdmins } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';
import { passwordRule } from './profile.js';
import { publicUser } from './auth.js';

const router = Router();
router.use(authenticate, requireRole('SPECIAL_UPLOAD_TRAINER'));

const MAX_SPECIAL_VIDEO_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB (1-2 hour HD training videos)
const MULTIPART_THRESHOLD_BYTES = 20 * 1024 * 1024; // 20 MB
const MULTIPART_PART_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_VIDEO_EXT_RX = /\.(mp4|webm|mov|mkv|m4v)$/i;
const ALLOWED_IMAGE_EXT_RX = /\.(png|jpe?g|webp)$/i;

function pushHistory(video, status, note, by) {
  video.specialStatus = status;
  video.specialStatusHistory = video.specialStatusHistory || [];
  video.specialStatusHistory.push({ status, note: note || '', by: by || null, at: new Date() });
}

async function getPermittedCourseMap() {
  const linked = await ensureSpecialUploadCourses();
  return new Map(linked.map((c) => [c.courseId, c]));
}

async function resolveActiveCourseTrainers(courseDoc) {
  const ids = courseTrainerIds(courseDoc);
  if (!ids.length) return [];
  return User.find({ _id: { $in: ids }, role: 'trainer', status: 'active' })
    .select('name email avatar')
    .lean();
}

function requirePasswordChanged(req, _res, next) {
  if (req.user?.mustChangePassword) {
    return next(new ApiError(403, 'You must change your initial password before accessing the upload portal.', 'MUST_CHANGE_PASSWORD'));
  }
  return next();
}

/* ------------------------------------------------------------------ Force Password Change */
const changePwSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: passwordRule,
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match',
});

router.post('/change-password', validate(changePwSchema), asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id).select('+passwordHash');
  if (!u) throw new ApiError(404, 'Account not found');
  if (!(await u.verifyPassword(req.body.currentPassword))) {
    throw new ApiError(400, 'Current password is incorrect');
  }
  if (req.body.currentPassword === req.body.newPassword) {
    throw new ApiError(400, 'Choose a new password different from the current one');
  }
  u.passwordHash = await User.hash(req.body.newPassword);
  u.mustChangePassword = false;
  await u.save();
  await logActivity(u, 'password_change', { entity: 'user', entityId: u._id, detail: 'Special uploader initial/profile password updated' });
  res.json({ ok: true, user: await publicUser(u) });
}));

/* All routes below require initial password change to be completed */
router.use(requirePasswordChanged);

/* ------------------------------------------------------------------ Dashboard */
router.get('/dashboard', asyncHandler(async (req, res) => {
  const courseMap = await getPermittedCourseMap();
  const videos = await Video.find({ uploadedBy: req.user._id, isSpecialUpload: true })
    .populate('course', 'title code')
    .populate('trainer', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const totalCourses = courseMap.size;
  const totalUploaded = videos.filter((v) => !['UPLOADING', 'UPLOAD_FAILED'].includes(v.specialStatus)).length;
  const awaitingTrainerReview = videos.filter((v) => ['UPLOADED', 'AWAITING_TRAINER_REVIEW', 'AWAITING_TRAINER_ASSIGNMENT'].includes(v.specialStatus)).length;
  const receivedByTrainers = videos.filter((v) => ['AWAITING_TRAINER_REVIEW', 'TRAINER_REVIEWED', 'QUIZ_ADDED', 'READY_TO_PUBLISH', 'PUBLISHED_TO_STUDENTS'].includes(v.specialStatus)).length;
  const publishedToStudents = videos.filter((v) => v.specialStatus === 'PUBLISHED_TO_STUDENTS' || v.status === 'published').length;
  const failedUploads = videos.filter((v) => ['UPLOAD_FAILED', 'PROCESSING_FAILED'].includes(v.specialStatus)).length;

  res.json({
    stats: {
      totalCourses,
      totalUploaded,
      awaitingTrainerReview,
      receivedByTrainers,
      publishedToStudents,
      failedUploads,
    },
    recentVideos: videos.slice(0, 10).map((v) => ({
      _id: v._id,
      title: v.title,
      chapterTitle: v.chapterTitle,
      durationSec: v.durationSec,
      sequence: v.sequence,
      status: v.status,
      specialStatus: v.specialStatus,
      uploadError: v.uploadError,
      rejectionReason: v.rejectionReason,
      course: v.course,
      trainer: v.trainer,
      createdAt: v.createdAt,
      publishedAt: v.publishedAt,
    })),
  });
}));

/* ------------------------------------------------------------------ 13 Courses */
router.get('/courses', asyncHandler(async (req, res) => {
  const linked = await ensureSpecialUploadCourses();
  const cIds = linked.map((c) => c.course._id);
  const [allCourses, myVideos] = await Promise.all([
    Course.find({ _id: { $in: cIds } }).populate('trainer', 'name email avatar role status').populate('trainers', 'name email avatar role status').lean(),
    Video.find({ uploadedBy: req.user._id, isSpecialUpload: true, course: { $in: cIds } })
      .select('course specialStatus status')
      .lean(),
  ]);

  const byId = new Map(allCourses.map((c) => [String(c._id), c]));
  const items = linked.map((spec) => {
    const c = byId.get(spec.courseId) || spec.course;
    const rawTrainers = [
      ...(Array.isArray(c.trainers) ? c.trainers : []),
      ...(c.trainer ? [c.trainer] : []),
    ];
    const seen = new Set();
    const assignedTrainers = [];
    for (const t of rawTrainers) {
      const id = String(t?._id || t || '');
      if (!id || seen.has(id) || t?.role !== 'trainer' || t?.status !== 'active') continue;
      seen.add(id);
      assignedTrainers.push({ _id: id, name: t.name, email: t.email, avatar: t.avatar });
    }
    const vids = myVideos.filter((v) => String(v.course) === spec.courseId);
    return {
      _id: spec.courseId,
      order: spec.order,
      slug: spec.slug,
      code: c.code || spec.code,
      title: c.title || spec.title,
      description: c.description || spec.description,
      assignedTrainers,
      stats: {
        total: vids.length,
        published: vids.filter((v) => v.specialStatus === 'PUBLISHED_TO_STUDENTS' || v.status === 'published').length,
        awaitingReview: vids.filter((v) => ['AWAITING_TRAINER_REVIEW', 'AWAITING_TRAINER_ASSIGNMENT'].includes(v.specialStatus)).length,
        failed: vids.filter((v) => ['UPLOAD_FAILED', 'PROCESSING_FAILED'].includes(v.specialStatus)).length,
      },
    };
  });

  res.json({ items });
}));

router.get('/courses/:courseId', asyncHandler(async (req, res) => {
  const courseId = mustId(req.params.courseId, 'course ID');
  const courseMap = await getPermittedCourseMap();
  const spec = courseMap.get(courseId);
  if (!spec) throw new ApiError(403, 'You are not authorized to access this course.');

  const course = await Course.findById(courseId)
    .populate('trainer', 'name email avatar role status')
    .populate('trainers', 'name email avatar role status')
    .lean();
  if (!course) throw new ApiError(404, 'Course not found');

  const assignedTrainers = await resolveActiveCourseTrainers(course);
  const videos = await Video.find({ course: courseId, uploadedBy: req.user._id, isSpecialUpload: true })
    .populate('trainer', 'name email')
    .sort({ sequence: 1, createdAt: -1 })
    .lean();

  const quizzes = await Quiz.find({ video: { $in: videos.map((v) => v._id) } })
    .select('video status questions')
    .lean();

  const lastSeqDoc = await Video.findOne({ course: courseId }).sort({ sequence: -1 }).select('sequence').lean();

  res.json({
    course: {
      _id: String(course._id),
      title: course.title,
      code: course.code || spec.code,
      description: (course.description && course.description.length <= 160) ? course.description : spec.description,
      slug: spec.slug,
      order: spec.order,
    },
    assignedTrainers,
    nextSequence: (lastSeqDoc?.sequence || 0) + 1,
    videos: videos.map((v) => {
      const q = quizzes.find((x) => String(x.video) === String(v._id));
      return {
        _id: v._id,
        title: v.title,
        description: v.description,
        chapterTitle: v.chapterTitle,
        sequence: v.sequence,
        durationSec: v.durationSec,
        status: v.status,
        specialStatus: v.specialStatus,
        specialStatusHistory: v.specialStatusHistory || [],
        uploadError: v.uploadError || '',
        rejectionReason: v.rejectionReason || '',
        verifiedInR2: Boolean(v.verifiedInR2),
        trainer: v.trainer,
        file: v.file ? { originalName: v.file.originalName, mime: v.file.mime, size: v.file.size, provider: v.file.provider } : null,
        thumbnailUrl: v.thumbnail?.key && v.thumbnail.provider === 'r2' ? `/api/storage/public?key=${encodeURIComponent(v.thumbnail.key)}` : '',
        quiz: q ? { _id: q._id, status: q.status, questionCount: q.questions?.length || 0 } : null,
        streamUrl: `/api/videos/${v._id}/stream`,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
        publishedAt: v.publishedAt,
      };
    }),
  });
}));

/* ------------------------------------------------------------------ Preview */
router.get('/videos/:id/preview', asyncHandler(async (req, res) => {
  const v = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true })
    .populate('course', 'title')
    .lean();
  if (!v) throw new ApiError(404, 'Video not found');
  if (!v.file?.key) throw new ApiError(422, 'Video file is not available in storage');
  res.json({
    streamUrl: `/api/videos/${v._id}/stream`,
    mediaToken: signMedia(req.user),
    video: { _id: v._id, title: v.title, chapterTitle: v.chapterTitle, durationSec: v.durationSec, specialStatus: v.specialStatus, course: v.course },
  });
}));

router.get('/videos/:id/status', asyncHandler(async (req, res) => {
  const v = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true })
    .populate('trainer', 'name email')
    .lean();
  if (!v) throw new ApiError(404, 'Video not found');
  res.json({
    _id: v._id,
    status: v.status,
    specialStatus: v.specialStatus,
    verifiedInR2: Boolean(v.verifiedInR2),
    uploadError: v.uploadError || '',
    rejectionReason: v.rejectionReason || '',
    specialStatusHistory: v.specialStatusHistory || [],
    trainer: v.trainer,
  });
}));

/* ------------------------------------------------------------------ Upload Init / Part / Complete / Fail / Retry */
const initUploadSchema = z.object({
  courseId: z.string().min(1),
  title: z.string().trim().min(2, 'Video title is required').max(200),
  description: z.string().trim().max(4000).optional().default(''),
  chapterTitle: z.string().trim().min(1, 'Course module / topic is required').max(160),
  durationSec: z.coerce.number().int().min(1).max(60 * 60 * 12).default(60),
  sequence: z.coerce.number().int().min(1).max(10000).optional(),
  originalName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(150).default('video/mp4'),
  fileSize: z.coerce.number().int().min(1, 'File cannot be empty').max(MAX_SPECIAL_VIDEO_BYTES, 'Video exceeds maximum allowed size (5 GB)'),
  hasThumbnail: z.boolean().optional().default(false),
  thumbnailName: z.string().trim().max(255).optional().default(''),
  thumbnailType: z.string().trim().max(100).optional().default('image/jpeg'),
});

async function prepareUploadForVideo(video, { courseId, originalName, contentType, fileSize, hasThumbnail, thumbnailName, thumbnailType }) {
  const key = buildObjectKey({ kind: 'video', courseId, originalName });
  let thumbnailUpload = null;

  if (r2Enabled()) {
    if (hasThumbnail && thumbnailName && ALLOWED_IMAGE_EXT_RX.test(thumbnailName)) {
      const thumbKey = buildObjectKey({ kind: 'image', courseId, originalName: thumbnailName });
      video.thumbnail = { provider: 'r2', key: thumbKey, url: thumbKey, originalName: thumbnailName, mime: thumbnailType || 'image/jpeg', size: 0 };
      thumbnailUpload = {
        key: thumbKey,
        uploadUrl: presignR2Url({ method: 'PUT', key: thumbKey, expiresIn: 3600 }),
      };
    }

    if (fileSize > MULTIPART_THRESHOLD_BYTES) {
      const { uploadId } = await r2CreateMultipartUpload({ key, contentType, originalName });
      video.r2UploadId = uploadId;
      video.file = { provider: 'r2', key, url: key, originalName, mime: contentType, size: fileSize };
      await video.save();
      return {
        mode: 'multipart',
        videoId: String(video._id),
        uploadId,
        key,
        partSize: MULTIPART_PART_SIZE,
        thumbnailUpload,
      };
    }

    video.r2UploadId = '';
    video.file = { provider: 'r2', key, url: key, originalName, mime: contentType, size: fileSize };
    await video.save();
    return {
      mode: 'single',
      videoId: String(video._id),
      uploadUrl: presignR2Url({ method: 'PUT', key, expiresIn: 3600 }),
      key,
      thumbnailUpload,
    };
  }

  video.r2UploadId = '';
  video.file = { provider: 'local', key: '', url: '', originalName, mime: contentType, size: fileSize };
  await video.save();
  return {
    mode: 'local',
    videoId: String(video._id),
    key: '',
    thumbnailUpload: null,
  };
}

router.post('/videos/init', validate(initUploadSchema), asyncHandler(async (req, res) => {
  const data = req.body;
  const courseId = mustId(data.courseId, 'course ID');
  const courseMap = await getPermittedCourseMap();
  if (!courseMap.has(courseId)) {
    throw new ApiError(403, 'You can only upload videos to the 13 permitted courses.');
  }

  if (!ALLOWED_VIDEO_EXT_RX.test(data.originalName) && !/^video\//i.test(data.contentType)) {
    throw new ApiError(400, 'Unsupported video format. Please upload MP4, WebM, MOV, or MKV.');
  }

  // Prevent duplicate rapid submissions
  const recentDup = await Video.findOne({
    course: courseId,
    uploadedBy: req.user._id,
    isSpecialUpload: true,
    title: data.title,
    'file.size': data.fileSize,
    specialStatus: 'UPLOADING',
    createdAt: { $gte: new Date(Date.now() - 30000) },
  }).lean();
  if (recentDup) {
    throw new ApiError(409, 'An upload for this video is already in progress.');
  }

  const course = await Course.findById(courseId).lean();
  if (!course) throw new ApiError(404, 'Course not found');
  const activeTrainers = await resolveActiveCourseTrainers(course);
  const lastSeqDoc = await Video.findOne({ course: courseId }).sort({ sequence: -1 }).select('sequence').lean();
  const sequence = data.sequence || (lastSeqDoc?.sequence || 0) + 1;

  const video = new Video({
    course: courseId,
    trainer: activeTrainers[0]?._id || null,
    assignedTrainerIds: activeTrainers.map((t) => t._id),
    uploadedBy: req.user._id,
    uploadedByName: req.user.name,
    uploaderRole: 'SPECIAL_UPLOAD_TRAINER',
    uploaderEmail: req.user.email,
    isSpecialUpload: true,
    chapterTitle: data.chapterTitle,
    title: data.title,
    description: data.description,
    sequence,
    durationSec: Math.round(data.durationSec || 60),
    status: 'draft',
    verifiedInR2: false,
  });
  pushHistory(video, 'UPLOADING', 'Upload initiated', req.user._id);

  const instructions = await prepareUploadForVideo(video, {
    courseId,
    originalName: data.originalName,
    contentType: data.contentType,
    fileSize: data.fileSize,
    hasThumbnail: data.hasThumbnail,
    thumbnailName: data.thumbnailName,
    thumbnailType: data.thumbnailType,
  });

  res.status(201).json(instructions);
}));

router.post('/videos/:id/part-url', validate(z.object({
  partNumber: z.coerce.number().int().min(1).max(10000),
})), asyncHandler(async (req, res) => {
  if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');
  if (!video.r2UploadId || !video.file?.key) throw new ApiError(400, 'Multipart upload is not initialized for this video');
  const url = r2PresignUploadPart({ key: video.file.key, uploadId: video.r2UploadId, partNumber: req.body.partNumber });
  res.json({ url, partNumber: req.body.partNumber });
}));

const completeSchema = z.object({
  mode: z.enum(['single', 'multipart']).default('single'),
  parts: z.array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) })).optional().default([]),
  thumbnailUploaded: z.boolean().optional().default(false),
});

async function finalizeSuccessfulUpload(video, uploaderUser) {
  const course = await Course.findById(video.course).lean();
  const activeTrainers = course ? await resolveActiveCourseTrainers(course) : [];
  const trainerIds = activeTrainers.map((t) => String(t._id));

  video.trainer = activeTrainers[0]?._id || null;
  video.assignedTrainerIds = activeTrainers.map((t) => t._id);
  video.r2UploadId = '';
  video.uploadError = '';
  video.status = 'draft';

  pushHistory(video, 'UPLOADED', 'Video verified in storage', uploaderUser._id);

  if (trainerIds.length > 0) {
    pushHistory(video, 'AWAITING_TRAINER_REVIEW', `Delivered to ${activeTrainers.map((t) => t.name).join(', ')}`, uploaderUser._id);
  } else {
    pushHistory(video, 'AWAITING_TRAINER_ASSIGNMENT', 'No active trainer assigned to this course yet', uploaderUser._id);
  }
  await video.save();

  // Notifications
  await notifyUsers([uploaderUser._id], {
    title: 'Video uploaded successfully',
    body: `"${video.title}" was uploaded to ${course?.title || 'course'} and verified.`,
    type: 'video_uploaded',
    link: `/special-upload/courses/${video.course}`,
    sender: uploaderUser._id,
  });

  if (trainerIds.length > 0) {
    await notifyUsers(trainerIds, {
      title: 'New video received from Special Uploader',
      body: `${uploaderUser.name} uploaded "${video.title}" for ${course?.title || 'your course'}.`,
      type: 'special_video_received',
      link: '/trainer/videos',
      sender: uploaderUser._id,
    });
    emitToUsers(trainerIds, 'special-video:received', {
      videoId: String(video._id),
      courseId: String(video.course),
      title: video.title,
      uploadedBy: uploaderUser.name,
    });
  } else {
    const admins = await User.find({ role: 'admin', status: 'active' }).select('_id').lean();
    const adminIds = admins.map((a) => String(a._id));
    await notifyUsers(adminIds, {
      title: 'Special upload awaiting trainer assignment',
      body: `"${video.title}" was uploaded to ${course?.title || 'a course'} which has no assigned trainer.`,
      type: 'awaiting_trainer_assignment',
      link: '/admin/videos',
      sender: uploaderUser._id,
    });
    emitToAdmins('special-video:awaiting-trainer', { videoId: String(video._id), courseId: String(video.course) });
  }

  emitToUser(String(uploaderUser._id), 'special-video:updated', { videoId: String(video._id), specialStatus: video.specialStatus });
  emitToAdmins('video:new', { videoId: String(video._id), courseId: String(video.course), isSpecialUpload: true });
  await logActivity(uploaderUser, 'special_video_upload', { entity: 'video', entityId: video._id, detail: `${video.title} (${course?.title || video.course})` });
  return video;
}

router.post('/videos/:id/complete', validate(completeSchema), asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');

  if (req.body.mode === 'multipart') {
    if (!video.r2UploadId) throw new ApiError(400, 'Multipart upload session not found');
    if (!req.body.parts.length) throw new ApiError(400, 'Multipart parts are required');
    await r2CompleteMultipartUpload({ key: video.file.key, uploadId: video.r2UploadId, parts: req.body.parts });
  }

  // Verify the file actually exists in Cloudflare R2 before marking uploaded
  if (video.file?.provider === 'r2') {
    const head = await r2HeadObject(video.file.key);
    if (!head.exists || !head.size) {
      video.verifiedInR2 = false;
      video.uploadError = 'R2 verification failed: uploaded object was not found or is empty.';
      pushHistory(video, 'UPLOAD_FAILED', video.uploadError, req.user._id);
      await video.save();
      throw new ApiError(422, video.uploadError);
    }
    video.file.size = head.size;
    video.verifiedInR2 = true;
  }

  if (req.body.thumbnailUploaded && video.thumbnail?.key && video.thumbnail.provider === 'r2') {
    const tHead = await r2HeadObject(video.thumbnail.key);
    if (tHead.exists) {
      video.thumbnail.size = tHead.size;
    } else {
      video.thumbnail = undefined;
    }
  } else if (!req.body.thumbnailUploaded) {
    video.thumbnail = undefined;
  }

  await finalizeSuccessfulUpload(video, req.user);
  res.json({ ok: true, video: { _id: video._id, status: video.status, specialStatus: video.specialStatus, verifiedInR2: video.verifiedInR2 } });
}));

const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
}).single('chunk');

router.post('/videos/:id/relay-single', (req, res, next) => uploadVideo(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  try {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    if (!file) throw new ApiError(400, 'Choose a video file to upload');
    const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
    if (!video) throw new ApiError(404, 'Video not found');
    if (!video.file?.key) throw new ApiError(400, 'R2 object key is not initialized');
    const put = await r2PutObject({
      key: video.file.key,
      filePath: file.path,
      contentType: video.file.mime || file.mimetype || 'video/mp4',
      originalName: video.file.originalName || file.originalname,
      size: file.size,
    });
    res.json({ ok: true, etag: put.etag || '' });
  } finally {
    await cleanup(file);
  }
}));

router.post('/videos/:id/relay-part/:partNumber', (req, res, next) => chunkUpload(req, res, next), asyncHandler(async (req, res) => {
  if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
  const partNumber = Number(req.params.partNumber);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
    throw new ApiError(400, 'Invalid part number');
  }
  if (!req.file?.buffer) throw new ApiError(400, 'Missing upload chunk');
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');
  if (!video.r2UploadId || !video.file?.key) throw new ApiError(400, 'Multipart upload is not initialized for this video');

  const url = r2PresignUploadPart({ key: video.file.key, uploadId: video.r2UploadId, partNumber });
  const r2Res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: req.file.buffer,
  });
  if (!r2Res.ok) {
    const errText = await r2Res.text().catch(() => '');
    throw new Error(`R2 part ${partNumber} upload failed (${r2Res.status}): ${errText.slice(0, 200)}`);
  }
  const etag = (r2Res.headers.get('etag') || '').replace(/"/g, '') || `part-${partNumber}`;
  res.json({ ok: true, partNumber, etag });
}));

router.post('/videos/:id/relay-thumbnail', (req, res, next) => chunkUpload(req, res, next), asyncHandler(async (req, res) => {
  if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
  if (!req.file?.buffer) throw new ApiError(400, 'Missing thumbnail file');
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');
  if (!video.thumbnail?.key) throw new ApiError(400, 'Thumbnail key is not initialized');
  await r2PutObject({
    key: video.thumbnail.key,
    buffer: req.file.buffer,
    contentType: video.thumbnail.mime || req.file.mimetype || 'image/jpeg',
    originalName: video.thumbnail.originalName || req.file.originalname,
  });
  res.json({ ok: true });
}));

/* Fallback local upload only when R2 is not configured (dev/test) */
router.post('/videos/:id/local-upload', (req, res, next) => uploadVideo(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  try {
    if (r2Enabled()) throw new ApiError(400, 'Direct R2 upload is enabled; use presigned upload endpoints.');
    if (!file) throw new ApiError(400, 'Choose a video file to upload');
    const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
    if (!video) throw new ApiError(404, 'Video not found');
    const stored = await persistFile(file, { kind: 'video', keepTemp: false, courseId: video.course });
    video.file = stored;
    video.verifiedInR2 = false;
    await finalizeSuccessfulUpload(video, req.user);
    res.json({ ok: true, video: { _id: video._id, status: video.status, specialStatus: video.specialStatus } });
  } catch (e) {
    await cleanup(file);
    throw e;
  }
}));

router.post('/videos/:id/fail', validate(z.object({
  reason: z.string().trim().max(500).optional().default('Upload interrupted or failed'),
})), asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');

  if (video.r2UploadId && video.file?.key && r2Enabled()) {
    await r2AbortMultipartUpload({ key: video.file.key, uploadId: video.r2UploadId }).catch(() => {});
    video.r2UploadId = '';
  }

  video.uploadError = req.body.reason;
  pushHistory(video, 'UPLOAD_FAILED', req.body.reason, req.user._id);
  await video.save();

  await notifyUsers([req.user._id], {
    title: 'Video upload failed',
    body: `"${video.title}" failed to upload: ${req.body.reason}`,
    type: 'upload_failed',
    link: `/special-upload/courses/${video.course}`,
    sender: req.user._id,
  });

  res.json({ ok: true, specialStatus: video.specialStatus });
}));

router.post('/videos/:id/retry', validate(z.object({
  fileSize: z.coerce.number().int().min(1).max(MAX_SPECIAL_VIDEO_BYTES).optional(),
  originalName: z.string().trim().min(1).max(255).optional(),
  contentType: z.string().trim().min(1).max(150).optional(),
})), asyncHandler(async (req, res) => {
  const video = await Video.findOne({ _id: mustId(req.params.id), uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');
  if (!['UPLOAD_FAILED', 'PROCESSING_FAILED'].includes(video.specialStatus)) {
    throw new ApiError(409, 'Only failed uploads can be retried');
  }

  const originalName = req.body.originalName || video.file?.originalName || 'video.mp4';
  const contentType = req.body.contentType || video.file?.mime || 'video/mp4';
  const fileSize = req.body.fileSize || video.file?.size || 1;

  video.uploadError = '';
  video.verifiedInR2 = false;
  pushHistory(video, 'UPLOADING', 'Upload retry initiated', req.user._id);

  const instructions = await prepareUploadForVideo(video, {
    courseId: String(video.course),
    originalName,
    contentType,
    fileSize,
    hasThumbnail: false,
  });

  res.json(instructions);
}));

router.delete('/videos/:id', asyncHandler(async (req, res) => {
  const videoId = mustId(req.params.id, 'video ID');
  const video = await Video.findOne({ _id: videoId, uploadedBy: req.user._id, isSpecialUpload: true });
  if (!video) throw new ApiError(404, 'Video not found');

  const courseMap = await getPermittedCourseMap();
  if (!courseMap.has(String(video.course))) {
    throw new ApiError(403, 'You are not authorized to delete videos from this course.');
  }

  // 1. Clean up linked video quiz, attempts, student watch progress, and study material references
  const quiz = await Quiz.findOne({ video: video._id });
  if (quiz) {
    if (quiz.kind === 'video') {
      await Promise.all([QuizAttempt.deleteMany({ quiz: quiz._id }), quiz.deleteOne()]);
    } else {
      quiz.video = null;
      await quiz.save();
    }
  }
  await Promise.all([
    VideoProgress.deleteMany({ video: video._id }),
    StudyMaterial.updateMany({ video: video._id }, { $set: { video: null } }),
  ]);

  // 2. Delete video & thumbnail objects from Cloudflare R2 (or local storage) safely
  let r2CleanupPending = false;
  let r2CleanupError = '';
  if (video.r2UploadId && video.file?.key && r2Enabled()) {
    await r2AbortMultipartUpload({ key: video.file.key, uploadId: video.r2UploadId }).catch(() => {});
  }
  if (video.file?.provider === 'r2' && video.file?.key) {
    if (r2Enabled()) {
      try {
        await r2DeleteObject(video.file.key);
        const head = await r2HeadObject(video.file.key);
        if (head.exists) {
          r2CleanupPending = true;
          r2CleanupError = 'R2 object still present after delete';
        }
      } catch (err) {
        r2CleanupPending = true;
        r2CleanupError = err?.message || 'R2 delete failed';
      }
    }
  } else if (video.file?.key) {
    await deleteStored(video.file).catch(() => {});
  }

  if (video.thumbnail?.provider === 'r2' && video.thumbnail?.key && r2Enabled()) {
    await r2DeleteObject(video.thumbnail.key).catch(() => {});
  } else if (video.thumbnail?.key) {
    await deleteStored(video.thumbnail).catch(() => {});
  }

  // 3. Remove video record immediately so no portal or playback URL can access it
  const courseId = String(video.course);
  const trainerIds = [...new Set([
    ...(video.trainer ? [String(video.trainer)] : []),
    ...((video.assignedTrainerIds || []).map(String)),
  ])];
  const videoTitle = video.title;
  const r2Key = video.file?.key || '';
  await video.deleteOne();

  // 4. Synchronize Special Uploader, Trainer, Student, and Admin portals in real time
  const studentIds = await studentIdsOfCourse(courseId);
  const payload = { videoId: String(videoId), courseId, deleted: true };
  emitToUser(String(req.user._id), 'special-video:updated', payload);
  if (trainerIds.length) emitToUsers(trainerIds, 'video:deleted', payload);
  emitToAdmins('video:deleted', payload);
  if (studentIds.length) {
    emitToUsers(studentIds, 'assignment:changed', { type: 'video_deleted', courseId, videoId: String(videoId) });
    emitToUsers(studentIds, 'video:deleted', payload);
  }

  // 5. Record audit log (and retryable R2 cleanup note if R2 deletion failed)
  await logActivity(req.user, 'special_video_delete', {
    entity: 'video',
    entityId: videoId,
    detail: `${videoTitle} (course: ${courseId}, key: ${r2Key || 'none'}${r2CleanupPending ? `, r2CleanupPending: ${r2CleanupError}` : ''})`,
  });
  if (r2CleanupPending) {
    await logActivity(req.user, 'r2_cleanup_pending', {
      entity: 'video',
      entityId: videoId,
      detail: JSON.stringify({ key: r2Key, courseId, error: r2CleanupError }),
    });
  }

  res.json({ ok: true, videoId: String(videoId), r2CleanupPending });
}));

export default router;
