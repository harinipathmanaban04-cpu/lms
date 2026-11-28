import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import { z } from 'zod';
import { Certificate } from '../models/Learning.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadCertificate, cleanup } from '../middleware/upload.js';
import { asyncHandler, ApiError, mustId, escapeRegex, validate } from '../utils/http.js';
import { studentMetrics } from '../services/metrics.js';
import { persistFile, deleteStored, sendStored, buffersToFile } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUser, emitToAdmins } from '../services/realtime.js';
import { generateCertificatePdfBuffer } from '../services/certificatePdf.js';

const router = Router();

const makeCertNumber = () => `ECO-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const view = (c) => {
  const o = c.toObject ? c.toObject() : { ...c };
  if (o.file) o.file = { originalName: o.file.originalName, mime: o.file.mime, size: o.file.size, provider: o.file.provider };
  return {
    ...o,
    certificateId: o.number,
    certificateStatus: o.status,
    studentName: o.studentName || o.student?.name || '',
    courseName: o.courseName || o.course?.title || '',
    hasFile: Boolean(c.file?.key),
  };
};

// Public/authenticated verification by Certificate ID
router.get('/verify/:number', asyncHandler(async (req, res) => {
  const num = String(req.params.number || '').trim().toUpperCase();
  if (!num) throw new ApiError(400, 'Certificate ID is required');
  const cert = await Certificate.findOne({ number: num })
    .populate('student', 'name')
    .populate('course', 'title')
    .lean();
  if (!cert || cert.status !== 'issued') {
    return res.json({ valid: false, message: 'Certificate is invalid, pending approval, or revoked.' });
  }
  return res.json({
    valid: true,
    certificateId: cert.number,
    studentName: cert.studentName || cert.student?.name || '',
    courseName: cert.courseName || cert.course?.title || '',
    completionDate: cert.completionDate || cert.issuedAt,
    issuedAt: cert.issuedAt,
    version: cert.version || 1,
  });
}));

router.use(authenticate);

async function syncEligibleCertificates() {
  const students = await User.find({ role: 'student', status: 'active' }).select('name email avatar firstLoginAt firstLoginCaptured').lean();
  const [metrics, courses, existing] = await Promise.all([
    studentMetrics(students.map((s) => s._id)),
    Course.find().populate('trainer', 'name').lean(),
    Certificate.find()
      .populate('student', 'name email avatar firstLoginAt firstLoginCaptured')
      .populate('course', 'title trainer')
      .populate('trainer', 'name')
      .populate('issuedBy', 'name')
      .populate('editedBy', 'name'),
  ]);

  const courseMap = new Map(courses.map((c) => [String(c._id), c]));
  const certMap = new Map(existing.map((c) => [`${c.student?._id || c.student}:${c.course?._id || c.course}`, c]));
  const metricMap = new Map();

  for (const s of students) {
    for (const cm of metrics.get(String(s._id))?.courses || []) {
      const key = `${s._id}:${cm.courseId}`;
      metricMap.set(key, cm);
      if (cm.totalVideos > 0 && cm.completedVideos === cm.totalVideos && !certMap.has(key)) {
        const crs = courseMap.get(String(cm.courseId));
        try {
          const created = await Certificate.create({
            student: s._id,
            course: cm.courseId,
            trainer: crs?.trainer?._id || crs?.trainer || null,
            studentName: s.name || '',
            courseName: crs?.title || cm.title || '',
            trainingStartDate: s.firstLoginAt || null,
            completionDate: cm.lastActivity || new Date(),
            number: makeCertNumber(),
            status: 'pending',
          });
          const populated = await Certificate.findById(created._id)
            .populate('student', 'name email avatar firstLoginAt firstLoginCaptured')
            .populate('course', 'title trainer')
            .populate('trainer', 'name')
            .populate('issuedBy', 'name')
            .populate('editedBy', 'name');
          certMap.set(key, populated);
        } catch { /* ignore duplicate race */ }
      }
    }
  }

  const items = [];
  for (const cert of certMap.values()) {
    const key = `${cert.student?._id || cert.student}:${cert.course?._id || cert.course}`;
    const cm = metricMap.get(key);
    const crs = courseMap.get(String(cert.course?._id || cert.course));
    const v = view(cert);
    const trainingStartDate = v.trainingStartDate || cert.student?.firstLoginAt || null;
    items.push({
      ...v,
      trainer: cert.trainer || crs?.trainer || null,
      trainerName: cert.trainer?.name || crs?.trainer?.name || '—',
      trainingStartDate,
      hasFirstLogin: Boolean(cert.student?.firstLoginAt),
      editedByName: cert.editedBy?.name || '',
      progressPct: cm?.progressPct ?? 100,
      avgPct: cm?.avgPct ?? 0,
      completionDate: v.completionDate || cm?.lastActivity || v.createdAt,
    });
  }

  items.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  return items;
}

router.get('/eligible', requireRole('admin'), asyncHandler(async (req, res) => {
  let items = await syncEligibleCertificates();
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    items = items.filter((r) => (
      rx.test(r.studentName || '')
      || rx.test(r.courseName || '')
      || rx.test(r.student?.email || '')
      || rx.test(String(r.student?._id || ''))
      || rx.test(r.number || '')
    ));
  }
  if (req.query.course) {
    const cid = mustId(req.query.course, 'course');
    items = items.filter((r) => String(r.course?._id || r.course) === cid);
  }
  if (req.query.status && ['pending', 'approved', 'issued', 'revoked'].includes(String(req.query.status))) {
    items = items.filter((r) => r.status === String(req.query.status));
  }
  if (req.query.from) {
    const fromD = new Date(req.query.from);
    items = items.filter((r) => r.completionDate && new Date(r.completionDate) >= fromD);
  }
  if (req.query.to) {
    const toD = new Date(new Date(req.query.to).getTime() + 86399999);
    items = items.filter((r) => r.completionDate && new Date(r.completionDate) <= toD);
  }
  res.json({ items });
}));

router.get('/', requireRole('admin'), asyncHandler(async (req, res) => {
  let items = await syncEligibleCertificates();
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    items = items.filter((c) => rx.test(c.studentName || '') || rx.test(c.courseName || '') || rx.test(c.number || ''));
  }
  if (req.query.status) items = items.filter((c) => c.status === String(req.query.status));
  res.json({ items });
}));

router.get('/mine', requireRole('student'), asyncHandler(async (req, res) => {
  const certs = await Certificate.find({ student: req.user._id, status: 'issued' })
    .populate('course', 'title')
    .sort({ issuedAt: -1 })
    .lean();
  res.json({
    items: certs.map((c) => ({
      _id: c._id,
      number: c.number,
      certificateId: c.number,
      studentName: c.studentName || req.user.name,
      courseName: c.courseName || c.course?.title || '',
      course: c.course,
      trainingStartDate: c.trainingStartDate || null,
      completionDate: c.completionDate || c.issuedAt,
      issuedAt: c.issuedAt,
      version: c.version || 1,
    })),
  });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id))
    .populate('student', 'name email avatar')
    .populate('course', 'title')
    .populate('trainer', 'name')
    .populate('issuedBy', 'name');
  if (!cert) throw new ApiError(404, 'Certificate not found');
  if (req.user.role === 'trainer') throw new ApiError(403, 'Forbidden');
  if (req.user.role === 'student' && (String(cert.student?._id || cert.student) !== String(req.user._id) || cert.status !== 'issued')) {
    throw new ApiError(404, 'Certificate not found');
  }
  res.json({ certificate: view(cert) });
}));

const editSchema = z.object({
  studentName: z.string().trim().min(2, 'Student name is required').max(160),
  courseName: z.string().trim().min(2, 'Course name is required').max(200),
  trainingStartDate: z.string().nullable().optional(),
  completionDate: z.string().min(1, 'Completion date is required'),
  issueDate: z.string().optional(),
  approve: z.boolean().optional(),
});

router.patch('/:id', requireRole('admin'), validate(editSchema), asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id))
    .populate('student', 'name email avatar firstLoginAt firstLoginCaptured')
    .populate('course', 'title')
    .populate('trainer', 'name')
    .populate('editedBy', 'name');
  if (!cert) throw new ApiError(404, 'Certificate not found');
  const compD = new Date(req.body.completionDate);
  if (Number.isNaN(compD.getTime())) throw new ApiError(400, 'Invalid completion date');
  let startD = cert.trainingStartDate || cert.student?.firstLoginAt || null;
  if (req.body.trainingStartDate !== undefined) {
    if (!req.body.trainingStartDate) {
      startD = null;
    } else {
      startD = new Date(req.body.trainingStartDate);
      if (Number.isNaN(startD.getTime())) throw new ApiError(400, 'Invalid training starting date');
      if (startD > compD) throw new ApiError(400, 'Training starting date cannot be after completion date');
    }
  }
  cert.studentName = req.body.studentName;
  cert.courseName = req.body.courseName;
  cert.trainingStartDate = startD;
  cert.completionDate = compD;
  if (req.body.issueDate) {
    const issD = new Date(req.body.issueDate);
    if (Number.isNaN(issD.getTime())) throw new ApiError(400, 'Invalid issue date');
    cert.issuedAt = issD;
  }
  cert.editedBy = req.user._id;
  cert.lastEditedAt = new Date();
  if (req.body.approve && cert.status === 'pending') cert.status = 'approved';

  // If already issued, regenerate the stored PDF so Download PDF matches the edited details
  if (cert.status === 'issued') {
    const pdfBuf = await generateCertificatePdfBuffer({
      studentName: cert.studentName,
      courseName: cert.courseName,
      trainingStartDate: cert.trainingStartDate,
      completionDate: cert.completionDate,
      issueDate: cert.issuedAt || new Date(),
      certificateNo: cert.number,
    });
    const tmpPath = await buffersToFile(pdfBuf, '.pdf');
    let stored;
    try {
      stored = await persistFile(
        { path: tmpPath, originalname: `${cert.number}.pdf`, mimetype: 'application/pdf', size: pdfBuf.length },
        { kind: 'certificate', studentId: cert.student?._id || cert.student }
      );
    } catch (err) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      throw err;
    }
    if (stored && cert.file?.key) await deleteStored(cert.file);
    cert.file = stored;
  }

  await cert.save();
  await cert.populate('editedBy', 'name');
  await logActivity(req.user, 'certificate_update', { entity: 'certificate', entityId: cert._id, detail: `${cert.number} – ${cert.studentName}` });
  const out = view(cert);
  res.json({
    certificate: {
      ...out,
      trainingStartDate: out.trainingStartDate || cert.student?.firstLoginAt || null,
      hasFirstLogin: Boolean(cert.student?.firstLoginAt),
      editedByName: cert.editedBy?.name || req.user.name,
    },
  });
}));

router.post('/issue', requireRole('admin'), (req, res, next) => uploadCertificate(req, res, next), asyncHandler(async (req, res) => {
  try {
    const studentId = mustId(req.body.studentId, 'student');
    const courseId = mustId(req.body.courseId, 'course');
    const resend = req.body.resend === true || req.body.resend === 'true';

    const m = (await studentMetrics([studentId])).get(studentId)?.courses.find((c) => String(c.courseId) === courseId);
    if (!m || m.totalVideos === 0 || m.completedVideos !== m.totalVideos) {
      throw new ApiError(400, 'This student has not completed all required course lessons yet');
    }

    const [stu, crs] = await Promise.all([
      User.findById(studentId).select('name email firstLoginAt firstLoginCaptured'),
      Course.findById(courseId).select('title trainer'),
    ]);
    if (!stu || !crs) throw new ApiError(404, 'Student or course not found');

    let cert = await Certificate.findOne({ student: studentId, course: courseId });
    if (cert?.status === 'issued' && !resend) {
      throw new ApiError(409, 'A certificate has already been issued for this course');
    }

    const studentName = String(req.body.studentName || cert?.studentName || stu.name || '').trim();
    const courseName = String(req.body.courseName || cert?.courseName || crs.title || '').trim();
    if (!studentName || !courseName) throw new ApiError(400, 'Student name and course name are required');

    const rawStart = req.body.trainingStartDate || cert?.trainingStartDate || stu.firstLoginAt || null;
    if (!rawStart) {
      throw new ApiError(400, 'Training starting date is required. This student has no recorded first login date yet — enter a starting date to proceed.');
    }
    const trainingStartDate = new Date(rawStart);
    const completionDate = req.body.completionDate ? new Date(req.body.completionDate) : (cert?.completionDate || m.lastActivity || new Date());
    const issueDate = req.body.issueDate ? new Date(req.body.issueDate) : new Date();
    if (Number.isNaN(trainingStartDate.getTime()) || Number.isNaN(completionDate.getTime()) || Number.isNaN(issueDate.getTime())) {
      throw new ApiError(400, 'Invalid training start, completion, or issue date');
    }
    if (trainingStartDate > completionDate) {
      throw new ApiError(400, 'Training starting date cannot be after completion date');
    }

    if (!cert) {
      cert = new Certificate({
        student: studentId,
        course: courseId,
        trainer: crs.trainer || null,
        number: makeCertNumber(),
      });
    } else if (cert.status === 'issued' && resend) {
      cert.history.push({
        version: cert.version || 1,
        studentName: cert.studentName,
        courseName: cert.courseName,
        trainingStartDate: cert.trainingStartDate,
        completionDate: cert.completionDate,
        issuedAt: cert.issuedAt,
        issuedBy: cert.issuedBy,
        editedBy: cert.editedBy,
        editedAt: cert.lastEditedAt,
        number: cert.number,
      });
      cert.version = (cert.version || 1) + 1;
    }

    let stored;
    if (req.file) {
      stored = await persistFile(req.file, { kind: 'certificate', studentId: stu._id });
    } else {
      const pdfBuf = await generateCertificatePdfBuffer({
        studentName,
        courseName,
        trainingStartDate,
        completionDate,
        issueDate,
        certificateNo: cert.number,
      });
      const tmpPath = await buffersToFile(pdfBuf, '.pdf');
      try {
        stored = await persistFile(
          { path: tmpPath, originalname: `${cert.number}.pdf`, mimetype: 'application/pdf', size: pdfBuf.length },
          { kind: 'certificate', studentId: stu._id }
        );
      } catch (err) {
        await fs.promises.unlink(tmpPath).catch(() => {});
        throw err;
      }
    }

    if (stored && cert.file?.key) await deleteStored(cert.file);
    Object.assign(cert, {
      trainer: cert.trainer || crs.trainer || null,
      studentName,
      courseName,
      trainingStartDate,
      completionDate,
      status: 'issued',
      issuedBy: req.user._id,
      issuedAt: issueDate,
      editedBy: req.user._id,
      lastEditedAt: new Date(),
      revokedAt: null,
      file: stored,
    });
    await cert.save();

    await notifyUsers([studentId], {
      title: 'Certificate issued',
      body: `Your certificate for ${courseName} is ready to view and download.`,
      type: 'certificate',
      link: '/student/certificates',
      sender: req.user._id,
    });
    emitToUser(studentId, 'certificate:issued', { certificateId: String(cert._id) });
    emitToAdmins('certificate:issued', { certificateId: String(cert._id) });
    await logActivity(req.user, 'certificate_issue', {
      entity: 'certificate',
      entityId: cert._id,
      module: 'certificates',
      detail: `${cert.number} – ${studentName} (${courseName})`,
      metadata: { courseId, studentId, version: cert.version },
    });

    res.status(201).json({ certificate: view(cert) });
  } catch (e) {
    await cleanup(req.file);
    throw e;
  }
}));

router.post('/:id/revoke', requireRole('admin'), asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id));
  if (!cert) throw new ApiError(404, 'Certificate not found');
  cert.status = 'revoked';
  cert.revokedAt = new Date();
  await cert.save();
  emitToUser(String(cert.student), 'certificate:revoked', { certificateId: String(cert._id) });
  await logActivity(req.user, 'certificate_revoke', { entity: 'certificate', entityId: cert._id, detail: cert.number });
  res.json({ certificate: view(cert) });
}));

router.get('/:id/download', asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id))
    .populate('student', 'name firstLoginAt')
    .populate('course', 'title');
  if (!cert) throw new ApiError(404, 'Certificate not found');
  if (req.user.role === 'trainer') throw new ApiError(403, 'Forbidden');
  if (req.user.role === 'student' && (String(cert.student?._id || cert.student) !== String(req.user._id) || cert.status !== 'issued')) {
    throw new ApiError(404, 'Certificate not found');
  }
  if (cert.file?.key && cert.status === 'issued') {
    return sendStored(req, res, cert.file, { download: true });
  }
  const pdfBuf = await generateCertificatePdfBuffer({
    studentName: cert.studentName || cert.student?.name || 'Student',
    courseName: cert.courseName || cert.course?.title || 'Course',
    trainingStartDate: cert.trainingStartDate || cert.student?.firstLoginAt || null,
    completionDate: cert.completionDate || cert.issuedAt || cert.createdAt,
    issueDate: cert.issuedAt || new Date(),
    certificateNo: cert.number,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${cert.number || 'certificate'}.pdf"`);
  return res.send(pdfBuf);
}));

export default router;
