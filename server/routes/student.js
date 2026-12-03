import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt, StudyMaterial, Certificate, Assignment, AssignmentSubmission } from '../models/Learning.js';
import { LiveClass, Notification } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, round } from '../utils/http.js';
import { courseIdsOfStudent, assertStudentHasCourse, trainerOfStudent, studentLiveClassFilter, isStudentAssignedToVideo, studentMaterialFilter, isStudentAssignedToQuiz } from '../services/access.js';
import { studentCourseState, assertStudentCanUseVideo, recordHeartbeat, startAttempt, submitAttempt, attemptResult, videoQuizPassMarks } from '../services/learning.js';
import { studentMetrics } from '../services/metrics.js';
import { isOnline } from '../sockets/index.js';
import { config } from '../config/env.js';
import { liveStatus } from './live.js';

const router = Router();
router.use(authenticate, requireRole('student'));

async function myCourses(studentId) {
  const ids = await courseIdsOfStudent(studentId);
  return Course.find({ _id: { $in: ids } }).populate('trainer', 'name email phone avatar').sort({ title: 1 }).lean();
}

router.get('/dashboard', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const courses = await myCourses(sid);
  const m = (await studentMetrics([sid])).get(String(sid));
  const t = await trainerOfStudent(sid);
  const trainer = t ? await User.findById(t.trainerId).select('name email phone avatar') : null;
  const cIds = courses.map((c) => c._id);
  const [upcoming, notifications, materials, weekly, certs] = await Promise.all([
    LiveClass.find({ course: { $in: cIds }, isDeleted: { $ne: true }, ...studentLiveClassFilter(sid), status: { $in: ['scheduled', 'live'] }, endsAt: { $gte: new Date() } }).populate('course', 'title').populate('trainer', 'name').sort({ startsAt: 1 }).limit(4).lean(),
    Notification.find({ recipient: sid }).sort({ createdAt: -1 }).limit(5).lean(),
    StudyMaterial.find({ course: { $in: cIds }, ...studentMaterialFilter(sid) }).populate('course', 'title').sort({ createdAt: -1 }).limit(4).select('title type course createdAt').lean(),
    QuizAttempt.find({ student: sid, kind: 'weekly', status: 'submitted' }).populate('quiz', 'title week').sort({ submittedAt: -1 }).limit(6).lean(),
    Certificate.countDocuments({ student: sid, status: 'issued' }),
  ]);
  const o = m?.overall || {};
  res.json({
    trainer, team: m?.teamName || null,
    stats: { assignedCourses: courses.length, completedVideos: o.completedVideos || 0, remainingVideos: o.remainingVideos || 0, totalVideos: o.totalVideos || 0, progressPct: o.progressPct || 0, pendingQuizzes: o.pendingQuizzes || 0, passedQuizzes: o.passedQuizzes || 0, avgPct: o.avgPct || 0, certificates: certs },
    courses: (m?.courses || []).map((c) => ({ ...c, image: courses.find((x) => String(x._id) === String(c.courseId))?.image })),
    // AUDIT FIX: Compute liveStatus dynamically for upcoming classes
    upcoming: upcoming.map((c) => ({ ...c, status: liveStatus(c) })), notifications, materials,
    weekly: weekly.map((a) => ({ title: a.quiz?.title, week: a.quiz?.week, marks: a.marks, maxMarks: a.maxMarks, percentage: a.percentage, passed: a.passed, submittedAt: a.submittedAt })),
  });
}));

router.get('/courses', asyncHandler(async (req, res) => {
  const courses = await myCourses(req.user._id);
  const m = (await studentMetrics([req.user._id])).get(String(req.user._id));
  res.json({ items: courses.map((c) => ({ ...c, ...m?.courses.find((x) => String(x.courseId) === String(c._id)), _id: c._id, image: c.image })) });
}));

router.get('/courses/:id', asyncHandler(async (req, res) => {
  const courseId = mustId(req.params.id);
  await assertStudentHasCourse(req.user._id, courseId);
  const course = await Course.findById(courseId).populate('trainer', 'name email avatar').lean();
  const [state, materials] = await Promise.all([studentCourseState(req.user._id, courseId), StudyMaterial.find({ course: courseId }).select('title type video chapterTitle').lean()]);
  res.json({ course, ...state, materialCount: materials.length });
}));

router.get('/videos/:id', asyncHandler(async (req, res) => {
  const video = await assertStudentCanUseVideo(req.user._id, mustId(req.params.id));
  const state = await studentCourseState(req.user._id, video.course);
  const idx = state.videos.findIndex((v) => String(v._id) === String(video._id));
  const rawQuiz = await Quiz.findOne({ video: video._id, status: 'published' }).select('_id title targetType assignedStudents');
  const quiz = rawQuiz && isStudentAssignedToQuiz(rawQuiz, req.user._id) ? rawQuiz : null;
  const attempts = quiz ? await QuizAttempt.find({ quiz: quiz._id, student: req.user._id, status: 'submitted' }).sort({ attemptNo: 1 }).select('attemptNo marks maxMarks passed submittedAt').lean() : [];
  res.json({
    video: { _id: video._id, title: video.title, chapterTitle: video.chapterTitle, description: video.description, durationSec: video.durationSec, streamUrl: `/api/videos/${video._id}/stream` },
    progress: state.videos[idx], next: state.videos[idx + 1] ? { _id: state.videos[idx + 1]._id, title: state.videos[idx + 1].title, locked: state.videos[idx + 1].locked } : null,
    // AUDIT FIX: Use config.watchCompletionRatio as single source of truth
    quiz: quiz ? { _id: quiz._id, title: quiz.title } : null, attempts, completionRatio: config.watchCompletionRatio,
  });
}));

router.post('/videos/:id/heartbeat', validate(z.object({ position: z.number().min(0).max(100000), playing: z.boolean() })), asyncHandler(async (req, res) => {
  res.json(await recordHeartbeat(req.user._id, mustId(req.params.id), req.body));
}));

/* ---------------------------------------------------------------- quizzes */
router.get('/quizzes', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const cIds = await courseIdsOfStudent(sid);
  const courses = await Course.find({ _id: { $in: cIds } }).select('title trainer').populate('trainer', 'name avatar').lean();
  const quizzes = await Quiz.find({
    course: { $in: cIds },
    status: 'published',
    $or: [
      { targetType: 'all' },
      { targetType: { $exists: false } },
      { assignedStudents: sid },
    ],
  })
    .populate('video', 'title chapterTitle sequence assignedStudents status')
    .populate('trainer', 'name avatar')
    .lean();
  const visibleQuizzes = quizzes.filter((q) => {
    if (q.kind === 'video') {
      if (!q.video || q.video.status !== 'published') return false;
      return isStudentAssignedToVideo(q.video, sid);
    }
    return true;
  });
  const attempts = await QuizAttempt.find({ student: sid, quiz: { $in: visibleQuizzes.map((q) => q._id) } }).sort({ attemptNo: 1 }).lean();
  const states = new Map();
  for (const c of cIds) states.set(c, await studentCourseState(sid, c));
  const now = new Date();
  const items = visibleQuizzes.map((q) => {
    const mine = attempts.filter((a) => String(a.quiz) === String(q._id));
    const done = mine.filter((a) => a.status === 'submitted');
    const best = done.length ? done.reduce((b, a) => (a.percentage > b.percentage ? a : b)) : null;
    let status;
    if (q.kind === 'video') {
      const v = states.get(String(q.course))?.videos.find((x) => String(x._id) === String(q.video?._id));
      status = !v || v.locked ? 'locked' : best?.passed ? 'completed' : !v.watchCompleted ? 'watch_video' : done.length ? 'retry' : 'available';
    } else {
      // AUDIT FIX: Only treat weekly quiz as completed by maxAttempts when maxAttempts > 0
      status = q.maxAttempts > 0 && done.length >= q.maxAttempts ? 'completed' : q.availableFrom && now < q.availableFrom ? 'upcoming' : q.availableTo && now > q.availableTo ? 'closed' : 'available';
    }
    const crs = courses.find((c) => String(c._id) === String(q.course));
    return {
      _id: q._id, kind: q.kind, title: q.title, week: q.week,
      course: crs ? { _id: crs._id, title: crs.title } : null,
      trainer: q.trainer || crs?.trainer || null,
      video: q.video ? { _id: q.video._id, title: q.video.title, chapterTitle: q.video.chapterTitle } : null,
      questionCount: q.questions.length, durationMin: q.durationMin, maxMarks: q.kind === 'video' ? q.questions.length : q.maxMarks, passMarks: q.kind === 'video' ? videoQuizPassMarks(q) : q.passMarks, availableFrom: q.availableFrom, availableTo: q.availableTo, status,
      attemptsUsed: done.length, maxAttempts: q.maxAttempts, bestMarks: best?.marks ?? null, bestPassed: best?.passed ?? null,
      attempts: done.map((a) => ({ _id: a._id, attemptNo: a.attemptNo, marks: a.marks, maxMarks: a.maxMarks, correct: a.correct, incorrect: a.incorrect, attempted: a.attempted, percentage: a.percentage, passed: a.passed, submittedAt: a.submittedAt })),
      inProgressAttemptId: mine.find((a) => a.status === 'in_progress')?._id || null,
    };
  });
  res.json({ items });
}));

router.post('/quizzes/:id/start', asyncHandler(async (req, res) => {
  res.json(await startAttempt(req.user._id, mustId(req.params.id)));
}));

router.post('/attempts/:id/submit', validate(z.object({
  answers: z.array(z.object({
    questionId: z.string(),
    selectedPosition: z.number().int().min(0).max(7).nullable().optional().default(null),
    selectedPositions: z.array(z.number().int().min(0).max(7)).optional().default([]),
    selectedText: z.string().max(1000).optional().default(''),
  })).max(100),
})), asyncHandler(async (req, res) => {
  res.json(await submitAttempt(req.user, mustId(req.params.id), req.body.answers.filter((a) => a.selectedPosition !== null || (a.selectedPositions && a.selectedPositions.length > 0) || (a.selectedText && a.selectedText.trim().length > 0))));
}));

router.get('/attempts/:id', asyncHandler(async (req, res) => {
  const a = await QuizAttempt.findById(mustId(req.params.id));
  if (!a || String(a.student) !== String(req.user._id)) throw new ApiError(404, 'Attempt not found');
  await assertStudentHasCourse(req.user._id, a.course);
  if (a.status !== 'submitted') throw new ApiError(409, 'Results are available after you submit the quiz');
  // AUDIT FIX: Return 404 cleanly if the parent quiz was deleted instead of crashing in attemptResult
  const quiz = await Quiz.findById(a.quiz);
  if (!quiz) throw new ApiError(404, 'Quiz not found');
  res.json({ result: attemptResult(quiz, a) });
}));

/* ---------------------------------------------------------------- Assignment Performance Helpers */
// AUDIT FIX: Omit internal storage key/provider from student assignment file metadata
const safeFile = (f) => (!f ? null : { originalName: f.originalName, mime: f.mime, size: f.size });

const viewAssignmentFiles = (a) => ({
  ...a,
  referenceFiles: (a.referenceFiles || []).map((f, i) => ({
    ...safeFile(f),
    index: i,
    downloadUrl: `/api/assignments/${a._id}/reference-file/${i}?download=1`,
    previewUrl: `/api/assignments/${a._id}/reference-file/${i}`,
  })),
});

const viewSubmissionFiles = (s) => (!s ? null : {
  ...s,
  files: (s.files || []).map((f, i) => ({
    ...safeFile(f),
    index: i,
    downloadUrl: `/api/assignments/submissions/${s._id}/file/${i}?download=1`,
    previewUrl: `/api/assignments/submissions/${s._id}/file/${i}`,
  })),
  history: (s.history || []).map((h, hIdx) => ({
    ...h,
    files: (h.files || []).map((f, i) => ({
      ...safeFile(f),
      index: i,
      downloadUrl: `/api/assignments/submissions/${s._id}/history/${hIdx}/file/${i}?download=1`,
      previewUrl: `/api/assignments/submissions/${s._id}/history/${hIdx}/file/${i}`,
    })),
  })),
});

export async function getStudentAssignmentPerformance(studentId, courseIds) {
  const sid = studentId;
  const assignments = await Assignment.find({
    course: { $in: courseIds },
    status: 'published',
    $or: [
      { targetType: 'all' },
      { targetType: { $exists: false } },
      { assignedStudents: sid },
    ],
  })
    .populate('course', 'title code')
    .populate('trainer', 'name email avatar')
    .sort({ deadline: 1, createdAt: -1 })
    .lean();

  const aIds = assignments.map((a) => a._id);
  const submissions = await AssignmentSubmission.find({ assignment: { $in: aIds }, student: sid })
    .populate('trainer', 'name email avatar')
    .lean();

  const now = new Date();

  const items = assignments.map((a) => {
    const rawSub = submissions.find((s) => String(s.assignment) === String(a._id));
    const sub = viewSubmissionFiles(rawSub);
    const hasDeadline = Boolean(a.deadline);
    const deadlineDate = hasDeadline ? new Date(a.deadline) : null;
    const isOverdue = Boolean(deadlineDate && now > deadlineDate);
    const maxMarks = a.maxMarks || 100;
    const passingMarks = a.passingMarks != null ? a.passingMarks : Math.round(maxMarks * 0.4);

    let status = 'not_started';
    let result = 'pending';
    let obtainedMarks = null;
    let percentage = null;
    let isEvaluated = false;
    let isPassed = false;
    let isFailed = false;

    if (sub) {
      if (sub.status === 'evaluated') {
        isEvaluated = true;
        obtainedMarks = sub.marks != null ? sub.marks : 0;
        percentage = maxMarks > 0 ? round((obtainedMarks / maxMarks) * 100, 1) : 0;
        isPassed = obtainedMarks >= passingMarks;
        isFailed = !isPassed;
        status = 'evaluated';
        result = isPassed ? 'passed' : 'failed';
      } else if (sub.status === 'resubmission_requested') {
        status = 'revision_requested';
        result = 'revision';
      } else if (sub.isDraft) {
        status = 'in_progress';
        result = 'pending';
      } else {
        const isLate = Boolean(deadlineDate && new Date(sub.submittedAt) > deadlineDate);
        status = isLate ? 'late_submitted' : 'submitted';
        result = 'under_review';
      }
    } else {
      if (isOverdue) {
        status = 'overdue';
        result = 'not_started';
      } else {
        status = 'not_started';
        result = 'not_started';
      }
    }

    const formattedAssignment = viewAssignmentFiles(a);

    return {
      _id: a._id,
      title: a.title,
      description: a.description || '',
      instructions: a.instructions || '',
      chapterTitle: a.chapterTitle || '',
      course: a.course ? { _id: a.course._id, title: a.course.title, code: a.course.code } : null,
      trainer: a.trainer ? { _id: a.trainer._id, name: a.trainer.name, email: a.trainer.email, avatar: a.trainer.avatar } : null,
      assignedDate: a.publishedAt || a.createdAt,
      deadline: a.deadline,
      submissionDate: sub?.submittedAt || null,
      maxMarks,
      passingMarks,
      obtainedMarks,
      percentage,
      status,
      result,
      isEvaluated,
      isPassed,
      isFailed,
      isOverdue,
      feedback: sub?.feedback || '',
      evaluatedAt: sub?.evaluatedAt || null,
      evaluator: sub?.trainer ? { name: sub.trainer.name, email: sub.trainer.email } : (a.trainer ? { name: a.trainer.name } : null),
      resubmissionReason: sub?.resubmissionReason || '',
      resubmissionDeadline: sub?.resubmissionDeadline || null,
      attemptNo: sub?.attemptNo || 1,
      submission: sub,
      referenceFiles: formattedAssignment.referenceFiles,
      history: sub?.history || [],
    };
  });

  const evaluatedItems = items.filter((x) => x.isEvaluated);
  const evaluatedCount = evaluatedItems.length;
  const passedCount = evaluatedItems.filter((x) => x.isPassed).length;
  const failedCount = evaluatedItems.filter((x) => x.isFailed).length;
  const submittedCount = items.filter((x) => x.submission && !x.submission.isDraft).length;
  const revisionCount = items.filter((x) => x.status === 'revision_requested').length;
  const pendingCount = items.length - evaluatedCount;

  const totalObtainedMarks = round(evaluatedItems.reduce((acc, x) => acc + (x.obtainedMarks || 0), 0), 2);
  const totalMaxMarks = evaluatedItems.reduce((acc, x) => acc + (x.maxMarks || 0), 0);
  const avgPct = evaluatedCount > 0 ? round(evaluatedItems.reduce((acc, x) => acc + x.percentage, 0) / evaluatedCount, 1) : null;

  return {
    items,
    metrics: {
      totalAssigned: items.length,
      submittedCount,
      evaluatedCount,
      pendingCount,
      passedCount,
      failedCount,
      revisionCount,
      totalObtainedMarks,
      totalMaxMarks,
      avgPct,
    },
  };
}

router.get('/performance', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const coursesList = await myCourses(sid);
  const cIds = coursesList.map((c) => c._id);
  const m = (await studentMetrics([sid])).get(String(sid));
  const attempts = await QuizAttempt.find({ student: sid, status: 'submitted' })
    .populate('quiz', 'title kind week')
    .sort({ submittedAt: 1 })
    .lean();

  const { items: assignmentItems, metrics: assignmentMetrics } = await getStudentAssignmentPerformance(sid, cIds);

  const o = m?.overall || {};
  const quizObtained = round((o.videoQuizObtained || 0) + (o.weeklyObtained || 0), 2);
  const quizMax = (o.videoQuizMax || 0) + (o.weeklyMax || 0);
  const quizAvgPct = o.avgPct || 0;
  const quizAttemptsCount = o.attempts || attempts.length;
  const quizPassedCount = o.passedQuizzes || 0;
  const quizFailedCount = o.failedQuizzes || 0;

  // Combined totals
  const totalObtainedMarks = round(quizObtained + assignmentMetrics.totalObtainedMarks, 2);
  const totalMaxMarks = quizMax + assignmentMetrics.totalMaxMarks;
  const combinedAssessmentPct = totalMaxMarks > 0
    ? round((totalObtainedMarks / totalMaxMarks) * 100, 1)
    : (quizMax > 0 ? quizAvgPct : 0);

  const totalPassed = quizPassedCount + assignmentMetrics.passedCount;
  const totalFailed = quizFailedCount + assignmentMetrics.failedCount;

  // Course-wise aggregation
  const enhancedCourses = (m?.courses || []).map((c) => {
    const crsCourse = coursesList.find((x) => String(x._id) === String(c.courseId));
    const courseAssignments = assignmentItems.filter((a) => String(a.course?._id) === String(c.courseId));
    const courseEvalAssignments = courseAssignments.filter((a) => a.isEvaluated);

    const cQuizObtained = round((c.videoQuizObtained || 0) + (c.weeklyObtained || 0), 2);
    const cQuizMax = (c.videoQuizMax || 0) + (c.weeklyMax || 0);
    const cQuizAvgPct = c.avgPct || 0;

    const cAssignObtained = round(courseEvalAssignments.reduce((acc, a) => acc + (a.obtainedMarks || 0), 0), 2);
    const cAssignMax = courseEvalAssignments.reduce((acc, a) => acc + (a.maxMarks || 0), 0);
    const cAssignAvgPct = courseEvalAssignments.length > 0
      ? round(courseEvalAssignments.reduce((acc, a) => acc + a.percentage, 0) / courseEvalAssignments.length, 1)
      : null;

    const cTotalObtained = round(cQuizObtained + cAssignObtained, 2);
    const cTotalMax = cQuizMax + cAssignMax;
    const cOverallPct = cTotalMax > 0
      ? round((cTotalObtained / cTotalMax) * 100, 1)
      : (cQuizMax > 0 ? cQuizAvgPct : 0);

    const isCourseCompleted = c.completedVideos === c.totalVideos && c.totalVideos > 0;
    const finalResult = cTotalMax === 0 ? 'in_progress' : cOverallPct >= 40 ? 'passed' : 'failed';

    return {
      ...c,
      image: crsCourse?.image || null,
      quizObtained: cQuizObtained,
      quizMax: cQuizMax,
      quizAvgPct: cQuizAvgPct,
      assignmentObtained: cAssignObtained,
      assignmentMax: cAssignMax,
      assignmentAvgPct: cAssignAvgPct,
      assignmentTotalCount: courseAssignments.length,
      assignmentEvaluatedCount: courseEvalAssignments.length,
      totalObtained: cTotalObtained,
      totalMax: cTotalMax,
      overallCoursePct: cOverallPct,
      finalResult,
      isCompleted: isCourseCompleted,
    };
  });

  const summary = {
    overallProgress: {
      percentage: o.progressPct || 0,
      completedVideos: o.completedVideos || 0,
      totalVideos: o.totalVideos || 0,
    },
    quizAverage: {
      avgPct: quizAvgPct,
      attempts: quizAttemptsCount,
      passed: quizPassedCount,
      failed: quizFailedCount,
    },
    assignmentAverage: {
      avgPct: assignmentMetrics.avgPct,
      evaluated: assignmentMetrics.evaluatedCount,
      totalAssigned: assignmentMetrics.totalAssigned,
    },
    totalMarks: {
      obtained: totalObtainedMarks,
      max: totalMaxMarks,
      percentage: combinedAssessmentPct,
    },
    passedFailed: {
      totalPassed,
      totalFailed,
      passedQuizzes: quizPassedCount,
      failedQuizzes: quizFailedCount,
      passedAssignments: assignmentMetrics.passedCount,
      failedAssignments: assignmentMetrics.failedCount,
    },
    assignmentStatus: {
      pending: assignmentMetrics.pendingCount,
      submitted: assignmentMetrics.submittedCount,
      evaluated: assignmentMetrics.evaluatedCount,
      revisionRequested: assignmentMetrics.revisionCount,
    },
  };

  res.json({
    overall: {
      ...o,
      quizAvgPct,
      quizAttempts: quizAttemptsCount,
      quizObtainedMarks: quizObtained,
      quizMaxMarks: quizMax,
    },
    assignmentMetrics,
    summary,
    courses: enhancedCourses,
    trend: attempts.map((a) => ({
      date: a.submittedAt,
      title: a.quiz?.title,
      kind: a.kind,
      percentage: a.percentage,
      marks: a.marks,
      maxMarks: a.maxMarks,
      passed: a.passed,
      attemptNo: a.attemptNo,
    })),
    assignments: assignmentItems,
    totalMarks: totalObtainedMarks,
    totalMax: totalMaxMarks,
    combinedAssessmentPct,
  });
}));

router.get('/performance/assignments', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const coursesList = await myCourses(sid);
  const cIds = coursesList.map((c) => c._id);
  const data = await getStudentAssignmentPerformance(sid, cIds);
  res.json(data);
}));

router.get('/performance/assignments/:id', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const coursesList = await myCourses(sid);
  const cIds = coursesList.map((c) => c._id);
  const { items } = await getStudentAssignmentPerformance(sid, cIds);
  const item = items.find((x) => String(x._id) === String(req.params.id));
  if (!item) throw new ApiError(404, 'Assignment not found');
  res.json({ assignment: item });
}));

router.get('/performance/courses/:courseId', asyncHandler(async (req, res) => {
  const sid = req.user._id;
  const courseId = mustId(req.params.courseId);
  await assertStudentHasCourse(sid, courseId);
  const { items } = await getStudentAssignmentPerformance(sid, [courseId]);
  const m = (await studentMetrics([sid], { courseIds: [courseId] })).get(String(sid));
  const c = m?.courses?.[0] || null;
  res.json({
    course: c,
    assignments: items,
  });
}));

export default router;
