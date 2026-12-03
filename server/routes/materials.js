import { Router } from 'express';
import { z } from 'zod';
import path from 'path';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { StudyMaterial, Video } from '../models/Learning.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadMaterial, cleanup } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId } from '../utils/http.js';
import {
  assertTrainerOwnsCourse,
  assertTrainerCanUploadToCourse,
  assertStudentHasCourse,
  courseIdsOfStudent,
  studentIdsOfCourse,
  validateTrainerCourseStudents,
  isStudentAssignedToMaterial,
  studentMaterialFilter,
  effectiveMaterialStudentIds,
} from '../services/access.js';
import { persistFile, deleteStored, sendStored } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUsers } from '../services/realtime.js';

const router = Router();
router.use(authenticate);

const typeOf = (name) => {
  const e = path.extname(name).toLowerCase();
  if (e === '.pdf') return 'pdf';
  if (['.ppt', '.pptx'].includes(e)) return 'presentation';
  if (['.doc', '.docx', '.txt', '.md'].includes(e)) return 'document';
  return 'other';
};
const meta = z.object({
  courseId: z.string(),
  videoId: z.string().optional().or(z.literal('')),
  title: z.string().trim().min(2, 'Title is required').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  assignedStudents: z.union([z.array(z.string()), z.string()]).optional(),
});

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
const view = (m) => { const o = m.toObject ? m.toObject() : m; return { ...o, file: { originalName: o.file?.originalName, size: o.file?.size, mime: o.file?.mime }, url: `/api/materials/${o._id}/file` }; };

async function assertTrainerOwnsMaterial(user, m) {
  if (
    user.canUploadWithoutTeam &&
    (String(m.trainer) === String(user._id) || String(m.uploadedBy) === String(user._id))
  ) {
    return;
  }
  await assertTrainerOwnsCourse(user._id, m.course);
}

router.get('/', asyncHandler(async (req, res) => {
  const filter = {};
  let myCourseIds = [];
  if (req.user.role === 'trainer') {
    myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
    if (req.user.canUploadWithoutTeam) {
      filter.$or = [{ course: { $in: myCourseIds } }, { trainer: req.user._id }, { uploadedBy: req.user._id }];
    } else {
      filter.course = { $in: myCourseIds };
    }
  }
  else if (req.user.role === 'student') {
    filter.course = { $in: await courseIdsOfStudent(req.user._id) };
    Object.assign(filter, studentMaterialFilter(req.user._id));
  }
  if (req.query.course) {
    const cid = mustId(req.query.course);
    if (req.user.role === 'trainer') await assertTrainerCanUploadToCourse(req.user, cid);
    const assignedToTrainer = myCourseIds.some((id) => String(id) === cid);
    if (req.user.role === 'trainer' && req.user.canUploadWithoutTeam && !assignedToTrainer) {
      filter.$or = [{ course: cid, trainer: req.user._id }, { course: cid, uploadedBy: req.user._id }];
    } else {
      delete filter.$or;
      filter.course = cid;
    }
  }
  if (req.user.role === 'student' && req.query.course) await assertStudentHasCourse(req.user._id, req.query.course);
  let q = StudyMaterial.find(filter).populate('course', 'title').populate('video', 'title chapterTitle').sort({ createdAt: -1 }).limit(500);
  if (req.user.role !== 'student') {
    q = q.populate('assignedStudents', 'name email avatar');
  }
  const items = await q.lean();
  res.json({ items: items.map(view) });
}));

router.post('/', requireRole('trainer'), (req, res, next) => uploadMaterial(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  try {
    if (!file) throw new ApiError(400, 'Choose a file to upload');
    const b = meta.parse(req.body);
    await assertTrainerCanUploadToCourse(req.user, mustId(b.courseId, 'course ID'));
    const parsedAssigned = parseAssignedStudentsInput(req.body.assignedStudents);
    const assignedStudents = parsedAssigned !== undefined
      ? await validateTrainerCourseStudents(req.user._id, b.courseId, parsedAssigned)
      : undefined;
    let video = null;
    if (b.videoId) {
      video = await Video.findOne({ _id: mustId(b.videoId, 'video'), course: b.courseId });
      if (!video) throw new ApiError(400, 'Select a video from this course');
    }
    const stored = await persistFile(file, { kind: 'material', courseId: b.courseId });
    const m = await StudyMaterial.create({
      course: b.courseId,
      trainer: req.user._id,
      uploadedBy: req.user._id,
      uploadedByName: req.user.name,
      video: video?._id || null,
      chapterTitle: video?.chapterTitle || '',
      title: b.title,
      description: b.description,
      type: typeOf(file.originalname),
      file: stored,
      ...(assignedStudents !== undefined ? { assignedStudents } : {}),
    });
    const recipients = await effectiveMaterialStudentIds(m);
    emitToUsers(recipients, 'material:new', { materialId: String(m._id), courseId: b.courseId });
    await notifyUsers(recipients, { title: 'New study material', body: m.title, type: 'material', link: '/student/materials', sender: req.user._id });
    await logActivity(req.user, 'material_upload', { entity: 'material', entityId: m._id, detail: m.title });
    await m.populate('assignedStudents', 'name email avatar');
    res.status(201).json({ material: view(m) });
  } catch (e) { await cleanup(file); throw e; }
}));

router.patch('/:id', requireRole('trainer'), validate(meta.partial().omit({ courseId: true })), asyncHandler(async (req, res) => {
  const m = await StudyMaterial.findById(mustId(req.params.id));
  if (!m) throw new ApiError(404, 'Material not found');
  await assertTrainerOwnsMaterial(req.user, m);
  const { videoId, assignedStudents: rawAssigned, ...rest } = req.body;
  const hadExplicit = Array.isArray(m.assignedStudents);
  const prevIds = hadExplicit ? m.assignedStudents.map((id) => String(id?._id || id)) : [];

  let nextIds = null;
  if (rawAssigned !== undefined) {
    const parsed = parseAssignedStudentsInput(rawAssigned);
    nextIds = await validateTrainerCourseStudents(req.user._id, m.course, parsed);
    m.assignedStudents = nextIds;
  }

  Object.assign(m, rest);
  if (videoId !== undefined) {
    const v = videoId ? await Video.findOne({ _id: mustId(videoId, 'video'), course: m.course }) : null;
    if (videoId && !v) throw new ApiError(400, 'Select a video from this course');
    m.video = v?._id || null; m.chapterTitle = v?.chapterTitle || '';
  }
  await m.save();

  if (nextIds !== null) {
    const prevSet = new Set(prevIds);
    const nextSet = new Set(nextIds);
    const removedIds = hadExplicit
      ? prevIds.filter((id) => !nextSet.has(id))
      : (await studentIdsOfCourse(m.course)).filter((id) => !nextSet.has(id));
    const addedIds = hadExplicit ? nextIds.filter((id) => !prevSet.has(id)) : [];
    if (removedIds.length) {
      emitToUsers(removedIds, 'assignment:changed', { type: 'material_unassigned', courseId: String(m.course), materialId: String(m._id) });
    }
    if (addedIds.length) {
      emitToUsers(addedIds, 'material:new', { materialId: String(m._id), courseId: String(m.course) });
      await notifyUsers(addedIds, { title: 'New study material', body: m.title, type: 'material', link: '/student/materials', sender: req.user._id });
    }
  }

  await m.populate('assignedStudents', 'name email avatar');
  res.json({ material: view(m) });
}));

router.delete('/:id', requireRole('trainer', 'admin'), asyncHandler(async (req, res) => {
  const m = await StudyMaterial.findById(mustId(req.params.id));
  if (!m) throw new ApiError(404, 'Material not found');
  if (req.user.role === 'trainer') await assertTrainerOwnsMaterial(req.user, m);
  const recipients = await effectiveMaterialStudentIds(m);
  await deleteStored(m.file);
  await m.deleteOne();
  emitToUsers(recipients, 'assignment:changed', { type: 'material_deleted', courseId: String(m.course), materialId: String(m._id) });
  res.json({ ok: true });
}));

router.get('/:id/file', asyncHandler(async (req, res) => {
  const m = await StudyMaterial.findById(mustId(req.params.id));
  if (!m) throw new ApiError(404, 'Material not found');
  if (req.user.role === 'trainer') await assertTrainerOwnsMaterial(req.user, m);
  if (req.user.role === 'student') {
    await assertStudentHasCourse(req.user._id, m.course);
    if (!isStudentAssignedToMaterial(m, req.user._id)) {
      throw new ApiError(403, 'You are not assigned to this study material');
    }
  }
  await sendStored(req, res, m.file, { download: req.query.download === '1' });
}));

export default router;
