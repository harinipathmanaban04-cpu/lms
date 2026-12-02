import { Router } from 'express';
import { User } from '../models/User.js';
import { Course, Team, courseTrainerIds, courseTrainerList, courseQueryForTrainer } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt } from '../models/Learning.js';
import { LiveClass, ActivityLog, Notification } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, ApiError, mustId, oid, pageParams, paged, escapeRegex, round, pct } from '../utils/http.js';
import { formatIST, istDateKey, istDateRange } from '../utils/datetime.js';
import { studentMetrics } from '../services/metrics.js';
import { REPORTS, getReportsSummary, toCsv, writePdf, writeAllPdf, writeXlsx, writeAllXlsx } from '../services/reports.js';
import { logActivity } from '../services/activity.js';
import { onlineIds } from '../sockets/index.js';
import { liveStatus } from './live.js';
import { attemptResult } from '../services/learning.js';
import { verifyGeminiHealth } from '../services/gemini.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

router.get('/gemini-health', asyncHandler(async (req, res) => {
  const health = await verifyGeminiHealth({ probeGenerate: req.query.probe === '1' });
  res.status(health.ok ? 200 : 503).json(health);
}));

const dateRange = (q, field) => istDateRange(q, field);

router.get('/dashboard', asyncHandler(async (req, res) => {
  const q = req.query;
  // resolve filters into a trainer / student / course scope
  let trainerIds = null; let studentIds = null; let courseIds = null;
  if (q.team) { const t = await Team.findById(mustId(q.team)); if (t) { trainerIds = t.trainer ? [String(t.trainer)] : []; studentIds = t.students.map(String); } }
  if (q.trainer) { trainerIds = [mustId(q.trainer)]; studentIds = studentIds || (await Team.find({ trainer: q.trainer }).select('students')).flatMap((t) => t.students.map(String)); }
  const courseFilter = { status: 'active' };
  if (trainerIds) Object.assign(courseFilter, { $or: [{ trainers: { $in: trainerIds } }, { trainer: { $in: trainerIds } }] });
  if (q.course) courseFilter._id = mustId(q.course);
  const courses = await Course.find(courseFilter).populate('trainer', 'name').populate('trainers', 'name').lean();
  courseIds = courses.map((c) => c._id);
  const allStudents = studentIds || (await User.find({ role: 'student' }).select('_id')).map((u) => String(u._id));
  const metrics = await studentMetrics(allStudents, { courseIds: q.course || trainerIds ? courseIds : null });
  const attemptMatch = { status: 'submitted', ...(q.course || trainerIds ? { course: { $in: courseIds } } : {}), ...(studentIds ? { student: { $in: studentIds } } : {}), ...dateRange(q, 'submittedAt') };
  const [users, totalCourses, assignedCourses, teams, videos, passedLessons, attempts, pendingQuizzes, upcoming, trainerAct, studentAct] = await Promise.all([
    User.aggregate([{ $match: { role: { $in: ['trainer', 'student'] } } }, { $group: { _id: { role: '$role', status: '$status' }, n: { $sum: 1 } } }]),
    Course.countDocuments(), Course.countDocuments({ $or: [{ trainer: { $ne: null } }, { 'trainers.0': { $exists: true } }] }), Team.countDocuments(),
    Video.countDocuments({ ...(q.course || trainerIds ? { course: { $in: courseIds } } : {}) }),
    VideoProgress.countDocuments({ passed: true, ...(q.course || trainerIds ? { course: { $in: courseIds } } : {}), ...(studentIds ? { student: { $in: studentIds } } : {}), ...dateRange(q, 'passedAt') }),
    QuizAttempt.find(attemptMatch).select('percentage passed kind submittedAt').lean(),
    Promise.resolve([...metrics.values()].reduce((s, m) => s + m.overall.pendingQuizzes, 0)),
    LiveClass.find({ status: { $ne: 'cancelled' }, endsAt: { $gte: new Date() }, ...(q.course || trainerIds ? { course: { $in: courseIds } } : {}) }).populate('course', 'title').populate('trainer', 'name').sort({ startsAt: 1 }).limit(6).lean(),
    ActivityLog.find({ role: 'trainer', ...dateRange(q, 'at') }).sort({ at: -1 }).limit(8).lean(),
    ActivityLog.find({ role: 'student', ...dateRange(q, 'at') }).sort({ at: -1 }).limit(8).lean(),
  ]);
  const cnt = (role, status) => users.find((u) => u._id.role === role && (!status || u._id.status === status))?.n || 0;
  const sumN = (role) => users.filter((u) => u._id.role === role).reduce((s, u) => s + u.n, 0);
  const rows = [...metrics.values()];
  const courseCompletion = courses.map((c) => {
    const cs = rows.map((m) => m.courses.find((x) => String(x.courseId) === String(c._id))).filter(Boolean);
    const tNames = courseTrainerList(c).map((t) => t.name).filter(Boolean).join(', ');
    return { courseId: c._id, title: c.title, trainer: tNames || c.trainer?.name || '—', students: cs.length, completed: cs.filter((x) => x.status === 'completed').length, avgProgress: cs.length ? round(cs.reduce((s, x) => s + x.progressPct, 0) / cs.length) : 0 };
  });
  const byDay = new Map();
  // AUDIT FIX: Guard against missing submittedAt on submitted attempts & group by IST calendar date
  attempts.forEach((a) => { const dt = a.submittedAt || a.createdAt; if (!dt) return; const d = istDateKey(dt); if (!d) return; const e = byDay.get(d) || { date: d, total: 0, n: 0, passed: 0 }; e.total += a.percentage; e.n += 1; e.passed += a.passed ? 1 : 0; byDay.set(d, e); });
  res.json({
    stats: {
      trainers: sumN('trainer'), students: sumN('student'), activeAccounts: cnt('trainer', 'active') + cnt('student', 'active'), inactiveAccounts: cnt('trainer', 'inactive') + cnt('student', 'inactive'),
      totalCourses, assignedCourses, teams, uploadedVideos: videos, completedLessons: passedLessons, pendingQuizzes,
      quizPerformance: attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0, passRate: pct(attempts.filter((a) => a.passed).length, attempts.length), quizAttempts: attempts.length,
      upcomingLiveClasses: upcoming.length, onlineNow: onlineIds().length,
    },
    courseCompletion,
    progressBuckets: [
      { name: 'Not started', value: rows.filter((m) => m.overall.completedVideos === 0).length },
      { name: 'In progress', value: rows.filter((m) => m.overall.completedVideos > 0 && !(m.overall.progressPct === 100 && m.overall.totalVideos)).length },
      { name: 'Completed', value: rows.filter((m) => m.overall.progressPct === 100 && m.overall.totalVideos > 0).length },
    ],
    quizTrend: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30).map((d) => ({ date: d.date, avg: round(d.total / d.n), attempts: d.n })),
    upcoming: upcoming.map((c) => ({ ...c, status: liveStatus(c) })), trainerActivity: trainerAct, studentActivity: studentAct,
    filters: { trainers: await User.find({ role: 'trainer' }).select('name').sort({ name: 1 }), courses: await Course.find().select('title').sort({ title: 1 }), teams: await Team.find().select('name').sort({ name: 1 }) },
  });
}));

router.get('/quizzes', asyncHandler(async (req, res) => {
  const q = req.query; const p = pageParams(q, 25);
  const f = { ...dateRange(q, 'createdAt') };
  // AUDIT FIX: Whitelist/coerce string query filters to prevent MongoDB query operator injection
  if (['video', 'weekly'].includes(q.kind)) f.kind = String(q.kind);
  // AUDIT FIX: Use ObjectId values in filter so QuizAttempt.aggregate($match) matches course/student filters, and intersect course + trainer
  const courseId = q.course ? mustId(q.course, 'course') : null;
  if (courseId) f.course = oid(courseId);
  if (q.student) f.student = oid(mustId(q.student, 'student'));
  if (q.status === 'completed') f.status = 'submitted'; else if (q.status === 'in_progress') f.status = 'in_progress';
  if (q.trainer) {
    const tCourses = (await Course.find(courseQueryForTrainer(mustId(q.trainer, 'trainer'))).select('_id')).map((c) => c._id);
    f.course = courseId ? { $in: tCourses.filter((id) => String(id) === courseId) } : { $in: tCourses };
  }
  const [rows, total] = await Promise.all([
    QuizAttempt.find(f).populate('student', 'name email').populate('course', 'title trainer').populate('quiz', 'title kind week').sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    QuizAttempt.countDocuments(f),
  ]);
  const trainers = await User.find({ _id: { $in: rows.map((r) => r.course?.trainer).filter(Boolean) } }).select('name').lean();
  const agg = await QuizAttempt.aggregate([{ $match: { ...f, status: 'submitted' } }, { $group: { _id: null, avg: { $avg: '$percentage' }, passed: { $sum: { $cond: ['$passed', 1, 0] } }, n: { $sum: 1 } } }]);
  res.json({ ...paged(rows.map((r) => ({ _id: r._id, course: r.course?.title, trainer: trainers.find((t) => String(t._id) === String(r.course?.trainer))?.name || '—', student: r.student, quizType: r.kind, quizTitle: r.quiz?.title, totalQuestions: r.totalQuestions, attempted: r.attempted, correct: r.correct, incorrect: r.incorrect, marks: r.marks, maxMarks: r.maxMarks, percentage: r.percentage, passed: r.passed, status: r.status === 'submitted' ? 'Completed' : 'In progress', attemptNo: r.attemptNo, date: r.submittedAt || r.createdAt })), total, p), summary: { attempts: agg[0]?.n || 0, avgPct: round(agg[0]?.avg || 0), passRate: pct(agg[0]?.passed || 0, agg[0]?.n || 0) }, students: await User.find({ role: 'student' }).select('name').sort({ name: 1 }) });
}));

router.get('/quizzes/stats', asyncHandler(async (req, res) => {
  const [totalQuizzes, publishedQuizzes, totalAttempts, completedAttempts, pendingAttempts, agg] = await Promise.all([
    Quiz.countDocuments(),
    Quiz.countDocuments({ status: 'published' }),
    QuizAttempt.countDocuments(),
    QuizAttempt.countDocuments({ status: 'submitted' }),
    QuizAttempt.countDocuments({ status: 'in_progress' }),
    QuizAttempt.aggregate([
      { $match: { status: 'submitted' } },
      { $group: { _id: null, avgScore: { $avg: '$percentage' }, passed: { $sum: { $cond: ['$passed', 1, 0] } }, failed: { $sum: { $cond: ['$passed', 0, 1] } } } },
    ]),
  ]);

  const courses = await Course.find().populate('trainer', 'name').populate('trainers', 'name').lean();
  const cStats = await QuizAttempt.aggregate([
    { $match: { status: 'submitted' } },
    { $group: { _id: '$course', attempts: { $sum: 1 }, avgScore: { $avg: '$percentage' }, passed: { $sum: { $cond: ['$passed', 1, 0] } } } },
  ]);
  const quizCounts = await Quiz.aggregate([
    { $group: { _id: '$course', total: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ['$status', 'published'] }, 1, 0] } } } },
  ]);

  const coursePerformance = courses.map((c) => {
    const cs = cStats.find((x) => String(x._id) === String(c._id));
    const qc = quizCounts.find((x) => String(x._id) === String(c._id));
    const trainerNames = c.trainers?.length ? c.trainers.map((t) => t.name).filter(Boolean).join(', ') : c.trainer?.name;
    return {
      courseId: c._id,
      title: c.title,
      trainer: trainerNames || '—',
      totalQuizzes: qc?.total || 0,
      publishedQuizzes: qc?.published || 0,
      attempts: cs?.attempts || 0,
      avgScore: round(cs?.avgScore || 0),
      passRate: cs?.attempts ? pct(cs.passed, cs.attempts) : 0,
    };
  });

  const trainers = await User.find({ role: 'trainer' }).select('name').lean();
  const trainerPerformance = trainers.map((t) => {
    const trainerCourses = courses.filter((c) => courseTrainerIds(c).includes(String(t._id)));
    const tcIds = trainerCourses.map((c) => String(c._id));
    const relevantStats = cStats.filter((x) => tcIds.includes(String(x._id)));
    const totalAtt = relevantStats.reduce((acc, x) => acc + x.attempts, 0);
    const passedAtt = relevantStats.reduce((acc, x) => acc + x.passed, 0);
    const avg = totalAtt ? relevantStats.reduce((acc, x) => acc + (x.avgScore * x.attempts), 0) / totalAtt : 0;
    const qCount = quizCounts.filter((x) => tcIds.includes(String(x._id))).reduce((acc, x) => acc + x.total, 0);

    return {
      trainerId: t._id,
      name: t.name,
      coursesCount: trainerCourses.length,
      totalQuizzes: qCount,
      attempts: totalAtt,
      avgScore: round(avg),
      passRate: totalAtt ? pct(passedAtt, totalAtt) : 0,
    };
  });

  res.json({
    stats: {
      totalQuizzes,
      publishedQuizzes,
      draftQuizzes: Math.max(0, totalQuizzes - publishedQuizzes),
      totalAttempts,
      completedAttempts,
      pendingAttempts,
      avgScore: round(agg[0]?.avgScore || 0),
      passedAttempts: agg[0]?.passed || 0,
      failedAttempts: agg[0]?.failed || 0,
      passRate: completedAttempts ? pct(agg[0]?.passed || 0, completedAttempts) : 0,
    },
    coursePerformance,
    trainerPerformance,
  });
}));

router.get('/quizzes/catalog', asyncHandler(async (req, res) => {
  const f = {};
  if (req.query.course) f.course = mustId(req.query.course);
  if (req.query.trainer) f.trainer = mustId(req.query.trainer);
  // AUDIT FIX: Validate enum query params to prevent MongoDB query operator injection
  if (['draft', 'published'].includes(req.query.status)) f.status = String(req.query.status);
  if (['video', 'weekly'].includes(req.query.kind)) f.kind = String(req.query.kind);

  const quizzes = await Quiz.find(f)
    .populate('course', 'title code')
    .populate('trainer', 'name email avatar')
    .populate('video', 'title chapterTitle')
    .sort({ createdAt: -1 })
    .lean();

  const qIds = quizzes.map((q) => q._id);
  const attemptAgg = await QuizAttempt.aggregate([
    { $match: { quiz: { $in: qIds }, status: 'submitted' } },
    { $group: { _id: '$quiz', attempts: { $sum: 1 }, passed: { $sum: { $cond: ['$passed', 1, 0] } }, avgScore: { $avg: '$percentage' } } },
  ]);

  const items = quizzes.map((q) => {
    const s = attemptAgg.find((x) => String(x._id) === String(q._id));
    return {
      _id: q._id,
      title: q.title,
      kind: q.kind,
      course: q.course,
      trainer: q.trainer,
      video: q.video,
      chapterTitle: q.chapterTitle || q.video?.chapterTitle || '',
      week: q.week,
      questionCount: q.questions?.length || 0,
      maxMarks: q.kind === 'video' ? (q.questions?.length || 5) : q.maxMarks,
      passMarks: q.kind === 'video' ? 4 : q.passMarks,
      durationMin: q.durationMin || 0,
      status: q.status,
      targetType: q.targetType || 'all',
      assignedStudentsCount: q.targetType === 'students' ? (q.assignedStudents?.length || 0) : 'All',
      attempts: s?.attempts || 0,
      passedAttempts: s?.passed || 0,
      avgScore: round(s?.avgScore || 0),
      createdAt: q.createdAt,
    };
  });

  res.json({ items });
}));

router.get('/attempts/:id', asyncHandler(async (req, res) => {
  const attempt = await QuizAttempt.findById(mustId(req.params.id))
    .populate('student', 'name email avatar')
    .populate('course', 'title');
  if (!attempt) throw new ApiError(404, 'Attempt not found');
  // AUDIT FIX: Return 404 cleanly if the parent quiz was deleted
  const quiz = await Quiz.findById(attempt.quiz);
  if (!quiz) throw new ApiError(404, 'Quiz not found');
  res.json({ attempt, result: attemptResult(quiz, attempt) });
}));

router.get('/quizzes/:id/detail', asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(mustId(req.params.id))
    .populate('course', 'title')
    .populate('trainer', 'name email avatar')
    .populate('video', 'title chapterTitle')
    .lean();
  if (!quiz) throw new ApiError(404, 'Quiz not found');
  const attempts = await QuizAttempt.find({ quiz: quiz._id }).populate('student', 'name email').sort({ createdAt: -1 }).limit(50).lean();
  res.json({ quiz, attempts });
}));

router.get('/activity', asyncHandler(async (req, res) => {
  const q = req.query; const p = pageParams(q, 30);
  const f = { ...dateRange(q, 'at') };
  // AUDIT FIX: Coerce role and action query params to strings to prevent MongoDB operator injection
  if (q.role) f.role = String(q.role);
  if (q.action) f.action = String(q.action);
  if (q.user) f.user = mustId(q.user);
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = [{ userName: rx }, { detail: rx }, { action: rx }]; }
  const [items, total, actions] = await Promise.all([ActivityLog.find(f).sort({ at: -1 }).skip(p.skip).limit(p.limit).lean(), ActivityLog.countDocuments(f), ActivityLog.distinct('action')]);
  res.json({ ...paged(items, total, p), actions: actions.sort() });
}));

router.get('/reports/summary', asyncHandler(async (req, res) => {
  res.json(await getReportsSummary(parseReportFilters(req.query)));
}));

const ALL_REPORT_KEYS = ['overview', 'userActivity', 'courses', 'videos', 'attendance', 'quizzesAssignments', 'trainers', 'students', 'liveClasses', 'certificates', 'communications', 'activity'];

function parseReportFilters(query) {
  const f = {};
  for (const k of ['from', 'to', 'course', 'trainer', 'student', 'q', 'kind', 'role', 'action', 'status']) {
    if (query[k]) f[k] = String(query[k]);
  }
  ['course', 'trainer', 'student'].forEach((k) => f[k] && mustId(f[k], k));
  return f;
}

router.get('/reports/export/all', asyncHandler(async (req, res) => {
  const f = parseReportFilters(req.query);
  const fmt = String(req.query.format || 'xlsx').toLowerCase();
  if (!['xlsx', 'pdf'].includes(fmt)) throw new ApiError(400, 'Supported formats for full export are xlsx and pdf');
  const [summary, sections] = await Promise.all([
    getReportsSummary(),
    Promise.all(ALL_REPORT_KEYS.map((k) => REPORTS[k](f))),
  ]);
  const summaryRows = [
    { label: 'Company', value: 'Eco Friendly Tech Solutions' },
    { label: 'Generated At', value: formatIST(new Date()) },
    { label: 'Total Users', value: summary.cards.totalUsers },
    { label: 'Total Admins', value: summary.cards.totalAdmins },
    { label: 'Total Trainers', value: summary.cards.totalTrainers },
    { label: 'Total Students', value: summary.cards.totalStudents },
    { label: 'Total Courses', value: summary.cards.totalCourses },
    { label: 'Total Uploaded Videos', value: summary.cards.totalVideos },
    { label: 'Total Quizzes & Assignments', value: summary.cards.totalQuizzesAndAssignments },
    { label: 'Total Live Classes', value: summary.cards.totalLiveClasses },
    { label: 'Total Completed Courses', value: summary.cards.totalCompletedCourses },
    { label: 'Total Certificates Issued', value: summary.cards.totalCertificatesIssued },
  ];
  await logActivity(req.user, 'report_export_all', { entity: 'report', detail: `All LMS Reports (${fmt})` });
  if (fmt === 'pdf') return writeAllPdf(res, sections, 'lms-all-reports', f);
  return writeAllXlsx(res, sections, 'lms-all-reports', summaryRows);
}));

router.get('/reports/:type', asyncHandler(async (req, res) => {
  const build = REPORTS[req.params.type];
  if (!build) throw new ApiError(404, 'Unknown report');
  const f = parseReportFilters(req.query);
  const r = await build(f);
  const fmt = req.query.format;
  if (fmt === 'csv' || fmt === 'pdf' || fmt === 'xlsx') {
    await logActivity(req.user, 'report_export', { entity: 'report', detail: `${r.title} (${fmt})` });
  }
  if (fmt === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.type}-report.csv"`);
    return res.send(toCsv(r));
  }
  if (fmt === 'xlsx') {
    return writeXlsx(res, r, `${req.params.type}-report`, [
      { label: 'Report', value: r.title },
      { label: 'Company', value: 'Eco Friendly Tech Solutions' },
      { label: 'Total Rows', value: r.rows.length },
      { label: 'Date Range', value: f.from || f.to ? `${f.from || 'Start'} to ${f.to || 'Now'}` : 'All dates' },
    ]);
  }
  if (fmt === 'pdf') return writePdf(res, r, `${req.params.type}-report`, f);
  res.json({ title: r.title, columns: r.columns.map(([key, label]) => ({ key, label })), rows: r.rows.slice(0, 1000), total: r.rows.length });
}));

router.get('/special-uploads', asyncHandler(async (req, res) => {
  const filter = { isSpecialUpload: true };
  if (req.query.course) filter.course = mustId(req.query.course, 'course');
  if (req.query.specialStatus) filter.specialStatus = String(req.query.specialStatus);
  const videos = await Video.find(filter)
    .populate('course', 'title code')
    .populate('trainer', 'name email')
    .populate('uploadedBy', 'name email')
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  const summary = {
    total: videos.length,
    awaitingReview: videos.filter((v) => v.specialStatus === 'AWAITING_TRAINER_REVIEW').length,
    awaitingAssignment: videos.filter((v) => v.specialStatus === 'AWAITING_TRAINER_ASSIGNMENT').length,
    reviewedOrQuiz: videos.filter((v) => ['TRAINER_REVIEWED', 'QUIZ_ADDED', 'READY_TO_PUBLISH'].includes(v.specialStatus)).length,
    published: videos.filter((v) => v.specialStatus === 'PUBLISHED_TO_STUDENTS' || v.status === 'published').length,
    failed: videos.filter((v) => ['UPLOAD_FAILED', 'PROCESSING_FAILED'].includes(v.specialStatus)).length,
    rejected: videos.filter((v) => v.specialStatus === 'REJECTED_BY_TRAINER').length,
  };
  res.json({ summary, items: videos });
}));

export default router;
