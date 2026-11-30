import PDFDocument from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt } from '../models/Learning.js';
import { LiveClass, Attendance, ActivityLog } from '../models/Comms.js';
import { studentMetrics } from './metrics.js';
import { studentIdsOfCourse } from './access.js';
import { round, pct, escapeRegex } from '../utils/http.js';

const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'logo.png');
const dt = (d) => (d ? new Date(d).toISOString().slice(0, 16).replace('T', ' ') : '');
const range = (f, field) => (f.from || f.to ? { [field]: { ...(f.from ? { $gte: new Date(f.from) } : {}), ...(f.to ? { $lte: new Date(new Date(f.to).getTime() + 86399999) } : {}) } } : {});

async function studentsInScope(f) {
  let ids = (await User.find({ role: 'student', ...(f.student ? { _id: f.student } : {}) }).select('_id')).map((u) => String(u._id));
  if (f.trainer) { const t = await Team.find({ trainer: f.trainer }).select('students'); const s = new Set(t.flatMap((x) => x.students.map(String))); ids = ids.filter((i) => s.has(i)); }
  return ids;
}

export const REPORTS = {
  students: async (f) => {
    const ids = await studentsInScope(f);
    const [users, metrics, trainers] = await Promise.all([User.find({ _id: { $in: ids } }).select('name email').sort({ name: 1 }), studentMetrics(ids, { courseIds: f.course ? [f.course] : null }), User.find({ role: 'trainer' }).select('name')]);
    const rows = [];
    users.forEach((u) => { const m = metrics.get(String(u._id)); m?.courses.forEach((c) => rows.push({ student: u.name, email: u.email, trainer: trainers.find((t) => String(t._id) === m.trainerId)?.name || '', course: c.title, progress: `${c.progressPct}%`, videos: `${c.completedVideos}/${c.totalVideos}`, videoQuizMarks: `${c.videoQuizObtained}/${c.videoQuizMax}`, weeklyMarks: `${c.weeklyObtained}/${c.weeklyMax}`, average: `${c.avgPct}%`, passed: c.passedQuizzes, failed: c.failedQuizzes, lastActivity: dt(c.lastActivity) })); });
    return { title: 'Student Performance Report', columns: [['student', 'Student'], ['email', 'Email'], ['trainer', 'Trainer'], ['course', 'Course'], ['progress', 'Progress'], ['videos', 'Videos'], ['videoQuizMarks', 'Video quiz'], ['weeklyMarks', 'Weekly quiz'], ['average', 'Avg %'], ['passed', 'Passed'], ['failed', 'Failed'], ['lastActivity', 'Last activity']], rows };
  },
  trainers: async (f) => {
    const trainers = await User.find({ role: 'trainer', ...(f.trainer ? { _id: f.trainer } : {}) }).sort({ name: 1 });
    const rows = [];
    for (const t of trainers) {
      const [courses, teams, videos, quizzes, classes] = await Promise.all([Course.find({ trainer: t._id }).select('_id'), Team.find({ trainer: t._id }).select('students'), Video.find({ trainer: t._id }).select('status'), Quiz.countDocuments({ trainer: t._id, status: 'published' }), LiveClass.countDocuments({ trainer: t._id, status: { $ne: 'cancelled' }, endsAt: { $lt: new Date() } })]);
      const attempts = await QuizAttempt.find({ course: { $in: courses.map((c) => c._id) }, status: 'submitted' }).select('percentage passed').lean();
      rows.push({ trainer: t.name, email: t.email, status: t.status, courses: courses.length, students: teams.reduce((s, x) => s + x.students.length, 0), videos: videos.length, publishedVideos: videos.filter((v) => v.status === 'published').length, publishedQuizzes: quizzes, liveClasses: classes, avgStudentScore: `${attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0}%`, passRate: `${pct(attempts.filter((a) => a.passed).length, attempts.length)}%`, lastLogin: dt(t.lastLoginAt) });
    }
    return { title: 'Trainer Performance Report', columns: [['trainer', 'Trainer'], ['email', 'Email'], ['status', 'Status'], ['courses', 'Courses'], ['students', 'Students'], ['videos', 'Videos'], ['publishedVideos', 'Published'], ['publishedQuizzes', 'Quizzes'], ['liveClasses', 'Live classes'], ['avgStudentScore', 'Avg score'], ['passRate', 'Pass rate'], ['lastLogin', 'Last login']], rows };
  },
  courses: async (f) => {
    const courses = await Course.find({ ...(f.course ? { _id: f.course } : {}), ...(f.trainer ? { trainer: f.trainer } : {}) }).populate('trainer', 'name').sort({ title: 1 });
    const rows = [];
    for (const c of courses) {
      const ids = await studentIdsOfCourse(c._id);
      const m = await studentMetrics(ids, { courseIds: [c._id] });
      const cm = [...m.values()].map((x) => x.courses[0]).filter(Boolean);
      const done = cm.filter((x) => x.status === 'completed').length;
      rows.push({ course: c.title, trainer: c.trainer?.name || 'Unassigned', status: c.status, students: ids.length, videos: cm[0]?.totalVideos ?? (await Video.countDocuments({ course: c._id, status: 'published' })), completed: done, inProgress: cm.filter((x) => x.status === 'in_progress').length, notStarted: cm.filter((x) => x.status === 'not_started').length, avgProgress: `${cm.length ? round(cm.reduce((s, x) => s + x.progressPct, 0) / cm.length) : 0}%`, completionRate: `${pct(done, ids.length)}%` });
    }
    return { title: 'Course Completion Report', columns: [['course', 'Course'], ['trainer', 'Trainer'], ['status', 'Status'], ['students', 'Students'], ['videos', 'Videos'], ['completed', 'Completed'], ['inProgress', 'In progress'], ['notStarted', 'Not started'], ['avgProgress', 'Avg progress'], ['completionRate', 'Completion']], rows };
  },
  videos: async (f) => {
    const videos = await Video.find({ ...(f.course ? { course: f.course } : {}), ...(f.trainer ? { trainer: f.trainer } : {}), ...range(f, 'createdAt') }).populate('course', 'title').populate('trainer', 'name').sort({ course: 1, sequence: 1 });
    const prog = await VideoProgress.find({ video: { $in: videos.map((v) => v._id) } }).lean();
    // AUDIT FIX: Cache studentIdsOfCourse per unique courseId to eliminate N+1 queries and guard null course
    const assignedCountCache = new Map();
    for (const cid of [...new Set(videos.map((v) => v.course?._id).filter(Boolean).map(String))]) {
      assignedCountCache.set(cid, (await studentIdsOfCourse(cid)).length);
    }
    const rows = [];
    for (const v of videos) {
      const p = prog.filter((x) => String(x.video) === String(v._id));
      const assigned = v.course?._id ? (assignedCountCache.get(String(v.course._id)) || 0) : 0;
      rows.push({ video: v.title, chapter: v.chapterTitle, course: v.course?.title || '', trainer: v.trainer?.name || '', status: v.status, duration: `${Math.round(v.durationSec / 60 * 10) / 10} min`, assigned, watched: p.filter((x) => x.watchCompleted).length, passed: p.filter((x) => x.passed).length, avgWatched: `${p.length ? round(p.reduce((s, x) => s + pct(Math.min(x.maxPosition, v.durationSec), v.durationSec), 0) / p.length) : 0}%`, uploaded: dt(v.createdAt) });
    }
    return { title: 'Video Progress Report', columns: [['video', 'Video'], ['chapter', 'Chapter'], ['course', 'Course'], ['trainer', 'Trainer'], ['status', 'Status'], ['duration', 'Duration'], ['assigned', 'Students'], ['watched', 'Watched'], ['passed', 'Quiz passed'], ['avgWatched', 'Avg watched'], ['uploaded', 'Uploaded']], rows };
  },
  weekly: async (f) => {
    const filter = { kind: f.kind === 'video' ? 'video' : 'weekly', status: 'submitted', ...range(f, 'submittedAt'), ...(f.course ? { course: f.course } : {}), ...(f.student ? { student: f.student } : {}) };
    // AUDIT FIX: Apply trainer filter in MongoDB query before limit(5000) so results aren't truncated prematurely
    if (f.trainer && !f.course) {
      const trainerCourses = await Course.find({ trainer: f.trainer }).select('_id').lean();
      filter.course = { $in: trainerCourses.map((c) => c._id) };
    }
    const attempts = await QuizAttempt.find(filter).populate('student', 'name').populate('quiz', 'title week trainer').populate('course', 'title trainer').sort({ submittedAt: -1 }).limit(5000).lean();
    const rows = attempts.filter((a) => !f.trainer || String(a.course?.trainer) === String(f.trainer)).map((a) => ({ quiz: a.quiz?.title, week: a.quiz?.week ?? '', course: a.course?.title, student: a.student?.name, attempt: a.attemptNo, correct: a.correct, incorrect: a.incorrect, marks: `${a.marks}/${a.maxMarks}`, percentage: `${a.percentage}%`, result: a.passed ? 'Passed' : 'Failed', date: dt(a.submittedAt) }));
    return { title: f.kind === 'video' ? 'Video Quiz Report' : 'Weekly Quiz Report', columns: [['quiz', 'Quiz'], ['week', 'Week'], ['course', 'Course'], ['student', 'Student'], ['attempt', 'Attempt'], ['correct', 'Correct'], ['incorrect', 'Incorrect'], ['marks', 'Marks'], ['percentage', '%'], ['result', 'Result'], ['date', 'Date']], rows };
  },
  attendance: async (f) => {
    const classes = await LiveClass.find({ ...(f.course ? { course: f.course } : {}), ...(f.trainer ? { trainer: f.trainer } : {}), ...range(f, 'startsAt'), status: { $ne: 'cancelled' } }).populate('course', 'title').populate('trainer', 'name').sort({ startsAt: -1 }).limit(300);
    const att = await Attendance.find({ liveClass: { $in: classes.map((c) => c._id) } }).lean();
    // AUDIT FIX: Cache course students per unique courseId to eliminate N+1 queries and avoid null student._id dereference
    const courseStudentsCache = new Map();
    for (const cid of [...new Set(classes.map((c) => c.course?._id).filter(Boolean).map(String))]) {
      const ids = await studentIdsOfCourse(cid);
      const stuFilter = f.student ? { _id: { $in: ids.filter((id) => id === String(f.student)) } } : { _id: { $in: ids } };
      courseStudentsCache.set(cid, await User.find(stuFilter).select('name').lean());
    }
    const rows = [];
    for (const c of classes) {
      const students = c.course?._id ? (courseStudentsCache.get(String(c.course._id)) || []) : [];
      students.forEach((s) => {
        if (f.student && String(s._id) !== String(f.student)) return;
        const a = att.find((x) => String(x.liveClass) === String(c._id) && String(x.student) === String(s._id));
        rows.push({ class: c.title, course: c.course?.title || '', trainer: c.trainer?.name, date: dt(c.startsAt), student: s.name, status: a?.status || 'absent', joined: dt(a?.sessions?.[0]?.joinedAt), left: dt(a?.sessions?.[a.sessions.length - 1]?.leftAt), minutes: a ? Math.round(a.totalSeconds / 60) : 0 });
      });
    }
    return { title: 'Live Class Attendance Report', columns: [['class', 'Class'], ['course', 'Course'], ['trainer', 'Trainer'], ['date', 'Date'], ['student', 'Student'], ['status', 'Status'], ['joined', 'Joined'], ['left', 'Left'], ['minutes', 'Minutes']], rows };
  },
  activity: async (f) => {
    // AUDIT FIX: Escape regex metacharacters in activity report search query
    const rx = f.q ? new RegExp(escapeRegex(f.q), 'i') : null;
    const filter = { ...range(f, 'at'), ...(rx ? { $or: [{ userName: rx }, { action: rx }, { detail: rx }] } : {}) };
    const logs = await ActivityLog.find(filter).sort({ at: -1 }).limit(5000).lean();
    return { title: 'Account Activity Report', columns: [['date', 'Date & time'], ['user', 'User'], ['role', 'Role'], ['action', 'Action'], ['detail', 'Detail']], rows: logs.map((l) => ({ date: dt(l.at), user: l.userName, role: l.role, action: l.action, detail: l.detail })) };
  },
};

const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (r) => '\uFEFF' + [r.columns.map(([, l]) => csvCell(l)).join(','), ...r.rows.map((row) => r.columns.map(([k]) => csvCell(row[k])).join(','))].join('\r\n');

export function writePdf(res, r, filename) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  doc.pipe(res);
  const W = doc.page.width - 60;
  const colW = W / r.columns.length;
  const header = () => {
    try { doc.image(LOGO, 30, 24, { fit: [60, 34] }); } catch { /* logo optional */ }
    doc.fillColor('#008880').font('Helvetica-Bold').fontSize(15).text(r.title, 100, 28);
    doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(`Generated ${new Date().toLocaleString('en-IN')}  •  ${r.rows.length} rows`, 100, 48);
    let y = 72;
    doc.rect(30, y, W, 18).fill('#008880');
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(7.5);
    r.columns.forEach(([, l], i) => doc.text(l, 34 + i * colW, y + 5, { width: colW - 6, lineBreak: false, ellipsis: true }));
    return y + 20;
  };
  let y = header();
  doc.font('Helvetica').fontSize(7.5);
  r.rows.forEach((row, n) => {
    if (y > doc.page.height - 50) { doc.addPage(); y = header(); doc.font('Helvetica').fontSize(7.5); }
    if (n % 2 === 0) doc.rect(30, y - 2, W, 15).fill('#f1f5f9');
    doc.fillColor('#0f172a');
    r.columns.forEach(([k], i) => doc.text(String(row[k] ?? ''), 34 + i * colW, y + 1, { width: colW - 6, lineBreak: false, ellipsis: true }));
    y += 15;
  });
  if (!r.rows.length) doc.fillColor('#64748b').fontSize(10).text('No data for the selected filters.', 34, y + 10);
  doc.end();
}
