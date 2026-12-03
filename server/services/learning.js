import crypto from 'crypto';
import { Video, VideoProgress, Quiz, QuizAttempt, Certificate } from '../models/Learning.js';
import { Course } from '../models/Course.js';
import { User } from '../models/User.js';
import { config } from '../config/env.js';
import { ApiError, round, pct } from '../utils/http.js';
import { emitToUser, emitToUsers, emitToAdmins } from './realtime.js';
import { notifyUsers } from './notify.js';
import { logActivity } from './activity.js';
import { assertStudentHasCourse, isStudentAssignedToVideo, studentVideoFilter, isStudentAssignedToQuiz } from './access.js';

export function videoQuizPassMarks(quiz) {
  const total = quiz?.questions?.length || 0;
  if (total <= 0) return config.passMarkVideoQuiz;
  if (quiz?.passMarks && quiz.passMarks > 0 && quiz.passMarks <= total) return quiz.passMarks;
  return Math.max(1, Math.ceil(total * (config.passMarkVideoQuiz / config.videoQuizSize)));
}

/* ------------------------------------------------------------------ sequence & unlocking */

export async function publishedSequence(courseId, studentId = null) {
  const filter = { course: courseId, status: 'published' };
  if (studentId) Object.assign(filter, studentVideoFilter(studentId));
  return Video.find(filter).sort({ sequence: 1 }).lean();
}

/** Ordered lesson list for one student with the lock state computed on the server. */
export async function studentCourseState(studentId, courseId) {
  const videos = await publishedSequence(courseId, studentId);
  const progress = await VideoProgress.find({ student: studentId, course: courseId }).lean();
  const byVideo = new Map(progress.map((p) => [String(p.video), p]));
  const quizzes = await Quiz.find({ video: { $in: videos.map((v) => v._id) } }).select('video status questions version targetType assignedStudents').lean();
  const quizByVideo = new Map(quizzes.map((q) => [String(q.video), q]));
  let prevPassed = true;
  const items = videos.map((v) => {
    const p = byVideo.get(String(v._id));
    const q = quizByVideo.get(String(v._id));
    const quizAssigned = q ? isStudentAssignedToQuiz(q, studentId) : false;
    const hasQuiz = quizAssigned && q?.status === 'published' && (q.questions?.length || 0) >= 1;
    const quizVersion = q?.version || 1;
    const validPass = Boolean(p?.passed) && (!p?.passedQuizVersion || !hasQuiz || p.passedQuizVersion >= quizVersion);
    const locked = !prevPassed;
    // Strict sequential rule: a published quiz AND a passing assessment (>= 4/5) on the current quiz version are mandatory
    const lessonDone = hasQuiz && validPass;
    const state = {
      _id: v._id, course: v.course, chapterTitle: v.chapterTitle, title: v.title, description: v.description, sequence: v.sequence,
      durationSec: v.durationSec, locked,
      watchCompleted: Boolean(p?.watchCompleted), passed: lessonDone, bestScore: p?.bestScore || 0,
      lastPosition: locked ? 0 : p?.lastPosition || 0, maxPosition: locked ? 0 : p?.maxPosition || 0,
      watchedPct: p ? pct(Math.min(p.maxPosition, v.durationSec), v.durationSec) : 0,
      hasQuiz,
      assessmentPending: Boolean(p?.watchCompleted) && !hasQuiz,
    };
    prevPassed = lessonDone;
    return state;
  });
  const chapters = [];
  for (const it of items) {
    let ch = chapters.find((c) => c.title === it.chapterTitle);
    if (!ch) chapters.push((ch = { title: it.chapterTitle, videos: [] }));
    ch.videos.push(it);
  }
  chapters.forEach((c) => { c.completed = c.videos.every((v) => v.passed); });
  const passedCount = items.filter((i) => i.passed).length;
  return {
    videos: items, chapters,
    totalVideos: items.length, completedVideos: passedCount,
    totalChapters: chapters.length, completedChapters: chapters.filter((c) => c.completed).length,
    progressPct: pct(passedCount, items.length),
  };
}

export async function assertStudentCanUseVideo(studentId, videoId) {
  const video = await Video.findById(videoId);
  if (!video || video.status !== 'published') throw new ApiError(404, 'Video not found');
  await assertStudentHasCourse(studentId, video.course);
  if (!isStudentAssignedToVideo(video, studentId)) {
    throw new ApiError(403, 'You are not assigned to this video');
  }
  const state = await studentCourseState(studentId, video.course);
  const item = state.videos.find((v) => String(v._id) === String(videoId));
  if (!item) throw new ApiError(404, 'Video not found');
  if (item.locked) throw new ApiError(403, 'This video is locked. Pass the quiz of the previous video first.', 'VIDEO_LOCKED');
  return video;
}

/* ------------------------------------------------------------------ watch tracking */

/**
 * Server-side playback accounting. The client sends its position; the server only lets the "furthest watched"
 * position move forward by the amount of real time that has elapsed since the previous heartbeat, so seeking
 * ahead or forging a position cannot unlock a quiz. Paused / hidden playback reports playing=false and earns nothing.
 */
export async function recordHeartbeat(studentId, videoId, { position, playing }) {
  const video = await assertStudentCanUseVideo(studentId, videoId);
  const now = Date.now();
  let p = await VideoProgress.findOne({ student: studentId, video: videoId });
  if (!p) p = new VideoProgress({ student: studentId, video: videoId, course: video.course });
  const pos = Math.min(Math.max(Number(position) || 0, 0), video.durationSec);
  const last = p.lastHeartbeatAt ? now - p.lastHeartbeatAt.getTime() : 0;
  const elapsed = Math.min(last, 30000) / 1000;
  const tooFast = p.lastHeartbeatAt && last < 1500; // throttle forged floods: no credit
  if (playing && !tooFast) {
    const allowance = elapsed * 1.25 + 1.5;
    p.maxPosition = Math.max(p.maxPosition, Math.min(pos, p.maxPosition + allowance));
  }
  p.lastPosition = Math.min(pos, p.maxPosition + 1.5);
  if (!tooFast) p.lastHeartbeatAt = new Date(now);
  const justCompleted = !p.watchCompleted && p.maxPosition >= video.durationSec * config.watchCompletionRatio;
  if (justCompleted) {
    p.watchCompleted = true;
    p.completedAt = new Date();
  }
  await p.save();
  if (justCompleted) {
    emitToUsers([video.trainer], 'progress:update', { studentId: String(studentId), videoId: String(videoId), event: 'watched' });
    emitToAdmins('progress:update', { studentId: String(studentId), videoId: String(videoId), event: 'watched' });
    const stu = await User.findById(studentId).select('name role').lean();
    await logActivity(stu || { _id: studentId, role: 'student', name: 'Student' }, 'video_watch_completed', {
      entity: 'video',
      entityId: video._id,
      module: 'videos',
      detail: `${video.title} (${Math.round(p.maxPosition)}s watched)`,
      metadata: { courseId: String(video.course), watchedSec: Math.round(p.maxPosition), durationSec: video.durationSec },
    });
  }
  return { lastPosition: p.lastPosition, maxPosition: p.maxPosition, watchCompleted: p.watchCompleted };
}

/* ------------------------------------------------------------------ quiz attempts */

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Shuffles option positions; avoids placing the correct answer where it sat in the previous attempt. */
function buildLayout(questions, previous, randomizeQuestions = false) {
  const prevPos = new Map((previous?.layout || []).map((l) => [String(l.question), l]));
  const items = questions.map((q) => {
    if (q.type === 'text') return { question: q._id, optionOrder: [] };
    const indices = Array.from({ length: q.options.length }, (_, idx) => idx);
    if (q.type === 'boolean') return { question: q._id, optionOrder: indices };
    let order = indices;
    const prev = prevPos.get(String(q._id));
    const prevCorrectPos = prev ? prev.optionOrder.indexOf(q.correctIndex) : -1;
    for (let tries = 0; tries < 10; tries++) {
      order = shuffle(indices);
      if (order.indexOf(q.correctIndex) !== prevCorrectPos) break;
    }
    return { question: q._id, optionOrder: order };
  });
  return randomizeQuestions ? shuffle(items) : items;
}

/** What a student is allowed to see: question text and options in the shuffled order — never the answer. */
function publicQuestions(quiz, attempt) {
  return attempt.layout.map((l) => {
    const q = quiz.questions.id(l.question);
    return {
      _id: q._id,
      type: q.type || 'single',
      text: q.text,
      options: l.optionOrder.map((i) => q.options[i]),
      marks: q.marks ?? 1,
      negativeMarks: q.negativeMarks ?? 0,
      difficulty: q.difficulty || 'medium',
    };
  });
}

async function assertQuizOpen(quiz, studentId) {
  if (quiz.status !== 'published') throw new ApiError(404, 'Quiz not available');
  await assertStudentHasCourse(studentId, quiz.course);
  if (quiz.targetType === 'students' && !quiz.assignedStudents?.some((s) => String(s) === String(studentId))) {
    throw new ApiError(403, 'This quiz is not assigned to you');
  }
  if (quiz.kind === 'video') {
    const video = await assertStudentCanUseVideo(studentId, quiz.video);
    const p = await VideoProgress.findOne({ student: studentId, video: video._id });
    if (!p?.watchCompleted) throw new ApiError(403, 'Finish watching the video before taking its quiz', 'WATCH_REQUIRED');
  } else {
    const now = new Date();
    if (quiz.availableFrom && now < quiz.availableFrom) throw new ApiError(403, 'This quiz is not open yet');
    if (quiz.availableTo && now > quiz.availableTo) throw new ApiError(403, 'This quiz is closed');
  }
}

export async function startAttempt(studentId, quizId) {
  const quiz = await Quiz.findById(quizId);
  if (!quiz) throw new ApiError(404, 'Quiz not found');
  await assertQuizOpen(quiz, studentId);
  if (quiz.kind === 'video' && (!quiz.questions.length || quiz.questions.length > 100)) throw new ApiError(409, 'Quiz is not ready');
  let attempt = await QuizAttempt.findOne({ quiz: quiz._id, student: studentId, status: 'in_progress' });
  if (attempt && (attempt.quizVersion || 1) < (quiz.version || 1)) {
    await attempt.deleteOne();
    attempt = null;
  }
  if (attempt && quiz.kind === 'weekly' && quiz.durationMin && Date.now() > attempt.startedAt.getTime() + (quiz.durationMin + 1) * 60000) {
    await gradeAttempt(quiz, attempt, []); // expired attempt is auto-submitted as-is
    attempt = null;
  }
  if (!attempt) {
    const submitted = await QuizAttempt.find({ quiz: quiz._id, student: studentId, status: 'submitted' }).sort({ attemptNo: -1 });
    const latestPassedCurrentVersion = submitted.some((s) => s.passed && (!s.quizVersion || s.quizVersion >= (quiz.version || 1)));
    if (quiz.kind === 'video' && latestPassedCurrentVersion) throw new ApiError(409, 'You have already passed this quiz');
    if (quiz.maxAttempts && submitted.length >= quiz.maxAttempts) throw new ApiError(403, 'No attempts left for this quiz');
    attempt = await QuizAttempt.create({
      quiz: quiz._id, kind: quiz.kind, student: studentId, course: quiz.course, video: quiz.video,
      attemptNo: (submitted[0]?.attemptNo || 0) + 1, quizVersion: quiz.version || 1,
      layout: buildLayout(quiz.questions, submitted[0], quiz.randomizeQuestions),
      totalQuestions: quiz.questions.length,
    });
  }
  return {
    attemptId: attempt._id, quizId: quiz._id, title: quiz.title, kind: quiz.kind, attemptNo: attempt.attemptNo,
    durationMin: quiz.durationMin, startedAt: attempt.startedAt, passRule: quiz.kind === 'video' ? `${videoQuizPassMarks(quiz)}/${quiz.questions.length}` : `${quiz.passMarks}/${quiz.maxMarks}`,
    questions: publicQuestions(quiz, attempt),
  };
}

async function gradeAttempt(quiz, attempt, answers) {
  const given = new Map(answers.map((a) => [String(a.questionId), a]));
  let correct = 0;
  let attempted = 0;
  let rawScore = 0;
  let rawTotal = 0;
  const graded = [];
  for (const l of attempt.layout) {
    const q = quiz.questions.id(l.question);
    if (!q) continue;
    const ans = given.get(String(q._id));
    const qMarks = Number(q.marks) > 0 ? Number(q.marks) : 1;
    const qNeg = Number(q.negativeMarks) > 0 ? Number(q.negativeMarks) : 0;
    rawTotal += qMarks;
    const maxPos = l.optionOrder.length - 1;
    let ok = false;
    let answered = false;
    let selected = null;
    let selectedIndices = [];
    let selectedText = '';

    if (q.type === 'text') {
      selectedText = String(ans?.selectedText || '').trim();
      answered = selectedText.length > 0;
      const expectedText = String(q.correctText || '').trim().toLowerCase();
      ok = answered && expectedText.length > 0 && selectedText.toLowerCase() === expectedText;
    } else if (q.type === 'multiple') {
      const positions = Array.isArray(ans?.selectedPositions)
        ? [...new Set(ans.selectedPositions.filter((p) => Number.isInteger(p) && p >= 0 && p <= maxPos))]
        : [];
      answered = positions.length > 0;
      selectedIndices = positions.map((p) => l.optionOrder[p]).sort((a, b) => a - b);
      const expected = [...new Set(q.correctIndices || [])].sort((a, b) => a - b);
      ok = answered && selectedIndices.length === expected.length && selectedIndices.every((v, idx) => v === expected[idx]);
    } else {
      const pos = ans?.selectedPosition;
      answered = Number.isInteger(pos) && pos >= 0 && pos <= maxPos;
      selected = answered ? l.optionOrder[pos] : null;
      ok = answered && selected === q.correctIndex;
    }

    if (answered) attempted += 1;
    if (ok) {
      correct += 1;
      rawScore += qMarks;
    } else if (answered && qNeg > 0) {
      rawScore -= qNeg;
    }
    graded.push({ question: q._id, selected, selectedIndices, selectedText, correct: ok });
  }
  const total = graded.length;
  const clampedRaw = Math.max(0, rawScore);
  const maxMarks = quiz.kind === 'video' ? total : quiz.maxMarks;
  const marks = quiz.kind === 'video' ? correct : (rawTotal > 0 ? round((clampedRaw / rawTotal) * quiz.maxMarks, 2) : 0);
  const passed = quiz.kind === 'video' ? correct >= videoQuizPassMarks(quiz) : marks >= quiz.passMarks;
  const percentage = pct(marks, maxMarks);
  const submittedAt = new Date();
  // AUDIT FIX: Atomically transition in_progress -> submitted to prevent concurrent double-submit races
  const updated = await QuizAttempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress' },
    {
      $set: {
        answers: graded,
        attempted,
        correct,
        incorrect: attempted - correct,
        totalQuestions: total,
        maxMarks,
        marks,
        passed,
        percentage,
        status: 'submitted',
        submittedAt,
      },
    },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'This attempt was already submitted');
  Object.assign(attempt, {
    answers: updated.answers, attempted, correct, incorrect: updated.incorrect, totalQuestions: total,
    maxMarks, marks, passed, percentage, status: 'submitted', submittedAt,
  });
  return updated;
}

export function attemptResult(quiz, attempt) {
  return {
    attemptId: attempt._id, quizId: quiz._id, title: quiz.title, kind: quiz.kind, attemptNo: attempt.attemptNo,
    total: attempt.totalQuestions, attempted: attempt.attempted, correct: attempt.correct, incorrect: attempt.incorrect,
    marks: attempt.marks, maxMarks: attempt.maxMarks, percentage: attempt.percentage, passed: attempt.passed, submittedAt: attempt.submittedAt,
    review: attempt.layout.map((l) => {
      const q = quiz.questions.id(l.question);
      // AUDIT FIX: Skip deleted/missing questions instead of throwing TypeError
      if (!q) return null;
      const a = attempt.answers.find((x) => String(x.question) === String(q._id));
      return {
        questionId: q._id,
        type: q.type || 'single',
        text: q.text,
        options: l.optionOrder.map((i) => q.options[i]),
        selectedPosition: a?.selected == null ? null : l.optionOrder.indexOf(a.selected),
        selectedPositions: Array.isArray(a?.selectedIndices) ? a.selectedIndices.map((i) => l.optionOrder.indexOf(i)).filter((i) => i >= 0) : [],
        selectedText: a?.selectedText || '',
        correctPosition: l.optionOrder.indexOf(q.correctIndex),
        correctPositions: Array.isArray(q.correctIndices) ? q.correctIndices.map((i) => l.optionOrder.indexOf(i)).filter((i) => i >= 0) : [],
        correctText: q.correctText || '',
        isCorrect: Boolean(a?.correct), explanation: q.explanation,
      };
    }).filter(Boolean),
  };
}

export async function submitAttempt(student, attemptId, answers) {
  const attempt = await QuizAttempt.findById(attemptId);
  if (!attempt || String(attempt.student) !== String(student._id)) throw new ApiError(404, 'Attempt not found');
  if (attempt.status === 'submitted') throw new ApiError(409, 'This attempt was already submitted');
  const quiz = await Quiz.findById(attempt.quiz);
  if (!quiz || quiz.status !== 'published') throw new ApiError(404, 'Quiz not available');
  if ((attempt.quizVersion || 1) < (quiz.version || 1)) {
    throw new ApiError(409, 'This quiz was updated by your trainer. Please start a fresh attempt.');
  }
  // AUDIT FIX: Re-verify enrollment, assignment targeting, and maxAttempts at submission time
  await assertStudentHasCourse(student._id, quiz.course);
  if (quiz.targetType === 'students' && !quiz.assignedStudents?.some((s) => String(s) === String(student._id))) {
    throw new ApiError(403, 'This quiz is not assigned to you');
  }
  if (quiz.maxAttempts) {
    const submittedCount = await QuizAttempt.countDocuments({ quiz: quiz._id, student: student._id, status: 'submitted' });
    if (submittedCount >= quiz.maxAttempts) throw new ApiError(403, 'No attempts left for this quiz');
  }
  if (quiz.kind === 'video') {
    const ids = new Set(answers.filter((a) => Number.isInteger(a.selectedPosition)).map((a) => String(a.questionId)));
    if (attempt.layout.some((l) => !ids.has(String(l.question)))) throw new ApiError(400, 'Answer all questions before submitting');
    await assertStudentCanUseVideo(student._id, quiz.video); // re-check lock at submission time
  }
  await gradeAttempt(quiz, attempt, answers);

  let unlockedNext = null;
  if (quiz.kind === 'video') {
    const p = await VideoProgress.findOne({ student: student._id, video: quiz.video });
    if (p) {
      p.bestScore = Math.max(p.bestScore, attempt.marks);
      if (attempt.passed) {
        p.passed = true;
        p.passedAt = p.passedAt || new Date();
        p.passedQuizVersion = quiz.version || 1;
      }
      await p.save();
    }
    if (attempt.passed) {
      const state = await studentCourseState(student._id, quiz.course);
      const idx = state.videos.findIndex((v) => String(v._id) === String(quiz.video));
      unlockedNext = state.videos[idx + 1] ? { _id: state.videos[idx + 1]._id, title: state.videos[idx + 1].title } : null;

      // Auto-create a pending certificate eligibility record when the student completes all course videos & quizzes
      if (state.totalVideos > 0 && state.completedVideos === state.totalVideos) {
        const existingCert = await Certificate.findOne({ student: student._id, course: quiz.course }).select('_id');
        if (!existingCert) {
          const crs = await Course.findById(quiz.course).select('title trainer').lean();
          await Certificate.create({
            student: student._id,
            course: quiz.course,
            trainer: crs?.trainer || null,
            studentName: student.name || '',
            courseName: crs?.title || '',
            completionDate: new Date(),
            number: `ECO-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            status: 'pending',
          }).catch(() => {});
          emitToAdmins('certificate:eligible', { studentId: String(student._id), courseId: String(quiz.course) });
        }
      }
    }
  }
  const payload = { studentId: String(student._id), quizId: String(quiz._id), kind: quiz.kind, passed: attempt.passed, marks: attempt.marks, maxMarks: attempt.maxMarks, courseId: String(quiz.course) };
  emitToUser(quiz.trainer, 'quiz:submitted', { ...payload, studentName: student.name });
  emitToAdmins('quiz:submitted', { ...payload, studentName: student.name });
  emitToAdmins('admin:stats_updated', { type: 'quiz_submitted' });
  emitToUser(student._id, 'progress:update', { ...payload, unlockedNext });
  emitToUser(student._id, 'quiz:submitted', payload);
  await notifyUsers([quiz.trainer], { title: `${student.name} submitted "${quiz.title}"`, body: `Score ${attempt.marks}/${attempt.maxMarks} – ${attempt.passed ? 'passed' : 'not passed'}`, type: 'quiz_submission', link: '/trainer/results' });
  await logActivity(student, 'quiz_submit', { entity: 'quiz', entityId: quiz._id, detail: `${quiz.title}: ${attempt.marks}/${attempt.maxMarks}` });
  return { result: attemptResult(quiz, attempt), unlockedNext, passed: attempt.passed };
}

/* ------------------------------------------------------------------ aggregates used by dashboards */

export async function courseProgressForStudent(studentId, course) {
  const state = await studentCourseState(studentId, course._id);
  const attempts = await QuizAttempt.find({ student: studentId, course: course._id, status: 'submitted' }).select('kind marks maxMarks passed percentage').lean();
  const avg = attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0;
  return {
    courseId: course._id, title: course.title,
    totalVideos: state.totalVideos, completedVideos: state.completedVideos,
    totalChapters: state.totalChapters, completedChapters: state.completedChapters,
    progressPct: state.progressPct, quizAverage: avg, attempts: attempts.length,
    status: state.totalVideos && state.completedVideos === state.totalVideos ? 'completed' : state.completedVideos ? 'in_progress' : 'not_started',
  };
}

export async function overviewForStudent(studentId, courses) {
  return Promise.all(courses.map((c) => courseProgressForStudent(studentId, c)));
}
export { Course };
