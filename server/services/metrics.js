import { Team, Course, courseTrainerIds } from '../models/Course.js';
import { Video, VideoProgress, Quiz, QuizAttempt } from '../models/Learning.js';
import { isStudentAssignedToVideo } from './access.js';
import { round, pct } from '../utils/http.js';

/**
 * Batched learning metrics for many students at once (used by dashboards, trainer lists, reports).
 * Everything is derived from MongoDB records: published videos, per-video progress and submitted attempts.
 */
export async function studentMetrics(studentIds, { courseIds = null } = {}) {
  const ids = studentIds.map(String);
  const teams = await Team.find({ students: { $in: ids } }).select('trainer students name');
  const teamsOf = new Map();
  teams.forEach((t) => {
    (t.students || []).forEach((s) => {
      const sid = String(s);
      if (!teamsOf.has(sid)) teamsOf.set(sid, []);
      teamsOf.get(sid).push(t);
    });
  });
  const trainerIds = [...new Set(teams.map((t) => (t.trainer ? String(t.trainer) : null)).filter(Boolean))];
  const courseFilter = { $or: [{ trainers: { $in: trainerIds } }, { trainer: { $in: trainerIds } }], status: 'active' };
  if (courseIds) courseFilter._id = { $in: courseIds };
  const courses = trainerIds.length
    ? await Course.find(courseFilter).select('title code trainer trainers image').lean()
    : [];
  const cIds = courses.map((c) => c._id);
  const [videos, progress, attempts, quizzes] = await Promise.all([
    Video.find({ course: { $in: cIds }, status: 'published' }).select('course chapterTitle title sequence assignedStudents').lean(),
    VideoProgress.find({ student: { $in: ids }, course: { $in: cIds } }).lean(),
    QuizAttempt.find({ student: { $in: ids }, course: { $in: cIds }, status: 'submitted' }).lean(),
    Quiz.find({ course: { $in: cIds }, status: 'published' }).select('kind course video').lean(),
  ]);
  const videosByCourse = new Map();
  videos.forEach((v) => (videosByCourse.get(String(v.course)) || videosByCourse.set(String(v.course), []).get(String(v.course))).push(v));
  const result = new Map();
  for (const sid of ids) {
    const studentTeams = teamsOf.get(sid) || [];
    const team = studentTeams[0] || null;
    const myTrainerIds = new Set(studentTeams.map((t) => (t.trainer ? String(t.trainer) : null)).filter(Boolean));
    const myCourses = myTrainerIds.size
      ? courses.filter((c) => courseTrainerIds(c).some((tid) => myTrainerIds.has(tid)))
      : [];
    const rows = myCourses.map((c) => {
      const vids = (videosByCourse.get(String(c._id)) || []).filter((v) => isStudentAssignedToVideo(v, sid));
      // AUDIT FIX: Scope VideoProgress to currently published & assigned videos so unpublished/unassigned videos cannot push completion > 100%
      const pubVidSet = new Set(vids.map((v) => String(v._id)));
      const prog = progress.filter((p) => String(p.student) === sid && String(p.course) === String(c._id) && pubVidSet.has(String(p.video)));
      const att = attempts.filter((a) => String(a.student) === sid && String(a.course) === String(c._id));
      const best = new Map();
      att.forEach((a) => { const b = best.get(String(a.quiz)); if (!b || a.percentage > b.percentage) best.set(String(a.quiz), a); });
      const bestList = [...best.values()];
      const vq = bestList.filter((a) => a.kind === 'video');
      const wq = bestList.filter((a) => a.kind === 'weekly');
      const passedVideos = prog.filter((p) => p.passed).length;
      const watchedVideos = prog.filter((p) => p.watchCompleted).length;
      const courseQuizzes = quizzes.filter((q) => String(q.course) === String(c._id));
      const pendingQuizzes = courseQuizzes.filter((q) => {
        if (best.has(String(q._id))) return false;
        if (q.kind === 'weekly') return true;
        if (!pubVidSet.has(String(q.video))) return false;
        return prog.some((p) => String(p.video) === String(q.video) && p.watchCompleted);
      }).length;
      const last = [...prog.map((p) => p.updatedAt), ...att.map((a) => a.submittedAt)].filter(Boolean).sort((a, b) => b - a)[0] || null;
      const chapters = [...new Set(vids.map((v) => v.chapterTitle))];
      const passedSet = new Set(prog.filter((p) => p.passed).map((p) => String(p.video)));
      const completedChapters = chapters.filter((ch) => vids.filter((v) => v.chapterTitle === ch).every((v) => passedSet.has(String(v._id)))).length;
      return {
        courseId: c._id, title: c.title, code: c.code, image: c.image,
        totalVideos: vids.length, watchedVideos, completedVideos: passedVideos, remainingVideos: Math.max(0, vids.length - passedVideos),
        totalChapters: chapters.length, completedChapters,
        progressPct: pct(passedVideos, vids.length),
        videoQuizObtained: vq.reduce((s, a) => s + a.marks, 0), videoQuizMax: vq.reduce((s, a) => s + a.maxMarks, 0),
        weeklyObtained: round(wq.reduce((s, a) => s + a.marks, 0), 2), weeklyMax: wq.reduce((s, a) => s + a.maxMarks, 0),
        avgPct: bestList.length ? round(bestList.reduce((s, a) => s + a.percentage, 0) / bestList.length) : 0,
        passedQuizzes: bestList.filter((a) => a.passed).length, failedQuizzes: bestList.filter((a) => !a.passed).length,
        pendingQuizzes, attempts: att.length, lastActivity: last,
        status: vids.length && passedVideos === vids.length ? 'completed' : passedVideos || watchedVideos ? 'in_progress' : 'not_started',
      };
    });
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
    const rated = rows.filter((r) => r.passedQuizzes + r.failedQuizzes > 0);
    result.set(sid, {
      studentId: sid, trainerId: team?.trainer ? String(team.trainer) : null, teamId: team ? String(team._id) : null, teamName: team?.name || null,
      courses: rows,
      overall: {
        totalVideos: sum('totalVideos'), completedVideos: sum('completedVideos'), remainingVideos: sum('remainingVideos'),
        progressPct: pct(sum('completedVideos'), sum('totalVideos')),
        videoQuizObtained: sum('videoQuizObtained'), videoQuizMax: sum('videoQuizMax'),
        weeklyObtained: round(sum('weeklyObtained'), 2), weeklyMax: sum('weeklyMax'),
        avgPct: rated.length ? round(rated.reduce((s, r) => s + r.avgPct, 0) / rated.length) : 0,
        passedQuizzes: sum('passedQuizzes'), failedQuizzes: sum('failedQuizzes'), pendingQuizzes: sum('pendingQuizzes'), attempts: sum('attempts'),
        lastActivity: rows.map((r) => r.lastActivity).filter(Boolean).sort((a, b) => b - a)[0] || null,
      },
    });
  }
  return result;
}

/** Lesson-by-lesson detail for one student (trainer & admin "student progress" pages). */
export async function studentDetail(studentId, { courseIds = null } = {}) {
  const m = (await studentMetrics([studentId], { courseIds })).get(String(studentId));
  const cIds = m.courses.map((c) => c.courseId);
  const [videos, progress, attempts, quizzes] = await Promise.all([
    Video.find({ course: { $in: cIds }, status: 'published' }).sort({ sequence: 1 }).lean(),
    VideoProgress.find({ student: studentId, course: { $in: cIds } }).lean(),
    QuizAttempt.find({ student: studentId, course: { $in: cIds }, status: 'submitted' }).sort({ submittedAt: -1 }).lean(),
    Quiz.find({ course: { $in: cIds } }).select('title kind video week').lean(),
  ]);
  const qMap = new Map(quizzes.map((q) => [String(q._id), q]));
  return {
    ...m,
    courses: m.courses.map((c) => ({
      ...c,
      videos: videos.filter((v) => String(v.course) === String(c.courseId) && isStudentAssignedToVideo(v, studentId)).map((v) => {
        const p = progress.find((x) => String(x.video) === String(v._id));
        return {
          _id: v._id, chapterTitle: v.chapterTitle, title: v.title, durationSec: v.durationSec,
          watchedPct: p ? pct(Math.min(p.maxPosition, v.durationSec), v.durationSec) : 0, watchCompleted: Boolean(p?.watchCompleted),
          passed: Boolean(p?.passed), bestScore: p?.bestScore || 0, lastActivity: p?.updatedAt || null,
          attempts: attempts.filter((a) => String(a.video) === String(v._id)).map((a) => ({ attemptNo: a.attemptNo, marks: a.marks, maxMarks: a.maxMarks, passed: a.passed, submittedAt: a.submittedAt })),
        };
      }),
    })),
    weeklyAttempts: attempts.filter((a) => a.kind === 'weekly').map((a) => ({ quiz: qMap.get(String(a.quiz))?.title, week: qMap.get(String(a.quiz))?.week, attemptNo: a.attemptNo, correct: a.correct, total: a.totalQuestions, marks: a.marks, maxMarks: a.maxMarks, passed: a.passed, submittedAt: a.submittedAt })),
  };
}
