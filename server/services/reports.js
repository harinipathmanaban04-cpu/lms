import PDFDocument from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';
import { User } from '../models/User.js';
import { Course, Team, courseTrainerIds, courseTrainerList, courseQueryForTrainer } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt, Assignment, AssignmentSubmission, Certificate } from '../models/Learning.js';
import { LiveClass, Attendance, ActivityLog, Conversation, Notification } from '../models/Comms.js';
import { studentMetrics } from './metrics.js';
import { studentIdsOfCourse } from './access.js';
import { round, pct, escapeRegex } from '../utils/http.js';
import { buildXlsx } from '../utils/xlsx.js';
import { IST_TIMEZONE, formatIST, istDateKey, istDayStart, istDayEnd, istDateRange } from '../utils/datetime.js';

const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'logo.png');
const dt = (d) => formatIST(d);
const range = (f, field) => istDateRange(f, field);

async function studentsInScope(f) {
  let ids = (await User.find({ role: 'student', ...(f.student ? { _id: f.student } : {}) }).select('_id')).map((u) => String(u._id));
  if (f.trainer) {
    const t = await Team.find({ trainer: f.trainer }).select('students');
    const s = new Set(t.flatMap((x) => x.students.map(String)));
    ids = ids.filter((i) => s.has(i));
  }
  return ids;
}

export async function getReportsSummary(f = {}) {
  const endDay = f.to ? (istDayEnd(f.to) || istDayEnd(new Date())) : istDayEnd(new Date());
  const startDay = f.from ? (istDayStart(f.from) || istDayStart(new Date(endDay.getTime() - 13 * 86400000))) : istDayStart(new Date(endDay.getTime() - 13 * 86400000));

  const actFilter = {
    at: { $gte: startDay, $lte: endDay },
    ...(f.role ? { role: String(f.role) } : {}),
  };

  const [
    userCounts,
    totalCourses,
    activeCourses,
    totalVideos,
    publishedVideos,
    totalQuizzes,
    totalAssignments,
    totalLiveClasses,
    totalCertificatesIssued,
    studentIds,
    activityByRole,
    activityTrend,
    actions,
    modules,
  ] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    Course.countDocuments(),
    Course.countDocuments({ status: 'active' }),
    Video.countDocuments(),
    Video.countDocuments({ status: 'published' }),
    Quiz.countDocuments(),
    Assignment.countDocuments(),
    LiveClass.countDocuments({ isDeleted: { $ne: true }, status: { $ne: 'cancelled' } }),
    Certificate.countDocuments({ status: 'issued' }),
    User.find({ role: 'student' }).select('_id').lean(),
    ActivityLog.aggregate([
      ...(f.from || f.to || f.role ? [{ $match: actFilter }] : []),
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]),
    ActivityLog.aggregate([
      { $match: actFilter },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: IST_TIMEZONE } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    ActivityLog.distinct('action'),
    ActivityLog.distinct('module'),
  ]);

  const roleMap = Object.fromEntries(userCounts.map((u) => [u._id, u.count]));
  const totalAdmins = roleMap.admin || 0;
  const totalTrainers = roleMap.trainer || 0;
  const totalStudents = roleMap.student || 0;
  const totalUsers = totalAdmins + totalTrainers + totalStudents;

  const metrics = await studentMetrics(studentIds.map((s) => String(s._id)));
  let totalCompletedCourses = 0;
  for (const m of metrics.values()) {
    totalCompletedCourses += (m.courses || []).filter((c) => c.status === 'completed').length;
  }

  // Fill every calendar day in range (IST) so the trend chart has no missing date gaps
  const trendMap = new Map(activityTrend.map((d) => [d._id, d.count]));
  const filledTrend = [];
  const totalDays = Math.min(90, Math.max(1, Math.round((endDay - startDay) / 86400000)));
  const cursor = new Date(endDay.getTime() - (totalDays - 1) * 86400000);
  for (let i = 0; i < totalDays; i++) {
    const dStr = istDateKey(cursor);
    filledTrend.push({ date: dStr, count: trendMap.get(dStr) || 0 });
    cursor.setTime(cursor.getTime() + 86400000);
  }

  const roleOrder = ['admin', 'trainer', 'student', 'system'];
  const actRoleMap = new Map(activityByRole.map((r) => [r._id || 'system', r.count]));
  const orderedRoles = roleOrder.map((role) => ({
    role: role.charAt(0).toUpperCase() + role.slice(1),
    count: actRoleMap.get(role) || 0,
  }));

  return {
    cards: {
      totalUsers,
      totalAdmins,
      totalTrainers,
      totalStudents,
      totalCourses,
      activeCourses,
      totalVideos,
      publishedVideos,
      totalQuizzesAndAssignments: totalQuizzes + totalAssignments,
      totalQuizzes,
      totalAssignments,
      totalLiveClasses,
      totalCompletedCourses,
      totalCertificatesIssued,
    },
    charts: {
      activityByRole: orderedRoles,
      activityTrend: filledTrend,
    },
    actions: actions.filter(Boolean).sort(),
    modules: modules.filter(Boolean).sort(),
  };
}

export const REPORTS = {
  overview: async (f) => {
    const s = await getReportsSummary(f);
    const c = s.cards;
    const actCount = await ActivityLog.countDocuments({ ...range(f, 'at'), ...(f.role ? { role: f.role } : {}) });
    const rows = [
      { category: 'Users', metric: 'Total Users', value: c.totalUsers, detail: `${c.totalAdmins} Admins, ${c.totalTrainers} Trainers, ${c.totalStudents} Students` },
      { category: 'Courses', metric: 'Total Courses', value: c.totalCourses, detail: `${c.activeCourses} active courses` },
      { category: 'Videos', metric: 'Uploaded Videos', value: c.totalVideos, detail: `${c.publishedVideos} published, ${Math.max(0, c.totalVideos - c.publishedVideos)} draft` },
      { category: 'Assessments', metric: 'Quizzes & Assignments', value: c.totalQuizzesAndAssignments, detail: `${c.totalQuizzes} quizzes, ${c.totalAssignments} assignments` },
      { category: 'Live Classes', metric: 'Scheduled / Completed Classes', value: c.totalLiveClasses, detail: 'Non-cancelled live sessions' },
      { category: 'Completion', metric: 'Completed Course Enrollments', value: c.totalCompletedCourses, detail: 'Based on verified video & quiz completion' },
      { category: 'Certificates', metric: 'Certificates Issued', value: c.totalCertificatesIssued, detail: 'Active issued certificates' },
      { category: 'Audit', metric: 'Recorded Activity Events', value: actCount, detail: f.from || f.to ? 'Within selected date range' : 'All recorded LMS events' },
    ];
    return {
      title: 'LMS Overview Report',
      columns: [['category', 'Category'], ['metric', 'Metric'], ['value', 'Count'], ['detail', 'Details']],
      rows,
    };
  },

  userActivity: async (f) => {
    const userFilter = {
      ...(f.role && ['admin', 'trainer', 'student'].includes(f.role) ? { role: f.role } : {}),
      ...(f.status && ['active', 'inactive'].includes(f.status) ? { status: f.status } : {}),
      ...(f.q ? { $or: [{ name: new RegExp(escapeRegex(f.q), 'i') }, { email: new RegExp(escapeRegex(f.q), 'i') }] } : {}),
    };
    const users = await User.find(userFilter).select('name email role status lastLoginAt createdAt').sort({ role: 1, name: 1 }).lean();
    const actAgg = await ActivityLog.aggregate([
      { $match: { user: { $in: users.map((u) => u._id) }, ...range(f, 'at') } },
      { $group: { _id: '$user', events: { $sum: 1 }, lastAt: { $max: '$at' }, logins: { $sum: { $cond: [{ $eq: ['$action', 'login'] }, 1, 0] } } } },
    ]);
    const byUser = new Map(actAgg.map((a) => [String(a._id), a]));
    const rows = users.map((u) => {
      const a = byUser.get(String(u._id));
      return {
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        logins: a?.logins || 0,
        events: a?.events || 0,
        lastLogin: dt(u.lastLoginAt),
        lastActivity: dt(a?.lastAt),
      };
    });
    return {
      title: 'User Activity Report',
      columns: [['name', 'User'], ['email', 'Email'], ['role', 'Role'], ['status', 'Status'], ['logins', 'Logins'], ['events', 'Actions'], ['lastLogin', 'Last login'], ['lastActivity', 'Last activity']],
      rows,
    };
  },

  students: async (f) => {
    const ids = await studentsInScope(f);
    const [users, metrics, trainers] = await Promise.all([
      User.find({ _id: { $in: ids } }).select('name email').sort({ name: 1 }),
      studentMetrics(ids, { courseIds: f.course ? [f.course] : null }),
      User.find({ role: 'trainer' }).select('name'),
    ]);
    const rows = [];
    users.forEach((u) => {
      const m = metrics.get(String(u._id));
      m?.courses.forEach((c) => rows.push({
        student: u.name,
        email: u.email,
        trainer: trainers.find((t) => String(t._id) === m.trainerId)?.name || '',
        course: c.title,
        progress: `${c.progressPct}%`,
        videos: `${c.completedVideos}/${c.totalVideos}`,
        videoQuizMarks: `${c.videoQuizObtained}/${c.videoQuizMax}`,
        weeklyMarks: `${c.weeklyObtained}/${c.weeklyMax}`,
        average: `${c.avgPct}%`,
        passed: c.passedQuizzes,
        failed: c.failedQuizzes,
        lastActivity: dt(c.lastActivity),
      }));
    });
    return {
      title: 'Student Performance Report',
      columns: [['student', 'Student'], ['email', 'Email'], ['trainer', 'Trainer'], ['course', 'Course'], ['progress', 'Progress'], ['videos', 'Videos'], ['videoQuizMarks', 'Video quiz'], ['weeklyMarks', 'Weekly quiz'], ['average', 'Avg %'], ['passed', 'Passed'], ['failed', 'Failed'], ['lastActivity', 'Last activity']],
      rows,
    };
  },

  trainers: async (f) => {
    const trainers = await User.find({ role: 'trainer', ...(f.trainer ? { _id: f.trainer } : {}) }).sort({ name: 1 });
    const rows = [];
    for (const t of trainers) {
      const [courses, teams, videos, quizzes, classes] = await Promise.all([
        Course.find(courseQueryForTrainer(t._id)).select('_id'),
        Team.find({ trainer: t._id }).select('students'),
        Video.find({ trainer: t._id }).select('status'),
        Quiz.countDocuments({ trainer: t._id, status: 'published' }),
        LiveClass.countDocuments({ trainer: t._id, status: { $ne: 'cancelled' }, endsAt: { $lt: new Date() } }),
      ]);
      const attempts = await QuizAttempt.find({ course: { $in: courses.map((c) => c._id) }, status: 'submitted' }).select('percentage passed').lean();
      rows.push({
        trainer: t.name,
        email: t.email,
        status: t.status,
        courses: courses.length,
        students: new Set(teams.flatMap((x) => (x.students || []).map(String))).size,
        videos: videos.length,
        publishedVideos: videos.filter((v) => v.status === 'published').length,
        publishedQuizzes: quizzes,
        liveClasses: classes,
        avgStudentScore: `${attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0}%`,
        passRate: `${pct(attempts.filter((a) => a.passed).length, attempts.length)}%`,
        lastLogin: dt(t.lastLoginAt),
      });
    }
    return {
      title: 'Trainer Performance Report',
      columns: [['trainer', 'Trainer'], ['email', 'Email'], ['status', 'Status'], ['courses', 'Courses'], ['students', 'Students'], ['videos', 'Videos'], ['publishedVideos', 'Published'], ['publishedQuizzes', 'Quizzes'], ['liveClasses', 'Live classes'], ['avgStudentScore', 'Avg score'], ['passRate', 'Pass rate'], ['lastLogin', 'Last login']],
      rows,
    };
  },

  courses: async (f) => {
    const courses = await Course.find({
      ...(f.course ? { _id: f.course } : {}),
      ...(f.trainer ? courseQueryForTrainer(f.trainer) : {}),
      ...(f.status && ['active', 'archived'].includes(f.status) ? { status: f.status } : {}),
    }).populate('trainer', 'name').populate('trainers', 'name').sort({ title: 1 });
    const rows = [];
    for (const c of courses) {
      const ids = await studentIdsOfCourse(c._id);
      const m = await studentMetrics(ids, { courseIds: [c._id] });
      const cm = [...m.values()].map((x) => x.courses[0]).filter(Boolean);
      const done = cm.filter((x) => x.status === 'completed').length;
      const tList = courseTrainerList(c);
      rows.push({
        course: c.title,
        trainer: tList.length ? tList.map((t) => t.name).join(', ') : (c.trainer?.name || 'Unassigned'),
        status: c.status,
        students: ids.length,
        videos: cm[0]?.totalVideos ?? (await Video.countDocuments({ course: c._id, status: 'published' })),
        completed: done,
        inProgress: cm.filter((x) => x.status === 'in_progress').length,
        notStarted: cm.filter((x) => x.status === 'not_started').length,
        avgProgress: `${cm.length ? round(cm.reduce((s, x) => s + x.progressPct, 0) / cm.length) : 0}%`,
        completionRate: `${pct(done, ids.length)}%`,
      });
    }
    return {
      title: 'Course & Enrollment Report',
      columns: [['course', 'Course'], ['trainer', 'Trainer'], ['status', 'Status'], ['students', 'Students'], ['videos', 'Videos'], ['completed', 'Completed'], ['inProgress', 'In progress'], ['notStarted', 'Not started'], ['avgProgress', 'Avg progress'], ['completionRate', 'Completion']],
      rows,
    };
  },

  videos: async (f) => {
    const videos = await Video.find({
      ...(f.course ? { course: f.course } : {}),
      ...(f.trainer ? { trainer: f.trainer } : {}),
      ...(f.status && ['draft', 'published'].includes(f.status) ? { status: f.status } : {}),
      ...range(f, 'createdAt'),
    }).populate('course', 'title').populate('trainer', 'name').sort({ course: 1, sequence: 1 });
    const prog = await VideoProgress.find({ video: { $in: videos.map((v) => v._id) } }).lean();
    const assignedCountCache = new Map();
    for (const cid of [...new Set(videos.map((v) => v.course?._id).filter(Boolean).map(String))]) {
      assignedCountCache.set(cid, (await studentIdsOfCourse(cid)).length);
    }
    const rows = [];
    for (const v of videos) {
      const p = prog.filter((x) => String(x.video) === String(v._id));
      const assigned = v.course?._id ? (assignedCountCache.get(String(v.course._id)) || 0) : 0;
      const avgSec = p.length ? round(p.reduce((s, x) => s + Math.min(x.maxPosition, v.durationSec), 0) / p.length) : 0;
      rows.push({
        video: v.title,
        chapter: v.chapterTitle,
        course: v.course?.title || '',
        trainer: v.trainer?.name || '',
        status: v.status,
        duration: `${round(v.durationSec / 60, 1)} min`,
        avgWatchMin: `${round(avgSec / 60, 1)} min`,
        assigned,
        watched: p.filter((x) => x.watchCompleted).length,
        passed: p.filter((x) => x.passed).length,
        avgWatched: `${p.length ? round(p.reduce((s, x) => s + pct(Math.min(x.maxPosition, v.durationSec), v.durationSec), 0) / p.length) : 0}%`,
        uploaded: dt(v.createdAt),
      });
    }
    return {
      title: 'Video Activity Report',
      columns: [['video', 'Video'], ['chapter', 'Chapter'], ['course', 'Course'], ['trainer', 'Trainer'], ['status', 'Status'], ['duration', 'Duration'], ['avgWatchMin', 'Avg watch'], ['assigned', 'Students'], ['watched', 'Watched'], ['passed', 'Quiz passed'], ['avgWatched', 'Avg %'], ['uploaded', 'Uploaded']],
      rows,
    };
  },

  quizzesAssignments: async (f) => {
    const attemptFilter = { status: 'submitted', ...range(f, 'submittedAt'), ...(f.course ? { course: f.course } : {}), ...(f.student ? { student: f.student } : {}) };
    if (f.trainer && !f.course) {
      const tc = await Course.find(courseQueryForTrainer(f.trainer)).select('_id').lean();
      attemptFilter.course = { $in: tc.map((c) => c._id) };
    }
    const [attempts, submissions] = await Promise.all([
      QuizAttempt.find(attemptFilter).populate('student', 'name').populate('quiz', 'title kind').populate('course', 'title trainer trainers').sort({ submittedAt: -1 }).limit(2500).lean(),
      AssignmentSubmission.find({ ...range(f, 'submittedAt'), ...(f.course ? { course: f.course } : {}), ...(f.student ? { student: f.student } : {}) })
        .populate('student', 'name')
        .populate('assignment', 'title maxMarks')
        .populate('course', 'title trainer trainers')
        .sort({ submittedAt: -1 })
        .limit(2500)
        .lean(),
    ]);

    const rows = [];
    attempts
      .filter((a) => !f.trainer || courseTrainerIds(a.course).includes(String(f.trainer)))
      .forEach((a) => {
        const resLabel = a.passed ? 'Passed' : 'Failed';
        if (f.status && resLabel.toLowerCase() !== f.status.toLowerCase()) return;
        rows.push({
          type: `${a.quiz?.kind || a.kind} quiz`,
          title: a.quiz?.title || 'Quiz',
          course: a.course?.title || '',
          student: a.student?.name || '',
          score: `${a.marks}/${a.maxMarks} (${a.percentage}%)`,
          result: resLabel,
          date: dt(a.submittedAt),
          _ts: a.submittedAt ? new Date(a.submittedAt).getTime() : 0,
        });
      });

    submissions
      .filter((s) => !f.trainer || courseTrainerIds(s.course).includes(String(f.trainer)))
      .forEach((s) => {
        const resLabel = s.status || 'submitted';
        if (f.status && resLabel.toLowerCase() !== f.status.toLowerCase()) return;
        const tsVal = s.submittedAt || s.createdAt;
        rows.push({
          type: 'assignment',
          title: s.assignment?.title || 'Assignment',
          course: s.course?.title || '',
          student: s.student?.name || '',
          score: s.marks != null ? `${s.marks}/${s.assignment?.maxMarks || 100}` : 'Pending review',
          result: resLabel,
          date: dt(tsVal),
          _ts: tsVal ? new Date(tsVal).getTime() : 0,
        });
      });

    rows.sort((a, b) => b._ts - a._ts);
    rows.forEach((r) => { delete r._ts; });
    return {
      title: 'Quiz & Assignment Report',
      columns: [['type', 'Type'], ['title', 'Title'], ['course', 'Course'], ['student', 'Student'], ['score', 'Score'], ['result', 'Status / Result'], ['date', 'Submitted']],
      rows,
    };
  },

  weekly: async (f) => {
    const filter = { kind: f.kind === 'video' ? 'video' : 'weekly', status: 'submitted', ...range(f, 'submittedAt'), ...(f.course ? { course: f.course } : {}), ...(f.student ? { student: f.student } : {}) };
    if (f.trainer && !f.course) {
      const trainerCourses = await Course.find(courseQueryForTrainer(f.trainer)).select('_id').lean();
      filter.course = { $in: trainerCourses.map((c) => c._id) };
    }
    const attempts = await QuizAttempt.find(filter).populate('student', 'name').populate('quiz', 'title week trainer').populate('course', 'title trainer trainers').sort({ submittedAt: -1 }).limit(5000).lean();
    const rows = attempts.filter((a) => !f.trainer || courseTrainerIds(a.course).includes(String(f.trainer))).map((a) => ({ quiz: a.quiz?.title, week: a.quiz?.week ?? '', course: a.course?.title, student: a.student?.name, attempt: a.attemptNo, correct: a.correct, incorrect: a.incorrect, marks: `${a.marks}/${a.maxMarks}`, percentage: `${a.percentage}%`, result: a.passed ? 'Passed' : 'Failed', date: dt(a.submittedAt) }));
    return { title: f.kind === 'video' ? 'Video Quiz Report' : 'Weekly Quiz Report', columns: [['quiz', 'Quiz'], ['week', 'Week'], ['course', 'Course'], ['student', 'Student'], ['attempt', 'Attempt'], ['correct', 'Correct'], ['incorrect', 'Incorrect'], ['marks', 'Marks'], ['percentage', '%'], ['result', 'Result'], ['date', 'Date']], rows };
  },

  attendance: async (f) => {
    const classes = await LiveClass.find({ ...(f.course ? { course: f.course } : {}), ...(f.trainer ? { trainer: f.trainer } : {}), ...range(f, 'startsAt'), isDeleted: { $ne: true }, status: { $ne: 'cancelled' } }).populate('course', 'title').populate('trainer', 'name').sort({ startsAt: -1 }).limit(300);
    const att = await Attendance.find({ liveClass: { $in: classes.map((c) => c._id) } }).lean();
    const courseStudentsCache = new Map();
    for (const cid of [...new Set(classes.map((c) => c.course?._id).filter(Boolean).map(String))]) {
      const ids = await studentIdsOfCourse(cid);
      const stuFilter = f.student ? { _id: { $in: ids.filter((id) => id === String(f.student)) } } : { _id: { $in: ids } };
      courseStudentsCache.set(cid, await User.find(stuFilter).select('name').lean());
    }
    const rows = [];
    for (const c of classes) {
      const courseStudents = c.course?._id ? (courseStudentsCache.get(String(c.course._id)) || []) : [];
      let students = courseStudents;
      if (Array.isArray(c.selectedStudents)) {
        const selSet = new Set(c.selectedStudents.map(String));
        students = courseStudents.filter((s) => selSet.has(String(s._id)));
      }
      const scheduledMin = Math.max(1, Math.round((new Date(c.endsAt).getTime() - new Date(c.startsAt).getTime()) / 60000));
      students.forEach((s) => {
        if (f.student && String(s._id) !== String(f.student)) return;
        const a = att.find((x) => String(x.liveClass) === String(c._id) && String(x.student) === String(s._id));
        const st = a?.status || 'absent';
        if (f.status && st !== f.status) return;
        const firstJoin = a?.firstJoinedAt || a?.sessions?.[0]?.joinedAt;
        const lastLeave = a?.lastLeftAt || a?.sessions?.[a.sessions.length - 1]?.leftAt;
        const pctVal = a?.attendancePercentage ?? (a ? Math.min(100, Math.round(((a.totalSeconds || 0) / (scheduledMin * 60)) * 100)) : 0);
        rows.push({ class: c.title, course: c.course?.title || '', trainer: c.trainer?.name || '', date: dt(c.startsAt), student: s.name, status: st, percentage: `${pctVal}%`, joined: dt(firstJoin), left: dt(lastLeave), minutes: a ? Math.round(a.totalSeconds / 60) : 0, scheduledMin });
      });
    }
    return { title: 'Live Class Attendance Report', columns: [['class', 'Class'], ['course', 'Course'], ['trainer', 'Trainer'], ['date', 'Date'], ['student', 'Student'], ['status', 'Status'], ['percentage', 'Attendance %'], ['joined', 'Joined'], ['left', 'Left'], ['minutes', 'Attended (min)'], ['scheduledMin', 'Scheduled (min)']], rows };
  },

  liveClasses: async (f) => {
    const classes = await LiveClass.find({
      ...(f.course ? { course: f.course } : {}),
      ...(f.trainer ? { trainer: f.trainer } : {}),
      ...(f.status && ['scheduled', 'live', 'completed'].includes(f.status) ? { status: f.status } : { status: { $ne: 'cancelled' } }),
      isDeleted: { $ne: true },
      ...range(f, 'startsAt'),
    }).populate('course', 'title').populate('trainer', 'name').sort({ startsAt: -1 }).limit(500).lean();
    const att = await Attendance.find({ liveClass: { $in: classes.map((c) => c._id) } }).lean();
    const cache = new Map();
    for (const cid of [...new Set(classes.map((c) => c.course?._id).filter(Boolean).map(String))]) {
      cache.set(cid, (await studentIdsOfCourse(cid)).length);
    }
    const rows = classes.map((c) => {
      const selSet = Array.isArray(c.selectedStudents) ? new Set(c.selectedStudents.map(String)) : null;
      const a = att.filter((x) => String(x.liveClass) === String(c._id) && (!selSet || selSet.has(String(x.student))));
      const present = a.filter((x) => x.status === 'present').length;
      const partial = a.filter((x) => x.status === 'partial').length;
      const expected = selSet ? selSet.size : (c.course?._id ? (cache.get(String(c.course._id)) || 0) : 0);
      const absent = Math.max(0, expected - present - partial);
      const avgMin = a.length ? Math.round(a.reduce((s, x) => s + (x.totalSeconds || 0), 0) / a.length / 60) : 0;
      return {
        title: c.title,
        course: c.course?.title || '',
        trainer: c.trainer?.name || '',
        startsAt: dt(c.startsAt),
        status: c.status,
        expected,
        present,
        partial,
        absent,
        avgMin: `${avgMin} min`,
      };
    });
    return {
      title: 'Live Class Report',
      columns: [['title', 'Class'], ['course', 'Course'], ['trainer', 'Trainer'], ['startsAt', 'Scheduled'], ['status', 'Status'], ['expected', 'Expected'], ['present', 'Present'], ['partial', 'Partial'], ['absent', 'Absent'], ['avgMin', 'Avg duration']],
      rows,
    };
  },

  certificates: async (f) => {
    const filter = {
      ...(f.course ? { course: f.course } : {}),
      ...(f.student ? { student: f.student } : {}),
      ...(f.status && ['issued', 'revoked'].includes(f.status) ? { status: f.status } : {}),
      ...range(f, 'issuedAt'),
    };
    const certs = await Certificate.find(filter)
      .populate('student', 'name email')
      .populate('course', 'title trainer trainers')
      .populate('issuedBy', 'name')
      .sort({ issuedAt: -1 })
      .limit(2000)
      .lean();
    const rows = certs
      .filter((c) => !f.trainer || courseTrainerIds(c.course).includes(String(f.trainer)))
      .map((c) => ({
        certificateNo: c.certificateNo,
        student: c.student?.name || '',
        email: c.student?.email || '',
        course: c.course?.title || '',
        status: c.status,
        issuedBy: c.issuedBy?.name || 'System',
        issuedAt: dt(c.issuedAt),
      }));
    return {
      title: 'Certificate Report',
      columns: [['certificateNo', 'Certificate #'], ['student', 'Student'], ['email', 'Email'], ['course', 'Course'], ['status', 'Status'], ['issuedBy', 'Issued by'], ['issuedAt', 'Issued date']],
      rows,
    };
  },

  communications: async (f) => {
    const [notifGroups, convs] = await Promise.all([
      Notification.aggregate([
        { $match: { ...range(f, 'createdAt') } },
        {
          $group: {
            _id: { batchId: '$batchId', title: '$title', type: '$type', audience: '$audience' },
            sentCount: { $sum: 1 },
            readCount: { $sum: { $cond: [{ $ifNull: ['$readAt', false] }, 1, 0] } },
            sentAt: { $max: '$createdAt' },
          },
        },
        { $sort: { sentAt: -1 } },
        { $limit: 500 },
      ]),
      Conversation.find({ ...range(f, 'updatedAt'), ...(f.course ? { course: f.course } : {}) })
        .populate('trainer', 'name')
        .populate('student', 'name')
        .populate('course', 'title')
        .sort({ updatedAt: -1 })
        .limit(500)
        .lean(),
    ]);

    const rows = [];
    notifGroups.forEach((n) => {
      rows.push({
        channel: 'Notification',
        subject: n._id.title || 'Notification',
        participants: n._id.audience || n._id.type || 'Users',
        delivered: n.sentCount,
        read: n.readCount,
        unread: Math.max(0, n.sentCount - n.readCount),
        timestamp: dt(n.sentAt),
        _ts: n.sentAt ? new Date(n.sentAt).getTime() : 0,
      });
    });
    convs.forEach((c) => {
      const tsVal = c.lastMessage?.at || c.updatedAt;
      rows.push({
        channel: 'Chat metadata',
        subject: c.course?.title || 'Direct mentoring chat',
        participants: `${c.trainer?.name || 'Trainer'} ↔ ${c.student?.name || 'Student'}`,
        delivered: c.lastMessage?.at ? 1 : 0,
        read: (c.unreadTrainer === 0 && c.unreadStudent === 0) ? 1 : 0,
        unread: (c.unreadTrainer || 0) + (c.unreadStudent || 0),
        timestamp: dt(tsVal),
        _ts: tsVal ? new Date(tsVal).getTime() : 0,
      });
    });
    rows.sort((a, b) => b._ts - a._ts);
    rows.forEach((r) => { delete r._ts; });
    return {
      title: 'Communication & Notification Report',
      columns: [['channel', 'Channel'], ['subject', 'Topic / Title'], ['participants', 'Participants / Audience'], ['delivered', 'Delivered'], ['read', 'Read'], ['unread', 'Unread'], ['timestamp', 'Last activity']],
      rows,
    };
  },

  activity: async (f) => {
    const rx = f.q ? new RegExp(escapeRegex(f.q), 'i') : null;
    const filter = {
      ...range(f, 'at'),
      ...(f.role ? { role: String(f.role) } : {}),
      ...(f.action ? { action: String(f.action) } : {}),
      ...(f.status && ['success', 'failed', 'info'].includes(f.status) ? { status: f.status } : {}),
      ...(rx ? { $or: [{ userName: rx }, { action: rx }, { detail: rx }, { module: rx }] } : {}),
    };
    const logs = await ActivityLog.find(filter).sort({ at: -1 }).limit(5000).lean();
    return {
      title: 'System Activity & Audit Report',
      columns: [['date', 'Date & time'], ['user', 'User'], ['role', 'Role'], ['module', 'Module'], ['action', 'Action'], ['detail', 'Detail'], ['status', 'Status']],
      rows: logs.map((l) => ({ date: dt(l.at), user: l.userName, role: l.role, module: l.module || l.entity || 'system', action: l.action, detail: l.detail, status: l.status || 'success' })),
    };
  },
};

const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (r) => '\uFEFF' + [r.columns.map(([, l]) => csvCell(l)).join(','), ...r.rows.map((row) => r.columns.map(([k]) => csvCell(row[k])).join(','))].join('\r\n');

function drawReportSection(doc, r, meta, { startOnNewPage = false } = {}) {
  if (startOnNewPage) doc.addPage();
  const W = doc.page.width - 60;
  const colW = W / Math.max(1, r.columns.length);
  const filterNote = [
    meta.from || meta.to ? `Range: ${meta.from || 'Start'} to ${meta.to || 'Now'}` : 'Range: All dates',
    meta.role ? `Role: ${meta.role}` : '',
    meta.action ? `Action: ${meta.action}` : '',
  ].filter(Boolean).join('  •  ');

  const drawHeader = () => {
    try { doc.image(LOGO, 30, 22, { fit: [52, 30] }); } catch { /* logo optional */ }
    doc.fillColor('#103D4B').font('Helvetica-Bold').fontSize(10).text('Eco Friendly Tech Solutions', 90, 22);
    doc.fillColor('#078F91').font('Helvetica-Bold').fontSize(14).text(r.title, 90, 35);
    doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(`Generated: ${formatIST(new Date())}  •  ${r.rows.length} rows  •  ${filterNote}`, 90, 53);
    const y = 74;
    doc.rect(30, y, W, 18).fill('#078F91');
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(7.5);
    r.columns.forEach(([, l], i) => doc.text(l, 34 + i * colW, y + 5, { width: colW - 6, lineBreak: false, ellipsis: true }));
    return y + 20;
  };

  let y = drawHeader();
  doc.font('Helvetica').fontSize(7.5);
  r.rows.forEach((row, n) => {
    if (y > doc.page.height - 48) {
      doc.addPage();
      y = drawHeader();
      doc.font('Helvetica').fontSize(7.5);
    }
    if (n % 2 === 0) doc.rect(30, y - 2, W, 15).fill('#f1f5f9');
    doc.fillColor('#0f172a');
    r.columns.forEach(([k], i) => doc.text(String(row[k] ?? ''), 34 + i * colW, y + 1, { width: colW - 6, lineBreak: false, ellipsis: true }));
    y += 15;
  });
  if (!r.rows.length) doc.fillColor('#64748b').fontSize(10).text('No data for the selected filters.', 34, y + 10);
}

function addPdfFooters(doc) {
  const rangePages = doc.bufferedPageRange();
  for (let i = 0; i < rangePages.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 24;
    doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
      .text('Eco Friendly Tech Solutions · LearningHub Admin Report', 30, y, { lineBreak: false });
    doc.text(`Page ${i + 1} of ${rangePages.count}`, doc.page.width - 110, y, { width: 80, align: 'right', lineBreak: false });
  }
}

export function writePdf(res, r, filename, meta = {}) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  doc.pipe(res);
  drawReportSection(doc, r, meta);
  addPdfFooters(doc);
  doc.end();
}

export function writeAllPdf(res, reportSections, filename, meta = {}) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  doc.pipe(res);
  reportSections.forEach((sec, idx) => drawReportSection(doc, sec, meta, { startOnNewPage: idx > 0 }));
  addPdfFooters(doc);
  doc.end();
}

export function writeXlsx(res, r, filename, summaryRows = []) {
  const sheets = [
    ...(summaryRows.length ? [{ name: 'Summary', columns: [['label', 'Metric'], ['value', 'Value']], rows: summaryRows }] : []),
    { name: r.title, columns: r.columns, rows: r.rows },
  ];
  const buf = buildXlsx(sheets);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.send(buf);
}

export function writeAllXlsx(res, reportSections, filename, summaryRows = []) {
  const sheets = [
    ...(summaryRows.length ? [{ name: 'Summary', columns: [['label', 'Metric'], ['value', 'Value']], rows: summaryRows }] : []),
    ...reportSections.map((r) => ({ name: r.title, columns: r.columns, rows: r.rows })),
  ];
  const buf = buildXlsx(sheets);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.send(buf);
}
