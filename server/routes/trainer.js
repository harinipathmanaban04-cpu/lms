import { Router } from 'express';
import { User } from '../models/User.js';
import { Course, Team, courseQueryForTrainer } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt } from '../models/Learning.js';
import { LiveClass, Conversation, Message, ActivityLog } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, ApiError, mustId, round, pct } from '../utils/http.js';
import { studentIdsOfTrainer, assertTrainerHasStudent, assertTrainerOwnsCourse } from '../services/access.js';
import { studentMetrics, studentDetail } from '../services/metrics.js';
import { isOnline } from '../sockets/index.js';
import { liveStatus } from './live.js';

const router = Router();
router.use(authenticate, requireRole('trainer'));

router.get('/dashboard', asyncHandler(async (req, res) => {
  const me = req.user._id;
  const courses = await Course.find({ ...courseQueryForTrainer(me), status: 'active' }).select('title code image').lean();
  const cIds = courses.map((c) => c._id);
  const studentIds = await studentIdsOfTrainer(me);
  const [videos, quizzes, upcoming, attempts, convs, metrics] = await Promise.all([
    Video.find({ course: { $in: cIds } }).select('status quizStatus').lean(),
    Quiz.find({ course: { $in: cIds } }).select('kind status').lean(),
    LiveClass.find({ trainer: me, isDeleted: { $ne: true }, status: { $in: ['scheduled', 'live'] }, endsAt: { $gte: new Date() } }).populate('course', 'title').sort({ startsAt: 1 }).limit(5).lean(),
    // AUDIT FIX: Scope dashboard QuizAttempt stats to currently assigned students
    QuizAttempt.find({ course: { $in: cIds }, student: { $in: studentIds }, status: 'submitted' }).select('percentage passed').lean(),
    Conversation.find({ trainer: me }).select('_id').lean(),
    studentMetrics(studentIds),
  ]);
  const recentMessages = await Message.find({ conversation: { $in: convs.map((c) => c._id) }, senderRole: 'student' }).sort({ createdAt: -1 }).limit(5).populate('sender', 'name avatar').lean();
  const activities = await ActivityLog.find({ user: { $in: studentIds }, action: { $in: ['quiz_submit', 'live_join', 'live_class_join', 'assignment_submit', 'login'] } }).sort({ at: -1 }).limit(8).lean();
  // AUDIT FIX: Derive completedLessons from studentMetrics so unpublished videos and unassigned students are excluded
  const completedLessons = [...metrics.values()].reduce((s, m) => s + m.overall.completedVideos, 0);
  res.json({
    stats: {
      assignedCourses: courses.length, assignedStudents: studentIds.length,
      uploadedVideos: videos.length, publishedVideos: videos.filter((v) => v.status === 'published').length,
      pendingVideoQuizzes: videos.filter((v) => v.status === 'draft').length,
      publishedQuizzes: quizzes.filter((q) => q.status === 'published').length,
      upcomingLiveClasses: upcoming.length, completedLessons,
      avgPerformance: attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0,
      passRate: pct(attempts.filter((a) => a.passed).length, attempts.length),
    },
    courses,
    // AUDIT FIX: Compute liveStatus dynamically for upcoming classes
    upcoming: upcoming.map((c) => ({ ...c, status: liveStatus(c) })),
    recentMessages: recentMessages.map((m) => ({ _id: m._id, text: m.text || '📎 Attachment', createdAt: m.createdAt, from: m.sender })),
    recentActivities: activities,
    progressBuckets: [
      { name: 'Not started', value: [...metrics.values()].filter((m) => m.overall.completedVideos === 0).length },
      { name: 'In progress', value: [...metrics.values()].filter((m) => m.overall.completedVideos > 0 && m.overall.progressPct < 100).length },
      { name: 'Completed', value: [...metrics.values()].filter((m) => m.overall.progressPct === 100 && m.overall.totalVideos > 0).length },
    ],
  });
}));

router.get('/courses', asyncHandler(async (req, res) => {
  const courseFilter = req.user.canUploadWithoutTeam
    ? { status: 'active' }
    : courseQueryForTrainer(req.user._id);
  const courses = await Course.find(courseFilter).sort({ title: 1 }).lean();
  const cIds = courses.map((c) => c._id);
  const studentIds = await studentIdsOfTrainer(req.user._id);
  const vids = await Video.aggregate([{ $match: { course: { $in: cIds } } }, { $group: { _id: '$course', total: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ['$status', 'published'] }, 1, 0] } } } }]);
  const metrics = await studentMetrics(studentIds);
  res.json({ items: courses.map((c) => {
    const v = vids.find((x) => String(x._id) === String(c._id));
    const rows = [...metrics.values()].map((m) => m.courses.find((x) => String(x.courseId) === String(c._id))).filter(Boolean);
    return { ...c, studentCount: studentIds.length, videoCount: v?.total || 0, publishedVideos: v?.published || 0, avgProgress: rows.length ? round(rows.reduce((s, r) => s + r.progressPct, 0) / rows.length) : 0 };
  }) });
}));

router.get('/courses/:id', asyncHandler(async (req, res) => {
  const course = await assertTrainerOwnsCourse(req.user._id, mustId(req.params.id));
  const studentIds = await studentIdsOfTrainer(req.user._id);
  const students = await User.find({ _id: { $in: studentIds } }).select('name email avatar');
  const [videos, metrics, done] = await Promise.all([
    Video.find({ course: course._id }).sort({ sequence: 1 }).select('-file.key -file.url -transcript').lean(),
    studentMetrics(studentIds, { courseIds: [course._id] }),
    // AUDIT FIX: Scope completedStudents aggregate to currently assigned students
    VideoProgress.aggregate([{ $match: { course: course._id, student: { $in: students.map((s) => s._id) }, passed: true } }, { $group: { _id: '$video', n: { $sum: 1 } } }]),
  ]);
  res.json({
    course,
    students: students.map((s) => ({ ...s.toJSON(), online: isOnline(s._id), progress: metrics.get(String(s._id))?.courses[0] || null })),
    videos: videos.map((v) => ({ ...v, completedStudents: done.find((d) => String(d._id) === String(v._id))?.n || 0, totalStudents: Array.isArray(v.assignedStudents) ? v.assignedStudents.length : studentIds.length })),
  });
}));

router.get('/students', asyncHandler(async (req, res) => {
  const ids = await studentIdsOfTrainer(req.user._id);
  const filter = { _id: { $in: ids } };
  const students = await User.find(filter).sort({ name: 1 });
  const metrics = await studentMetrics(ids);
  res.json({ items: students.map((s) => ({ ...s.toJSON(), online: isOnline(s._id), team: metrics.get(String(s._id))?.teamName, courses: metrics.get(String(s._id))?.courses.map((c) => ({ courseId: c.courseId, title: c.title, progressPct: c.progressPct })), overall: metrics.get(String(s._id))?.overall })) });
}));

router.get('/students/:id', asyncHandler(async (req, res) => {
  const student = await assertTrainerHasStudent(req.user._id, mustId(req.params.id));
  const mine = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id')).map((c) => c._id);
  res.json({ student: { ...student.toJSON(), online: isOnline(student._id) }, progress: await studentDetail(student._id, { courseIds: mine }) });
}));

router.get('/results', asyncHandler(async (req, res) => {
  // AUDIT FIX: Verify trainer owns filtered courseId and validate student query param
  const courseId = req.query.course ? mustId(req.query.course, 'course') : null;
  if (courseId) await assertTrainerOwnsCourse(req.user._id, courseId);
  const studentId = req.query.student ? mustId(req.query.student, 'student') : null;
  const ids = await studentIdsOfTrainer(req.user._id);
  const metrics = await studentMetrics(ids, { courseIds: courseId ? [courseId] : null });
  const users = await User.find({ _id: { $in: studentId ? ids.filter((i) => i === studentId) : ids } }).select('name email avatar');
  const rows = [];
  users.forEach((u) => metrics.get(String(u._id))?.courses.forEach((c) => rows.push({ student: u, ...c, totalMarks: round(c.videoQuizObtained + c.weeklyObtained, 2), totalMax: c.videoQuizMax + c.weeklyMax })));
  const attemptFilter = { student: { $in: users.map((u) => u._id) }, status: 'submitted' };
  const mineCourses = await Course.find(courseQueryForTrainer(req.user._id)).select('_id');
  attemptFilter.course = courseId || { $in: mineCourses.map((c) => c._id) };
  const attempts = await QuizAttempt.find(attemptFilter).populate('student', 'name').populate('quiz', 'title kind week').sort({ submittedAt: -1 }).limit(200).lean();
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  res.json({
    rows, attempts,
    summary: { students: users.length, avgPct: rows.length ? round(rows.reduce((s, r) => s + r.avgPct, 0) / rows.length) : 0, passedQuizzes: sum('passedQuizzes'), failedQuizzes: sum('failedQuizzes'), pendingQuizzes: sum('pendingQuizzes'), completedLessons: sum('completedVideos'), totalLessons: sum('totalVideos') },
  });
}));

export default router;
