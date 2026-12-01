import { Router } from 'express';
import { z } from 'zod';
import { Assignment, AssignmentSubmission } from '../models/Learning.js';
import { Course } from '../models/Course.js';
import { User } from '../models/User.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadAssignmentFiles, cleanupAll } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId, escapeRegex, round, pct } from '../utils/http.js';
import { assertTrainerOwnsCourse, assertStudentHasCourse, courseIdsOfStudent, studentIdsOfCourse, studentIdsOfTrainer } from '../services/access.js';
import { persistFile, deleteStored, sendStored } from '../services/storage.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUsers, emitToUser, emitToAdmins } from '../services/realtime.js';

export const trainerAssignments = Router();
export const studentAssignments = Router();
export const adminAssignments = Router();
export const assignmentFilesRouter = Router();

/* ---------------------------------------------------------------- helpers */
const safeFile = (f) => (!f ? null : { originalName: f.originalName, mime: f.mime, size: f.size, provider: f.provider });

const ASSIGNMENT_STATUSES = ['draft', 'published', 'closed'];
const ALLOWED_FORMATS = ['file', 'link', 'text'];

function parseAssignedStudents(raw) {
  if (raw === undefined || raw === null || raw === '') return [];
  let arr = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      throw new ApiError(400, 'Invalid assigned students list');
    }
  }
  if (!Array.isArray(arr)) throw new ApiError(400, 'Invalid assigned students list');
  return [...new Set(arr.filter(Boolean).map((id) => mustId(id, 'student')))];
}

function parseAllowedFormats(raw) {
  if (raw === undefined || raw === null || raw === '') return ['file', 'link', 'text'];
  const arr = typeof raw === 'string'
    ? raw.split(',').map((s) => s.trim()).filter(Boolean)
    : Array.isArray(raw)
      ? raw.map((s) => String(s).trim()).filter(Boolean)
      : null;
  if (!arr) throw new ApiError(400, 'Invalid allowed formats');
  const unique = [...new Set(arr)];
  if (!unique.length || unique.some((f) => !ALLOWED_FORMATS.includes(f))) {
    throw new ApiError(400, `Allowed formats must be a subset of: ${ALLOWED_FORMATS.join(', ')}`);
  }
  return unique;
}

const assignmentWriteSchema = z.object({
  title: z.string().trim().min(1, 'Assignment title is required').max(200, 'Title is too long'),
  description: z.string().trim().max(5000).optional().default(''),
  chapterTitle: z.string().trim().max(200).optional().default(''),
  instructions: z.string().trim().max(20000).optional().default(''),
  deadline: z.union([z.literal(''), z.null(), z.coerce.date()]).optional(),
  maxMarks: z.coerce.number().min(1, 'Max marks must be at least 1').max(10000).optional().default(100),
  passingMarks: z.coerce.number().min(0, 'Passing marks cannot be negative').max(10000).optional().default(40),
  targetType: z.enum(['all', 'students']).optional().default('all'),
  allowResubmission: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
  allowLateSubmission: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
});

export async function getAssignedStudentIds(assignment) {
  if (assignment.targetType === 'students') {
    return [...new Set((assignment.assignedStudents || []).map((s) => String(s._id || s)))];
  }
  const sIds = await studentIdsOfCourse(assignment.course?._id || assignment.course);
  return [...new Set(sIds.map(String))];
}

export function calculateAssignmentStats(assignment, submissions, assignedStudentIds, now = new Date()) {
  const assignedSet = new Set(assignedStudentIds.map(String));

  // Ensure any student who already submitted a non-draft submission is counted in assignedSet
  submissions.forEach((s) => {
    if (!s.isDraft && s.student) {
      const sid = String(s.student?._id || s.student);
      assignedSet.add(sid);
    }
  });
  const assignedCount = assignedSet.size;

  // Filter valid non-draft submissions
  const validSubs = submissions.filter((s) => {
    return !s.isDraft && ['submitted', 'evaluated', 'resubmission_requested'].includes(s.status);
  });

  // Unique submitted students
  const submittedStudentIds = new Set(validSubs.map((s) => String(s.student?._id || s.student)));
  const submittedCount = submittedStudentIds.size;
  const pendingCount = Math.max(0, assignedCount - submittedCount);

  // Status breakdowns for unique students
  const evaluatedSubs = validSubs.filter((s) => s.status === 'evaluated');
  const evaluatedCount = new Set(evaluatedSubs.map((s) => String(s.student?._id || s.student))).size;

  const underReviewSubs = validSubs.filter((s) => s.status === 'submitted');
  const underReviewCount = new Set(underReviewSubs.map((s) => String(s.student?._id || s.student))).size;

  const resubmissionSubs = validSubs.filter((s) => s.status === 'resubmission_requested');
  const resubmissionCount = new Set(resubmissionSubs.map((s) => String(s.student?._id || s.student))).size;

  const maxMarks = assignment.maxMarks || 100;
  const passingMarks = assignment.passingMarks != null ? assignment.passingMarks : Math.round(maxMarks * 0.4);

  const passedCount = evaluatedSubs.filter((s) => s.marks != null && s.marks >= passingMarks).length;
  const failedCount = evaluatedSubs.filter((s) => s.marks != null && s.marks < passingMarks).length;

  const hasDeadline = Boolean(assignment.deadline);
  const deadlineDate = hasDeadline ? new Date(assignment.deadline) : null;
  const isPastDeadline = Boolean(deadlineDate && now > deadlineDate);

  const lateCount = validSubs.filter((s) => deadlineDate && new Date(s.submittedAt) > deadlineDate).length;
  const overdueCount = isPastDeadline ? pendingCount : 0;

  return {
    assignedStudents: assignedCount,
    submittedCount,
    totalSubmissions: submittedCount, // critical alias for frontend
    submitted: submittedCount,        // critical alias for frontend
    pendingCount,
    pendingSubmissions: pendingCount, // critical alias
    pendingReview: underReviewCount,
    underReview: underReviewCount,
    evaluatedCount,
    evaluated: evaluatedCount,        // critical alias for frontend
    passedCount,
    failedCount,
    resubmissionCount,
    resubmissionRequested: resubmissionCount,
    lateCount,
    overdueCount,
    overdue: overdueCount,
  };
}

const viewAssignment = (a, extra = {}) => {
  const o = a.toObject ? a.toObject() : { ...a };
  return {
    ...o,
    referenceFiles: (o.referenceFiles || []).map((f, i) => ({
      ...safeFile(f),
      index: i,
      downloadUrl: `/api/assignments/${o._id}/reference-file/${i}?download=1`,
      previewUrl: `/api/assignments/${o._id}/reference-file/${i}`,
    })),
    ...extra,
  };
};

const viewSubmission = (s) => {
  const o = s.toObject ? s.toObject() : { ...s };
  return {
    ...o,
    files: (o.files || []).map((f, i) => ({
      ...safeFile(f),
      index: i,
      downloadUrl: `/api/assignments/submissions/${o._id}/file/${i}?download=1`,
      previewUrl: `/api/assignments/submissions/${o._id}/file/${i}`,
    })),
    history: (o.history || []).map((h, hIdx) => ({
      ...h,
      files: (h.files || []).map((f, i) => ({
        ...safeFile(f),
        index: i,
        downloadUrl: `/api/assignments/submissions/${o._id}/history/${hIdx}/file/${i}?download=1`,
        previewUrl: `/api/assignments/submissions/${o._id}/history/${hIdx}/file/${i}`,
      })),
    })),
  };
};

/* ---------------------------------------------------------------- 1. TRAINER ASSIGNMENTS */
trainerAssignments.use(authenticate, requireRole('trainer'));

trainerAssignments.get('/', asyncHandler(async (req, res) => {
  const filter = { trainer: req.user._id };
  if (req.query.course) filter.course = mustId(req.query.course);
  if (req.query.status && ASSIGNMENT_STATUSES.includes(String(req.query.status))) filter.status = String(req.query.status);
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');

  const assignments = await Assignment.find(filter)
    .populate('course', 'title code')
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  const aIds = assignments.map((a) => a._id);
  const submissions = await AssignmentSubmission.find({ assignment: { $in: aIds } }).lean();
  const now = new Date();
  let totalAssignedStudents = 0;
  let totalPendingSubmissions = 0;
  let totalSubmitted = 0;
  let totalEvaluated = 0;
  let totalOverdue = 0;
  let totalResubmissions = 0;

  const items = await Promise.all(
    assignments.map(async (a) => {
      const subs = submissions.filter((s) => String(s.assignment) === String(a._id));
      const assignedStudentIds = await getAssignedStudentIds(a);
      const stats = calculateAssignmentStats(a, subs, assignedStudentIds, now);

      totalAssignedStudents += stats.assignedStudents;
      totalPendingSubmissions += stats.pendingCount;
      totalSubmitted += stats.submittedCount;
      totalEvaluated += stats.evaluatedCount;
      totalOverdue += stats.overdueCount;
      totalResubmissions += stats.resubmissionCount;

      return viewAssignment(a, { stats });
    })
  );

  res.json({
    items,
    stats: {
      totalAssignments: assignments.length,
      assignedStudents: totalAssignedStudents,
      pendingSubmissions: totalPendingSubmissions,
      submittedAssignments: totalSubmitted,
      evaluatedAssignments: totalEvaluated,
      overdueAssignments: totalOverdue,
      resubmissionRequests: totalResubmissions,
    },
  });
}));

trainerAssignments.get('/:id', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id))
    .populate('course', 'title code')
    .populate('assignedStudents', 'name email avatar')
    .lean();

  if (!a) throw new ApiError(404, 'Assignment not found');
  if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

  res.json({ assignment: viewAssignment(a) });
}));

// Create assignment (handles optional file attachments)
trainerAssignments.post('/', (req, res, next) => uploadAssignmentFiles(req, res, next), asyncHandler(async (req, res) => {
  const files = req.files || [];
  try {
    const courseId = req.body.courseId;
    if (!courseId) throw new ApiError(400, 'Course selection is required');
    await assertTrainerOwnsCourse(req.user._id, mustId(courseId, 'course'));

    const parsed = assignmentWriteSchema.parse(req.body);
    if (parsed.passingMarks > parsed.maxMarks) {
      throw new ApiError(400, 'Passing marks cannot exceed maximum marks');
    }

    const formats = parseAllowedFormats(req.body.allowedFormats);
    let students = [];
    if (parsed.targetType === 'students') {
      students = parseAssignedStudents(req.body.assignedStudentIds);
      if (students.length) {
        const [courseStudents, trainerStudents] = await Promise.all([
          studentIdsOfCourse(courseId),
          studentIdsOfTrainer(req.user._id),
        ]);
        const courseSet = new Set(courseStudents.map(String));
        const trainerSet = new Set(trainerStudents.map(String));
        if (students.some((id) => !courseSet.has(id) || !trainerSet.has(id))) {
          throw new ApiError(403, 'One or more selected students are not assigned to you for this course');
        }
      }
    }

    const deadline = parsed.deadline ? new Date(parsed.deadline) : null;

    const assignment = new Assignment({
      course: courseId,
      trainer: req.user._id,
      uploadedBy: req.user._id,
      uploadedByName: req.user.name,
      title: parsed.title,
      description: parsed.description,
      chapterTitle: parsed.chapterTitle,
      instructions: parsed.instructions,
      referenceFiles: [],
      deadline,
      maxMarks: parsed.maxMarks,
      passingMarks: parsed.passingMarks,
      allowedFormats: formats,
      targetType: parsed.targetType,
      assignedStudents: students,
      allowResubmission: parsed.allowResubmission === 'false' || parsed.allowResubmission === false ? false : true,
      allowLateSubmission: parsed.allowLateSubmission === 'true' || parsed.allowLateSubmission === true ? true : false,
      status: 'draft',
    });

    // Persist uploaded reference files under the assignment's own R2 prefix
    const referenceFiles = [];
    for (const f of files) {
      referenceFiles.push(await persistFile(f, { kind: 'assignment', assignmentId: assignment._id, courseId }));
    }
    assignment.referenceFiles = referenceFiles;
    await assignment.save();

    await logActivity(req.user, 'assignment_create', { entity: 'assignment', entityId: assignment._id, detail: assignment.title });
    res.status(201).json({ assignment: viewAssignment(assignment) });
  } catch (e) {
    await cleanupAll(files);
    throw e;
  }
}));

// Update assignment
trainerAssignments.put('/:id', (req, res, next) => uploadAssignmentFiles(req, res, next), asyncHandler(async (req, res) => {
  const files = req.files || [];
  try {
    const a = await Assignment.findById(mustId(req.params.id));
    if (!a) throw new ApiError(404, 'Assignment not found');
    if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

    const parsed = assignmentWriteSchema.partial().parse(req.body);
    const nextMax = parsed.maxMarks !== undefined ? parsed.maxMarks : a.maxMarks;
    const nextPass = parsed.passingMarks !== undefined ? parsed.passingMarks : a.passingMarks;
    if (nextPass > nextMax) {
      throw new ApiError(400, 'Passing marks cannot exceed maximum marks');
    }

    if (parsed.title !== undefined) a.title = parsed.title;
    if (parsed.description !== undefined) a.description = parsed.description;
    if (parsed.chapterTitle !== undefined) a.chapterTitle = parsed.chapterTitle;
    if (parsed.instructions !== undefined) a.instructions = parsed.instructions;
    if (req.body.deadline !== undefined) a.deadline = parsed.deadline ? new Date(parsed.deadline) : null;
    if (parsed.maxMarks !== undefined) a.maxMarks = parsed.maxMarks;
    if (parsed.passingMarks !== undefined) a.passingMarks = parsed.passingMarks;
    if (req.body.allowedFormats !== undefined) {
      a.allowedFormats = parseAllowedFormats(req.body.allowedFormats);
    }
    if (parsed.targetType !== undefined) a.targetType = parsed.targetType;
    if (req.body.assignedStudentIds !== undefined) {
      const students = parseAssignedStudents(req.body.assignedStudentIds);
      if (students.length) {
        const [courseStudents, trainerStudents] = await Promise.all([
          studentIdsOfCourse(a.course),
          studentIdsOfTrainer(req.user._id),
        ]);
        const courseSet = new Set(courseStudents.map(String));
        const trainerSet = new Set(trainerStudents.map(String));
        if (students.some((id) => !courseSet.has(id) || !trainerSet.has(id))) {
          throw new ApiError(403, 'One or more selected students are not assigned to you for this course');
        }
      }
      a.assignedStudents = students;
    }
    if (parsed.allowResubmission !== undefined) {
      a.allowResubmission = parsed.allowResubmission === 'false' || parsed.allowResubmission === false ? false : true;
    }
    if (parsed.allowLateSubmission !== undefined) {
      a.allowLateSubmission = parsed.allowLateSubmission === 'true' || parsed.allowLateSubmission === true ? true : false;
    }

    // Append new uploaded reference files
    for (const f of files) {
      a.referenceFiles.push(await persistFile(f, { kind: 'assignment', assignmentId: a._id, courseId: a.course }));
    }

    await a.save();
    await logActivity(req.user, 'assignment_update', { entity: 'assignment', entityId: a._id, detail: a.title });
    res.json({ assignment: viewAssignment(a) });
  } catch (e) {
    await cleanupAll(files);
    throw e;
  }
}));

// Delete assignment and cascade-delete submissions & files
trainerAssignments.delete('/:id', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id));
  if (!a) throw new ApiError(404, 'Assignment not found');
  if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

  // Delete reference files
  for (const f of a.referenceFiles || []) {
    await deleteStored(f);
  }

  // Delete submission files (current and archived history)
  const subs = await AssignmentSubmission.find({ assignment: a._id });
  for (const s of subs) {
    for (const f of s.files || []) {
      await deleteStored(f);
    }
    for (const h of s.history || []) {
      for (const f of h.files || []) {
        await deleteStored(f);
      }
    }
  }
  await AssignmentSubmission.deleteMany({ assignment: a._id });
  await a.deleteOne();

  emitToAdmins('assignment:deleted', { assignmentId: String(a._id) });
  emitToUsers(await studentIdsOfCourse(a.course), 'assignment:deleted', { assignmentId: String(a._id) });
  await logActivity(req.user, 'assignment_delete', { entity: 'assignment', entityId: a._id, detail: a.title });

  res.json({ ok: true });
}));

// Publish assignment
trainerAssignments.post('/:id/publish', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id));
  if (!a) throw new ApiError(404, 'Assignment not found');
  if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

  const first = a.status !== 'published';
  a.status = 'published';
  a.publishedAt = a.publishedAt || new Date();
  await a.save();

  // AUDIT FIX: Do not fall back to all course students when targetType is 'students'
  const recipients = a.targetType === 'students'
    ? (a.assignedStudents || []).map(String)
    : await studentIdsOfCourse(a.course);

  emitToUsers(recipients, 'assignment:new', { assignmentId: String(a._id), title: a.title, courseId: String(a.course) });
  emitToAdmins('assignment:published', { assignmentId: String(a._id), title: a.title });

  if (first) {
    await notifyUsers(recipients, {
      title: 'New assignment published',
      body: a.title,
      type: 'assignment_new',
      link: '/student/quizzes',
      sender: req.user._id,
    });
  }

  await logActivity(req.user, 'assignment_publish', { entity: 'assignment', entityId: a._id, detail: a.title });
  res.json({ assignment: viewAssignment(a) });
}));

// Unpublish assignment
trainerAssignments.post('/:id/unpublish', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id));
  if (!a) throw new ApiError(404, 'Assignment not found');
  if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

  a.status = 'draft';
  await a.save();

  const recipients = await studentIdsOfCourse(a.course);
  emitToUsers(recipients, 'assignment:unpublished', { assignmentId: String(a._id) });

  res.json({ assignment: viewAssignment(a) });
}));

// Get submissions for an assignment
trainerAssignments.get('/:id/submissions', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id))
    .populate('course', 'title code')
    .populate('assignedStudents', 'name email avatar')
    .lean();
  if (!a) throw new ApiError(404, 'Assignment not found');
  if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
  await assertTrainerOwnsCourse(req.user._id, a.course?._id || a.course);

  const myStudentIds = await studentIdsOfTrainer(req.user._id);
  const myStudentSet = new Set(myStudentIds.map(String));
  const subs = await AssignmentSubmission.find({ assignment: a._id, student: { $in: myStudentIds } })
    .populate('student', 'name email avatar')
    .sort({ submittedAt: -1 })
    .lean();

  let assignedStudents = [];
  if (a.targetType === 'students') {
    assignedStudents = (a.assignedStudents || []).filter((s) => myStudentSet.has(String(s._id || s)));
  } else {
    const sIds = (await studentIdsOfCourse(a.course?._id || a.course)).filter((id) => myStudentSet.has(String(id)));
    assignedStudents = await User.find({ _id: { $in: sIds } }).select('name email avatar').lean();
  }

  const assignedStudentIds = assignedStudents.map((s) => String(s._id));
  const now = new Date();
  const stats = calculateAssignmentStats(a, subs, assignedStudentIds, now);
  const maxMarks = a.maxMarks || 100;
  const passingMarks = a.passingMarks != null ? a.passingMarks : Math.round(maxMarks * 0.4);
  const hasDeadline = Boolean(a.deadline);
  const deadlineDate = hasDeadline ? new Date(a.deadline) : null;
  const isOverdue = Boolean(deadlineDate && now > deadlineDate);

  const studentMonitoring = assignedStudents.map((st) => {
    const sub = subs.find((s) => String(s.student?._id || s.student) === String(st._id));
    if (sub && !sub.isDraft) {
      const isLate = Boolean(deadlineDate && new Date(sub.submittedAt) > deadlineDate);
      const isEvaluated = sub.status === 'evaluated';
      const isPassed = isEvaluated && sub.marks != null && sub.marks >= passingMarks;
      const isFailed = isEvaluated && sub.marks != null && sub.marks < passingMarks;
      const percentage = isEvaluated && maxMarks > 0 ? round((sub.marks / maxMarks) * 100, 1) : null;

      return {
        student: st,
        submissionDate: sub.submittedAt,
        status: sub.status,
        evaluationStatus: isEvaluated ? 'evaluated' : sub.status === 'resubmission_requested' ? 'revision_requested' : 'under_review',
        marks: isEvaluated ? `${sub.marks} / ${maxMarks}` : 'Pending',
        numericMarks: sub.marks,
        percentage,
        isPassed,
        isFailed,
        isLate,
        attemptNo: sub.attemptNo || 1,
        feedback: sub.feedback || '',
        evaluatedAt: sub.evaluatedAt || null,
        resubmissionReason: sub.resubmissionReason || '',
        resubmissionDeadline: sub.resubmissionDeadline || null,
        submission: viewSubmission(sub),
      };
    } else {
      return {
        student: st,
        submissionDate: null,
        status: isOverdue ? 'overdue' : 'not_submitted',
        evaluationStatus: 'pending',
        marks: '—',
        numericMarks: null,
        percentage: null,
        isPassed: false,
        isFailed: false,
        isLate: false,
        attemptNo: null,
        feedback: '',
        evaluatedAt: null,
        resubmissionReason: '',
        resubmissionDeadline: null,
        submission: null,
      };
    }
  });

  res.json({
    assignment: viewAssignment(a, { stats }),
    submissions: subs.map(viewSubmission),
    studentMonitoring,
    stats,
  });
}));

// Evaluate submission (grade or request resubmission)
const evalSchema = z.object({
  status: z.enum(['evaluated', 'resubmission_requested']),
  marks: z.coerce.number().min(0).optional(),
  feedback: z.string().max(5000).optional().default(''),
  resubmissionReason: z.string().max(2000).optional().default(''),
  resubmissionDeadline: z.coerce.date().nullable().optional(),
});

trainerAssignments.post('/submissions/:submissionId/evaluate', validate(evalSchema), asyncHandler(async (req, res) => {
  const s = await AssignmentSubmission.findById(mustId(req.params.submissionId))
    .populate('assignment')
    .populate('student', 'name email');

  if (!s) throw new ApiError(404, 'Submission not found');
  if (String(s.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');

  const b = req.body;
  s.status = b.status;
  s.feedback = b.feedback || '';
  s.evaluatedAt = new Date();

  if (b.status === 'evaluated') {
    const marks = b.marks !== undefined ? Number(b.marks) : 0;
    if (marks > (s.assignment?.maxMarks || 100)) {
      throw new ApiError(400, `Marks cannot exceed max marks (${s.assignment?.maxMarks || 100})`);
    }
    s.marks = marks;
  } else if (b.status === 'resubmission_requested') {
    s.resubmissionReason = b.resubmissionReason || 'Please review and resubmit your assignment.';
    s.resubmissionDeadline = b.resubmissionDeadline ? new Date(b.resubmissionDeadline) : null;
  }

  await s.save();

  // Notify student
  const studentId = String(s.student._id || s.student);
  const aId = String(s.assignment?._id || s.assignment);
  if (b.status === 'evaluated') {
    await notifyUsers([studentId], {
      title: 'Assignment evaluated',
      body: `Your assignment "${s.assignment?.title}" was graded: ${s.marks}/${s.assignment?.maxMarks || 100}`,
      type: 'assignment_evaluated',
      link: '/student/quizzes',
      sender: req.user._id,
    });
    emitToUser(studentId, 'assignment:evaluated', { submissionId: String(s._id), assignmentId: aId, marks: s.marks });
  } else {
    await notifyUsers([studentId], {
      title: 'Resubmission requested',
      body: `Trainer requested resubmission for "${s.assignment?.title}": ${s.resubmissionReason}`,
      type: 'assignment_resubmit',
      link: '/student/quizzes',
      sender: req.user._id,
    });
    emitToUser(studentId, 'assignment:resubmission', { submissionId: String(s._id), assignmentId: aId, reason: s.resubmissionReason });
  }

  emitToAdmins('assignment:submission_updated', { submissionId: String(s._id), assignmentId: aId, status: s.status });
  emitToAdmins('assignment:evaluated', { submissionId: String(s._id), assignmentId: aId, status: s.status });
  emitToAdmins('assignment:changed', { assignmentId: aId });
  emitToAdmins('admin:stats_updated', { type: 'assignment_evaluated' });
  emitToUser(String(s.trainer), 'assignment:submission_updated', { submissionId: String(s._id), assignmentId: aId, status: s.status });
  emitToUser(String(s.trainer), 'assignment:evaluated', { submissionId: String(s._id), assignmentId: aId, status: s.status });
  emitToUser(String(s.trainer), 'assignment:changed', { assignmentId: aId });
  emitToUser(studentId, 'assignment:changed', { assignmentId: aId });
  await logActivity(req.user, 'assignment_evaluated', { entity: 'submission', entityId: s._id, detail: `${s.assignment?.title} (${s.status})` });

  res.json({ submission: viewSubmission(s) });
}));

/* ---------------------------------------------------------------- 2. STUDENT ASSIGNMENTS */
studentAssignments.use(authenticate, requireRole('student'));

studentAssignments.get('/', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const cIds = await courseIdsOfStudent(sid);

  const assignments = await Assignment.find({
    course: { $in: cIds },
    status: 'published',
    $or: [
      { targetType: 'all' },
      { assignedStudents: sid },
    ],
  })
    .populate('course', 'title code')
    .populate('trainer', 'name avatar')
    .sort({ deadline: 1, createdAt: -1 })
    .lean();

  const aIds = assignments.map((a) => a._id);
  const submissions = await AssignmentSubmission.find({ assignment: { $in: aIds }, student: sid }).lean();

  const now = new Date();
  const items = assignments.map((a) => {
    const sub = submissions.find((s) => String(s.assignment) === String(a._id));
    const isOverdue = Boolean(a.deadline && now > new Date(a.deadline));

    let derivedStatus = 'to_do';
    if (sub) {
      if (sub.status === 'resubmission_requested') derivedStatus = 'resubmission_required';
      else if (sub.status === 'evaluated') derivedStatus = 'evaluated';
      else derivedStatus = 'submitted';
    } else if (isOverdue) {
      derivedStatus = 'overdue';
    }

    const hasSubmitted = Boolean(sub && !sub.isDraft);
    const isEvaluated = Boolean(sub && sub.status === 'evaluated');

    return viewAssignment(a, {
      submission: sub ? viewSubmission(sub) : null,
      derivedStatus,
      isOverdue,
      hasSubmitted,
      isEvaluated,
    });
  });

  const counts = {
    all: items.length,
    to_do: items.filter((x) => x.derivedStatus === 'to_do').length,
    submitted: items.filter((x) => x.hasSubmitted).length,
    evaluated: items.filter((x) => x.isEvaluated).length,
    resubmission: items.filter((x) => x.derivedStatus === 'resubmission_required').length,
    overdue: items.filter((x) => x.derivedStatus === 'overdue').length,
  };

  res.json({ items, counts });
}));

studentAssignments.get('/:id', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const a = await Assignment.findById(mustId(req.params.id))
    .populate('course', 'title code')
    .populate('trainer', 'name email avatar')
    .lean();

  if (!a || a.status !== 'published') throw new ApiError(404, 'Assignment not found');
  await assertStudentHasCourse(sid, a.course._id || a.course);

  if (a.targetType === 'students' && !a.assignedStudents.some((s) => String(s) === String(sid))) {
    throw new ApiError(403, 'This assignment is not assigned to you');
  }

  const sub = await AssignmentSubmission.findOne({ assignment: a._id, student: sid }).lean();

  res.json({
    assignment: viewAssignment(a),
    submission: sub ? viewSubmission(sub) : null,
  });
}));

const submitBodySchema = z.object({
  textSubmission: z.string().max(50000).optional(),
  linkSubmission: z.string().trim().max(2000).optional(),
  isDraft: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
});

// Submit / Resubmit assignment
studentAssignments.post('/:id/submit', (req, res, next) => uploadAssignmentFiles(req, res, next), asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const files = req.files || [];
  try {
    const a = await Assignment.findById(mustId(req.params.id));
    if (!a || a.status !== 'published') throw new ApiError(404, 'Assignment not found');
    await assertStudentHasCourse(sid, a.course);

    if (a.targetType === 'students' && !a.assignedStudents.some((s) => String(s) === String(sid))) {
      throw new ApiError(403, 'This assignment is not assigned to you');
    }

    const body = submitBodySchema.parse(req.body);
    const textSubmission = body.textSubmission;
    const linkSubmission = body.linkSubmission;
    const isDraft = body.isDraft === 'true' || body.isDraft === true;

    if (linkSubmission && /^(?:javascript|data|vbscript):/i.test(linkSubmission)) {
      throw new ApiError(400, 'Unsupported URL scheme in link submission');
    }

    const hasFiles = files.length > 0;
    const hasLink = Boolean(linkSubmission && linkSubmission.trim());
    const hasText = Boolean(textSubmission && textSubmission.trim());

    const allowed = Array.isArray(a.allowedFormats) && a.allowedFormats.length ? a.allowedFormats : ALLOWED_FORMATS;
    if (hasFiles && !allowed.includes('file')) throw new ApiError(400, 'File uploads are not allowed for this assignment');
    if (hasLink && !allowed.includes('link')) throw new ApiError(400, 'Link submissions are not allowed for this assignment');
    if (hasText && !allowed.includes('text')) throw new ApiError(400, 'Text submissions are not allowed for this assignment');

    let sub = await AssignmentSubmission.findOne({ assignment: a._id, student: sid });

    const effectiveText = textSubmission !== undefined ? textSubmission : sub?.textSubmission;
    const effectiveLink = linkSubmission !== undefined ? linkSubmission : sub?.linkSubmission;
    if (!isDraft && !hasFiles && !hasLink && !hasText && !(sub?.files?.length) && !(effectiveText && effectiveText.trim()) && !(effectiveLink && effectiveLink.trim())) {
      throw new ApiError(400, 'Please provide a file, external link, or text answer to submit');
    }

    // AUDIT FIX: Prevent reverting already-submitted/evaluated work to a draft to bypass deadlines
    if (isDraft && sub && !sub.isDraft && sub.status !== 'resubmission_requested') {
      throw new ApiError(400, 'Submitted assignments cannot be reverted to a draft');
    }

    // Enforce resubmission and deadline rules on actual submissions
    if (sub && !sub.isDraft && sub.status !== 'resubmission_requested' && !a.allowResubmission) {
      throw new ApiError(403, 'Resubmission is not allowed for this assignment');
    }
    if (!isDraft) {
      const now = new Date();
      if (sub?.status === 'resubmission_requested') {
        if (sub.resubmissionDeadline && now > new Date(sub.resubmissionDeadline) && !a.allowLateSubmission) {
          throw new ApiError(403, 'The resubmission deadline has passed');
        }
      } else if (a.deadline && now > new Date(a.deadline) && !a.allowLateSubmission) {
        throw new ApiError(403, 'The submission deadline has passed');
      }
    }

    // Persist uploaded files
    const persistedFiles = [];
    for (const f of files) {
      persistedFiles.push(await persistFile(f, { kind: 'submission', assignmentId: a._id, studentId: req.user._id }));
    }

    if (sub) {
      const wasDraft = sub.status === 'draft' || sub.isDraft;
      // If already submitted and this is a resubmission, preserve history
      if (sub.status === 'resubmission_requested' || sub.status === 'submitted' || sub.status === 'evaluated') {
        if (!sub.history) sub.history = [];
        sub.history.push({
          attemptNo: sub.attemptNo || 1,
          textSubmission: sub.textSubmission || '',
          linkSubmission: sub.linkSubmission || '',
          files: sub.files || [],
          submittedAt: sub.submittedAt || new Date(),
          marks: sub.marks,
          feedback: sub.feedback,
          evaluatedAt: sub.evaluatedAt,
          resubmissionReason: sub.resubmissionReason,
          resubmissionDeadline: sub.resubmissionDeadline,
        });
      }

      if (persistedFiles.length > 0) {
        if (wasDraft && Array.isArray(sub.files) && sub.files.length > 0) {
          for (const oldFile of sub.files) {
            await deleteStored(oldFile);
          }
        }
        sub.files = persistedFiles;
      }
      if (textSubmission !== undefined) sub.textSubmission = textSubmission;
      if (linkSubmission !== undefined) sub.linkSubmission = linkSubmission;
      sub.submittedAt = new Date();
      sub.status = isDraft ? 'draft' : 'submitted';
      sub.isDraft = isDraft;
      if (!isDraft) {
        sub.marks = null;
        sub.feedback = '';
        sub.resubmissionReason = '';
        // AUDIT FIX: Do not increment attemptNo when finalizing an initial draft
        if (!wasDraft) {
          sub.attemptNo = (sub.attemptNo || 1) + 1;
        }
      }
      await sub.save();
    } else {
      sub = await AssignmentSubmission.create({
        assignment: a._id,
        course: a.course,
        trainer: a.trainer,
        student: sid,
        files: persistedFiles,
        textSubmission: textSubmission || '',
        linkSubmission: linkSubmission || '',
        submittedAt: new Date(),
        status: isDraft ? 'draft' : 'submitted',
        isDraft,
        attemptNo: 1,
      });
    }

    if (!isDraft) {
      const studentUser = await User.findById(sid).select('name');
      await notifyUsers([a.trainer], {
        title: 'New assignment submission',
        body: `${studentUser?.name || 'A student'} submitted "${a.title}"`,
        type: 'assignment_submission',
        link: '/trainer/quizzes',
        sender: sid,
      });

      emitToUser(String(a.trainer), 'assignment:submitted', { assignmentId: String(a._id), submissionId: String(sub._id) });
      emitToUser(String(a.trainer), 'assignment:changed', { assignmentId: String(a._id) });
      emitToAdmins('assignment:submitted', { assignmentId: String(a._id), submissionId: String(sub._id) });
      emitToAdmins('assignment:changed', { assignmentId: String(a._id) });
      emitToAdmins('admin:stats_updated', { type: 'assignment_submitted' });
      emitToUser(String(sid), 'assignment:submitted', { assignmentId: String(a._id), submissionId: String(sub._id) });
      emitToUser(String(sid), 'assignment:changed', { assignmentId: String(a._id) });
      await logActivity(req.user, 'assignment_submission', { entity: 'assignment', entityId: a._id, detail: a.title });
    }

    res.status(201).json({ submission: viewSubmission(sub) });
  } catch (e) {
    await cleanupAll(files);
    throw e;
  }
}));

/* ---------------------------------------------------------------- 3. ADMIN ASSIGNMENT MONITORING */
adminAssignments.use(authenticate, requireRole('admin'));

adminAssignments.get('/', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.course) filter.course = mustId(req.query.course);
  if (req.query.trainer) filter.trainer = mustId(req.query.trainer);
  if (req.query.status && ASSIGNMENT_STATUSES.includes(String(req.query.status))) filter.status = String(req.query.status);
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');

  const assignments = await Assignment.find(filter)
    .populate('course', 'title code')
    .populate('trainer', 'name email avatar')
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  const aIds = assignments.map((a) => a._id);
  const submissions = await AssignmentSubmission.find({ assignment: { $in: aIds } })
    .populate('student', 'name email avatar')
    .lean();

  const now = new Date();
  let totalAssignedStudents = 0;
  let totalPendingSubmissions = 0;
  let totalSubmitted = 0;
  let totalEvaluated = 0;
  let totalOverdue = 0;
  let totalResubmissions = 0;

  const items = await Promise.all(
    assignments.map(async (a) => {
      const subs = submissions.filter((s) => String(s.assignment) === String(a._id));
      const assignedStudentIds = await getAssignedStudentIds(a);
      const stats = calculateAssignmentStats(a, subs, assignedStudentIds, now);

      totalAssignedStudents += stats.assignedStudents;
      totalPendingSubmissions += stats.pendingCount;
      totalSubmitted += stats.submittedCount;
      totalEvaluated += stats.evaluatedCount;
      totalOverdue += stats.overdueCount;
      totalResubmissions += stats.resubmissionCount;

      return viewAssignment(a, { stats });
    })
  );

  res.json({
    items,
    stats: {
      totalAssignments: assignments.length,
      assignedStudents: totalAssignedStudents,
      pendingSubmissions: totalPendingSubmissions,
      submittedAssignments: totalSubmitted,
      evaluatedAssignments: totalEvaluated,
      overdueAssignments: totalOverdue,
      resubmissionRequests: totalResubmissions,
    },
  });
}));

adminAssignments.get('/:id', asyncHandler(async (req, res) => {
  const a = await Assignment.findById(mustId(req.params.id))
    .populate('course', 'title code')
    .populate('trainer', 'name email avatar')
    .populate('assignedStudents', 'name email avatar')
    .lean();

  if (!a) throw new ApiError(404, 'Assignment not found');

  const subs = await AssignmentSubmission.find({ assignment: a._id })
    .populate('student', 'name email avatar')
    .sort({ submittedAt: -1 })
    .lean();

  // Find all assigned students (either explicitly or via course enrollment)
  let assignedStudents = [];
  if (a.targetType === 'students') {
    assignedStudents = a.assignedStudents || [];
  } else {
    const sIds = await studentIdsOfCourse(a.course?._id || a.course);
    assignedStudents = await User.find({ _id: { $in: sIds } }).select('name email avatar').lean();
  }

  const assignedStudentIds = assignedStudents.map((s) => String(s._id));
  const now = new Date();
  const stats = calculateAssignmentStats(a, subs, assignedStudentIds, now);
  const maxMarks = a.maxMarks || 100;
  const passingMarks = a.passingMarks != null ? a.passingMarks : Math.round(maxMarks * 0.4);
  const hasDeadline = Boolean(a.deadline);
  const deadlineDate = hasDeadline ? new Date(a.deadline) : null;
  const isOverdue = Boolean(deadlineDate && now > deadlineDate);

  const studentMonitoring = assignedStudents.map((st) => {
    const sub = subs.find((s) => String(s.student?._id || s.student) === String(st._id));
    if (sub && !sub.isDraft) {
      const isLate = Boolean(deadlineDate && new Date(sub.submittedAt) > deadlineDate);
      const isEvaluated = sub.status === 'evaluated';
      const isPassed = isEvaluated && sub.marks != null && sub.marks >= passingMarks;
      const isFailed = isEvaluated && sub.marks != null && sub.marks < passingMarks;
      const percentage = isEvaluated && maxMarks > 0 ? round((sub.marks / maxMarks) * 100, 1) : null;

      return {
        student: st,
        submissionDate: sub.submittedAt,
        status: sub.status,
        evaluationStatus: isEvaluated ? 'evaluated' : sub.status === 'resubmission_requested' ? 'revision_requested' : 'under_review',
        marks: isEvaluated ? `${sub.marks} / ${maxMarks}` : 'Pending',
        numericMarks: sub.marks,
        percentage,
        isPassed,
        isFailed,
        isLate,
        attemptNo: sub.attemptNo || 1,
        feedback: sub.feedback || '',
        evaluatedAt: sub.evaluatedAt || null,
        resubmissionReason: sub.resubmissionReason || '',
        resubmissionDeadline: sub.resubmissionDeadline || null,
        trainer: a.trainer?.name || '—',
        submission: viewSubmission(sub),
      };
    } else {
      return {
        student: st,
        submissionDate: null,
        status: isOverdue ? 'overdue' : 'not_submitted',
        evaluationStatus: 'pending',
        marks: '—',
        numericMarks: null,
        percentage: null,
        isPassed: false,
        isFailed: false,
        isLate: false,
        attemptNo: null,
        feedback: '',
        evaluatedAt: null,
        resubmissionReason: '',
        resubmissionDeadline: null,
        trainer: a.trainer?.name || '—',
        submission: null,
      };
    }
  });

  res.json({
    assignment: viewAssignment(a, { stats }),
    submissions: subs.map(viewSubmission),
    studentMonitoring,
    stats,
  });
}));

/* ---------------------------------------------------------------- 4. FILE STREAMING */
assignmentFilesRouter.use(authenticate);

assignmentFilesRouter.get('/:id/reference-file/:index', asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(req.params.index)) throw new ApiError(400, 'Invalid file index');
  const a = await Assignment.findById(mustId(req.params.id));
  if (!a) throw new ApiError(404, 'Assignment not found');

  if (req.user.role === 'trainer') {
    if (String(a.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertTrainerOwnsCourse(req.user._id, a.course);
  }
  if (req.user.role === 'student') {
    if (a.status !== 'published') throw new ApiError(404, 'Assignment not found');
    await assertStudentHasCourse(req.user._id, a.course);
    if (a.targetType === 'students' && !(a.assignedStudents || []).some((s) => String(s) === String(req.user._id))) {
      throw new ApiError(403, 'Forbidden');
    }
  }

  const idx = parseInt(req.params.index, 10);
  const file = a.referenceFiles?.[idx];
  if (!file) throw new ApiError(404, 'File not found');

  await sendStored(req, res, file, { download: req.query.download === '1' });
}));

assignmentFilesRouter.get('/submissions/:id/file/:index', asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(req.params.index)) throw new ApiError(400, 'Invalid file index');
  const sub = await AssignmentSubmission.findById(mustId(req.params.id));
  if (!sub) throw new ApiError(404, 'Submission not found');

  if (req.user.role === 'trainer') {
    if (String(sub.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertTrainerOwnsCourse(req.user._id, sub.course);
  }
  if (req.user.role === 'student') {
    if (String(sub.student) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertStudentHasCourse(req.user._id, sub.course);
  }

  const idx = parseInt(req.params.index, 10);
  const file = sub.files?.[idx];
  if (!file) throw new ApiError(404, 'File not found');

  await sendStored(req, res, file, { download: req.query.download === '1' });
}));

assignmentFilesRouter.get('/submissions/:id/history/:historyIndex/file/:index', asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(req.params.historyIndex) || !/^\d+$/.test(req.params.index)) throw new ApiError(400, 'Invalid file index');
  const sub = await AssignmentSubmission.findById(mustId(req.params.id));
  if (!sub) throw new ApiError(404, 'Submission not found');

  if (req.user.role === 'trainer') {
    if (String(sub.trainer) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertTrainerOwnsCourse(req.user._id, sub.course);
  }
  if (req.user.role === 'student') {
    if (String(sub.student) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertStudentHasCourse(req.user._id, sub.course);
  }

  const hIdx = parseInt(req.params.historyIndex, 10);
  const fileIdx = parseInt(req.params.index, 10);
  const file = sub.history?.[hIdx]?.files?.[fileIdx];
  if (!file) throw new ApiError(404, 'File not found');

  await sendStored(req, res, file, { download: req.query.download === '1' });
}));
