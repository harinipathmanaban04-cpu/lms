import { Router } from 'express';
import PDFDocument from 'pdfkit';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { Certificate } from '../models/Learning.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadCertificate, cleanup } from '../middleware/upload.js';
import { asyncHandler, ApiError, mustId, escapeRegex } from '../utils/http.js';
import { studentMetrics } from '../services/metrics.js';
import { persistFile, deleteStored, sendStored } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUser } from '../services/realtime.js';

const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'logo.png');
export const TEAL = '#008880';
export const CORAL = '#f87060';

const router = Router();
router.use(authenticate);

const view = (c) => { const o = c.toObject ? c.toObject() : c; if (o.file) o.file = { originalName: o.file.originalName, mime: o.file.mime }; return { ...o, hasFile: Boolean(c.file?.key) }; };

async function eligibility() {
  const students = await User.find({ role: 'student', status: 'active' }).select('name email avatar');
  const metrics = await studentMetrics(students.map((s) => s._id));
  const issued = await Certificate.find({ status: 'issued' }).select('student course').lean();
  const rows = [];
  for (const s of students) {
    for (const c of metrics.get(String(s._id))?.courses || []) {
      if (c.totalVideos > 0 && c.completedVideos === c.totalVideos && !issued.some((i) => String(i.student) === String(s._id) && String(i.course) === String(c.courseId))) {
        rows.push({ student: s, courseId: c.courseId, courseTitle: c.title, progressPct: c.progressPct, avgPct: c.avgPct });
      }
    }
  }
  return rows;
}

router.get('/eligible', requireRole('admin'), asyncHandler(async (req, res) => {
  let rows = await eligibility();
  // AUDIT FIX: Coerce missing fields to '' before regex test
  if (req.query.q) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); rows = rows.filter((r) => rx.test(r.student?.name || '') || rx.test(r.courseTitle || '') || rx.test(r.student?.email || '')); }
  res.json({ items: rows });
}));

router.get('/', requireRole('admin'), asyncHandler(async (req, res) => {
  const certs = await Certificate.find().populate('student', 'name email').populate('course', 'title').populate('issuedBy', 'name').sort({ createdAt: -1 }).lean();
  let items = certs.map((c) => ({ ...c, hasFile: Boolean(c.file?.key), file: undefined }));
  // AUDIT FIX: Coerce missing fields to '' before regex test
  if (req.query.q) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); items = items.filter((c) => rx.test(c.student?.name || '') || rx.test(c.course?.title || '') || rx.test(c.number || '')); }
  if (req.query.status) items = items.filter((c) => c.status === req.query.status);
  res.json({ items });
}));

router.post('/issue', requireRole('admin'), (req, res, next) => uploadCertificate(req, res, next), asyncHandler(async (req, res) => {
  try {
    const studentId = mustId(req.body.studentId, 'student'); const courseId = mustId(req.body.courseId, 'course');
    const elig = (await eligibility()).find((r) => String(r.student._id) === studentId && String(r.courseId) === courseId);
    const existing = await Certificate.findOne({ student: studentId, course: courseId });
    if (existing?.status === 'issued') throw new ApiError(409, 'A certificate has already been issued for this course');
    if (!elig && !(existing?.status === 'revoked' && (await studentMetrics([studentId])).get(studentId)?.courses.find((c) => String(c.courseId) === courseId)?.status === 'completed')) throw new ApiError(400, 'This student has not completed the course yet');
    const stored = req.file ? await persistFile(req.file, { kind: 'certificate' }) : undefined;
    const cert = existing || new Certificate({ student: studentId, course: courseId, number: `ECO-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}` });
    if (stored && cert.file?.key) await deleteStored(cert.file);
    Object.assign(cert, { status: 'issued', issuedBy: req.user._id, issuedAt: new Date(), revokedAt: null });
    if (stored) cert.file = stored;
    await cert.save();
    const course = await Course.findById(courseId).select('title');
    await notifyUsers([studentId], { title: 'Certificate issued', body: `Your certificate for ${course?.title || 'your course'} is ready to download.`, type: 'certificate', link: '/student/certificates', sender: req.user._id });
    emitToUser(studentId, 'certificate:issued', { certificateId: String(cert._id) });
    await logActivity(req.user, 'certificate_issue', { entity: 'certificate', entityId: cert._id, detail: `${cert.number} – ${course?.title || ''}` });
    res.status(201).json({ certificate: view(cert) });
  } catch (e) { await cleanup(req.file); throw e; }
}));

router.post('/:id/revoke', requireRole('admin'), asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id));
  if (!cert) throw new ApiError(404, 'Certificate not found');
  cert.status = 'revoked'; cert.revokedAt = new Date();
  await cert.save();
  emitToUser(String(cert.student), 'certificate:revoked', { certificateId: String(cert._id) });
  await logActivity(req.user, 'certificate_revoke', { entity: 'certificate', entityId: cert._id, detail: cert.number });
  res.json({ certificate: view(cert) });
}));

router.get('/mine', requireRole('student'), asyncHandler(async (req, res) => {
  const certs = await Certificate.find({ student: req.user._id, status: 'issued' }).populate('course', 'title').sort({ issuedAt: -1 }).lean();
  res.json({ items: certs.map((c) => ({ _id: c._id, number: c.number, course: c.course, issuedAt: c.issuedAt })) });
}));

router.get('/:id/download', asyncHandler(async (req, res) => {
  const cert = await Certificate.findById(mustId(req.params.id)).populate('student', 'name').populate('course', 'title');
  if (!cert) throw new ApiError(404, 'Certificate not found');
  if (req.user.role === 'trainer') throw new ApiError(403, 'Forbidden');
  // AUDIT FIX: Safely check student ID even if populated student reference is missing
  if (req.user.role === 'student' && (String(cert.student?._id || cert.student) !== String(req.user._id) || cert.status !== 'issued')) throw new ApiError(404, 'Certificate not found');
  if (cert.file?.key) return sendStored(req, res, cert.file, { download: true });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${cert.number}.pdf"`);
  doc.pipe(res);
  const W = doc.page.width; const H = doc.page.height;
  doc.rect(0, 0, W, H).fill('#ffffff');
  doc.rect(24, 24, W - 48, H - 48).lineWidth(3).stroke(TEAL);
  doc.rect(34, 34, W - 68, H - 68).lineWidth(1).stroke(CORAL);
  try { doc.image(LOGO, W / 2 - 60, 60, { fit: [120, 70], align: 'center' }); } catch { /* logo optional */ }
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(34).text('Certificate of Completion', 0, 150, { align: 'center' });
  doc.fillColor('#475569').font('Helvetica').fontSize(14).text('This is to certify that', 0, 215, { align: 'center' });
  // AUDIT FIX: Fallback values for student name, course title, and issuedAt date in PDF generation
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(30).text(cert.student?.name || 'Student', 0, 245, { align: 'center' });
  doc.fillColor('#475569').font('Helvetica').fontSize(14).text('has successfully completed the course', 0, 300, { align: 'center' });
  doc.fillColor(CORAL).font('Helvetica-Bold').fontSize(24).text(cert.course?.title || 'Course', 60, 330, { align: 'center', width: W - 120 });
  const issuedDate = cert.issuedAt || cert.createdAt || new Date();
  doc.fillColor('#475569').font('Helvetica').fontSize(12).text(`Issued on ${issuedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}   •   Certificate No. ${cert.number}`, 0, 430, { align: 'center' });
  doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(12).text('LearningHub', 0, 470, { align: 'center' });
  doc.end();
}));

export default router;
