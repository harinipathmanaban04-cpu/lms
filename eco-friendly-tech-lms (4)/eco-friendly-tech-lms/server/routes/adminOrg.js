import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Team, Course } from '../models/Course.js';
import { Video, Quiz, QuizAttempt } from '../models/Learning.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadImage, cleanup } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId, uniqIds, pct, round, escapeRegex } from '../utils/http.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUsers } from '../services/realtime.js';
import { persistPublicImage } from '../services/storage.js';
import { studentMetrics, studentDetail } from '../services/metrics.js';
import { isOnline } from '../sockets/index.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

/* ------------------------------------------------------------------ teams */

const teamBody = z.object({
  name: z.string().trim().min(2, 'Team name is too short').max(120),
  trainerId: z.string(),
  studentIds: z.array(z.string()).default([]),
});

async function validateMembers(trainerId, studentIds, ignoreTeamId = null) {
  const trainer = await User.findById(mustId(trainerId, 'trainer'));
  if (!trainer || trainer.role !== 'trainer') throw new ApiError(400, 'Select a valid trainer');
  if (trainer.status !== 'active') throw new ApiError(400, 'The selected trainer is inactive');
  const ids = uniqIds(studentIds);
  if (ids.length !== studentIds.length) throw new ApiError(400, 'A student was selected more than once');
  ids.forEach((i) => mustId(i, 'student'));
  if (ids.includes(String(trainerId))) throw new ApiError(400, 'A trainer cannot be assigned as a student in the same team');
  const students = await User.find({ _id: { $in: ids }, role: 'student' });
  if (students.length !== ids.length) throw new ApiError(400, 'One or more selected students are invalid');
  const inactive = students.filter((s) => s.status !== 'active');
  if (inactive.length) throw new ApiError(400, `Inactive student(s) cannot be assigned: ${inactive.map((s) => s.name).join(', ')}`);
  const clash = await Team.find({ students: { $in: ids }, ...(ignoreTeamId ? { _id: { $ne: ignoreTeamId } } : {}) }).select('name students');
  if (clash.length) {
    const taken = students.filter((s) => clash.some((t) => t.students.some((x) => String(x) === String(s._id))));
    throw new ApiError(409, `Already assigned to another team: ${taken.map((s) => s.name).join(', ')}`);
  }
  return { trainer, ids };
}

async function announceTeamDelta(admin, team, trainer, addedIds, removedIds) {
  if (addedIds.length) {
    const students = await User.find({ _id: { $in: addedIds } }).select('name email phone');
    await notifyUsers([trainer._id], { title: 'New students assigned', body: students.map((s) => `${s.name} (${s.email})`).join(', '), type: 'assignment', link: '/trainer/students', sender: admin._id });
    await notifyUsers(addedIds, { title: 'You have been assigned a trainer', body: `Your trainer is ${trainer.name} (team ${team.name}).`, type: 'assignment', link: '/student/courses', sender: admin._id });
  }
  if (removedIds.length) await notifyUsers(removedIds, { title: 'Team assignment changed', body: `You are no longer part of team ${team.name}.`, type: 'assignment', sender: admin._id });
  emitToUsers([trainer._id, ...addedIds, ...removedIds], 'assignment:changed', { type: 'team', teamId: String(team._id) });
}

const populateTeam = (q) => q.populate('trainer', 'name email phone avatar status').populate('students', 'name email phone avatar status');

router.get('/teams', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.q) filter.name = new RegExp(escapeRegex(req.query.q), 'i');
  if (req.query.trainer) filter.trainer = mustId(req.query.trainer);
  const teams = await populateTeam(Team.find(filter).sort({ createdAt: -1 })).lean();
  const courses = await Course.find({ trainer: { $in: teams.map((t) => t.trainer?._id).filter(Boolean) } }).select('title trainer').lean();
  res.json({ items: teams.map((t) => ({ ...t, courses: courses.filter((c) => String(c.trainer) === String(t.trainer?._id)).map((c) => ({ _id: c._id, title: c.title })) })) });
}));

router.post('/teams', validate(teamBody), asyncHandler(async (req, res) => {
  const { trainer, ids } = await validateMembers(req.body.trainerId, req.body.studentIds);
  const team = await Team.create({ name: req.body.name, trainer: trainer._id, students: ids, createdBy: req.user._id });
  await announceTeamDelta(req.user, team, trainer, ids, []);
  await logActivity(req.user, 'team_create', { entity: 'team', entityId: team._id, detail: `${team.name} (${ids.length} students)` });
  res.status(201).json({ team: await populateTeam(Team.findById(team._id)) });
}));

router.patch('/teams/:id', validate(teamBody.partial()), asyncHandler(async (req, res) => {
  const team = await Team.findById(mustId(req.params.id));
  if (!team) throw new ApiError(404, 'Team not found');
  const trainerId = req.body.trainerId || String(team.trainer);
  const studentIds = req.body.studentIds ? req.body.studentIds : team.students.map(String);
  const { trainer, ids } = await validateMembers(trainerId, studentIds, team._id);
  const before = team.students.map(String);
  const oldTrainer = String(team.trainer);
  if (req.body.name) team.name = req.body.name;
  team.trainer = trainer._id;
  team.students = ids;
  await team.save();
  const added = ids.filter((i) => !before.includes(i));
  const removed = before.filter((i) => !ids.includes(i));
  await announceTeamDelta(req.user, team, trainer, added, removed);
  if (oldTrainer !== String(trainer._id)) {
    await notifyUsers([oldTrainer], { title: 'Team reassigned', body: `Team ${team.name} is no longer yours.`, type: 'assignment', sender: req.user._id });
    emitToUsers([oldTrainer, ...before], 'assignment:changed', { type: 'trainer_changed', teamId: String(team._id) });
  }
  await logActivity(req.user, 'team_update', { entity: 'team', entityId: team._id, detail: team.name });
  res.json({ team: await populateTeam(Team.findById(team._id)) });
}));

router.delete('/teams/:id', asyncHandler(async (req, res) => {
  const team = await Team.findById(mustId(req.params.id));
  if (!team) throw new ApiError(404, 'Team not found');
  const ids = team.students.map(String);
  await team.deleteOne();
  await notifyUsers([team.trainer, ...ids], { title: 'Team removed', body: `Team ${team.name} was removed by the administrator.`, type: 'assignment', sender: req.user._id });
  emitToUsers([team.trainer, ...ids], 'assignment:changed', { type: 'team_deleted', teamId: String(team._id) });
  await logActivity(req.user, 'team_delete', { entity: 'team', entityId: team._id, detail: team.name });
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ courses */

const courseBody = z.object({
  title: z.string().trim().min(2, 'Title is too short').max(160),
  code: z.string().trim().max(20).optional().default(''),
  description: z.string().trim().max(4000).optional().default(''),
  trainerId: z.string().nullable().optional(),
});

async function applyTrainer(admin, course, trainerId) {
  if (trainerId === undefined) return;
  const prev = course.trainer ? String(course.trainer) : null;
  if (!trainerId) { course.trainer = null; }
  else {
    const t = await User.findById(mustId(trainerId, 'trainer'));
    if (!t || t.role !== 'trainer') throw new ApiError(400, 'Select a valid trainer');
    if (t.status !== 'active') throw new ApiError(400, 'The selected trainer is inactive');
    course.trainer = t._id;
  }
  const now = course.trainer ? String(course.trainer) : null;
  if (prev === now) return;
  course.$locals = { trainerChanged: { prev, now } };
}

async function announceCourse(admin, course) {
  const ch = course.$locals?.trainerChanged;
  if (!ch) return;
  const stuIds = ch.now ? (await Team.find({ trainer: ch.now }).select('students')).flatMap((t) => t.students.map(String)) : [];
  if (ch.now) {
    await notifyUsers([ch.now], { title: 'New course assigned', body: course.title, type: 'course_assignment', link: '/trainer/courses', sender: admin._id });
    await notifyUsers(stuIds, { title: 'New course available', body: course.title, type: 'course_update', link: '/student/courses', sender: admin._id });
  }
  if (ch.prev) {
    // AUDIT FIX: Notify previous trainer's students on course reassignment/removal so their portals sync live
    const prevStuIds = (await Team.find({ trainer: ch.prev }).select('students')).flatMap((t) => t.students.map(String));
    emitToUsers([ch.prev, ...prevStuIds], 'assignment:changed', { type: 'course_removed', courseId: String(course._id) });
  }
  if (ch.now) emitToUsers([ch.now, ...stuIds], 'assignment:changed', { type: 'course', courseId: String(course._id) });
}

router.get('/courses', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  if (req.query.trainer) filter.trainer = mustId(req.query.trainer);
  const courses = await Course.find(filter).populate('trainer', 'name email avatar').sort({ createdAt: -1 }).lean();
  const vids = await Video.aggregate([{ $group: { _id: '$course', total: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ['$status', 'published'] }, 1, 0] } } } }]);
  const teams = await Team.find().select('trainer students').lean();
  res.json({ items: courses.map((c) => {
    const v = vids.find((x) => String(x._id) === String(c._id));
    const students = c.trainer ? teams.filter((t) => String(t.trainer) === String(c.trainer._id)).reduce((s, t) => s + t.students.length, 0) : 0;
    return { ...c, videoCount: v?.total || 0, publishedVideos: v?.published || 0, studentCount: students };
  }) });
}));

router.post('/courses', validate(courseBody), asyncHandler(async (req, res) => {
  const { trainerId, ...rest } = req.body;
  const course = new Course(rest);
  await applyTrainer(req.user, course, trainerId);
  await course.save();
  await announceCourse(req.user, course);
  await logActivity(req.user, 'course_create', { entity: 'course', entityId: course._id, detail: course.title });
  res.status(201).json({ course: await course.populate('trainer', 'name email avatar') });
}));

router.patch('/courses/:id', validate(courseBody.partial().extend({ status: z.enum(['active', 'archived']).optional() })), asyncHandler(async (req, res) => {
  const course = await Course.findById(mustId(req.params.id));
  if (!course) throw new ApiError(404, 'Course not found');
  const { trainerId, ...rest } = req.body;
  Object.assign(course, rest);
  await applyTrainer(req.user, course, trainerId);
  await course.save();
  await announceCourse(req.user, course);
  await logActivity(req.user, trainerId !== undefined ? 'course_assign' : 'course_update', { entity: 'course', entityId: course._id, detail: course.title });
  res.json({ course: await course.populate('trainer', 'name email avatar') });
}));

router.post('/courses/:id/image', (req, res, next) => uploadImage(req, res, next), asyncHandler(async (req, res) => {
  const course = await Course.findById(mustId(req.params.id));
  if (!course) { await cleanup(req.file); throw new ApiError(404, 'Course not found'); }
  if (!req.file) throw new ApiError(400, 'Choose an image');
  course.image = await persistPublicImage(req.file);
  await course.save();
  res.json({ course });
}));

router.delete('/courses/:id', asyncHandler(async (req, res) => {
  const course = await Course.findById(mustId(req.params.id));
  if (!course) throw new ApiError(404, 'Course not found');
  if (await Video.exists({ course: course._id })) throw new ApiError(409, 'This course has videos. Archive it instead of deleting it.');
  await course.deleteOne();
  await logActivity(req.user, 'course_delete', { entity: 'course', entityId: course._id, detail: course.title });
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ trainers */

router.get('/trainers', asyncHandler(async (req, res) => {
  const filter = { role: 'trainer' };
  // AUDIT FIX: Validate status query param to prevent MongoDB operator injection
  if (['active', 'inactive'].includes(req.query.status)) filter.status = String(req.query.status);
  if (req.query.q) { const rx = new RegExp(escapeRegex(req.query.q), 'i'); filter.$or = [{ name: rx }, { email: rx }]; }
  const trainers = await User.find(filter).sort({ name: 1 });
  const ids = trainers.map((t) => t._id);
  const [courses, teams, videos] = await Promise.all([
    Course.find({ trainer: { $in: ids } }).select('title trainer').lean(),
    Team.find({ trainer: { $in: ids } }).select('trainer students').lean(),
    Video.aggregate([{ $match: { trainer: { $in: ids } } }, { $group: { _id: '$trainer', n: { $sum: 1 } } }]),
  ]);
  res.json({ items: trainers.map((t) => ({
    ...t.toJSON(), online: isOnline(t._id),
    courses: courses.filter((c) => String(c.trainer) === String(t._id)).map((c) => ({ _id: c._id, title: c.title })),
    studentCount: teams.filter((x) => String(x.trainer) === String(t._id)).reduce((s, x) => s + x.students.length, 0),
    videoCount: videos.find((v) => String(v._id) === String(t._id))?.n || 0,
  })) });
}));

router.get('/trainers/:id', asyncHandler(async (req, res) => {
  const trainer = await User.findById(mustId(req.params.id));
  if (!trainer || trainer.role !== 'trainer') throw new ApiError(404, 'Trainer not found');
  const [courses, teams, videos] = await Promise.all([
    Course.find({ trainer: trainer._id }).lean(),
    Team.find({ trainer: trainer._id }).populate('students', 'name email avatar status').lean(),
    Video.find({ trainer: trainer._id }).populate('course', 'title').sort({ createdAt: -1 }).select('-file.key -file.url -transcript').lean(),
  ]);
  // AUDIT FIX: Filter null entries in case a referenced student document was removed
  const students = teams.flatMap((t) => (t.students || []).filter(Boolean).map((s) => ({ ...s, team: t.name })));
  const metrics = await studentMetrics(students.map((s) => s._id));
  const attempts = await QuizAttempt.find({ course: { $in: courses.map((c) => c._id) }, status: 'submitted' }).select('kind passed percentage').lean();
  res.json({
    trainer: { ...trainer.toJSON(), online: isOnline(trainer._id) }, courses, teams: teams.map((t) => ({ _id: t._id, name: t.name, studentCount: t.students.length })),
    students: students.map((s) => ({ ...s, ...metrics.get(String(s._id))?.overall })),
    videos,
    quizPerformance: {
      attempts: attempts.length, passRate: pct(attempts.filter((a) => a.passed).length, attempts.length),
      averagePct: attempts.length ? round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0,
      video: attempts.filter((a) => a.kind === 'video').length, weekly: attempts.filter((a) => a.kind === 'weekly').length,
    },
  });
}));

router.get('/students/:id/progress', asyncHandler(async (req, res) => {
  const student = await User.findById(mustId(req.params.id));
  if (!student || student.role !== 'student') throw new ApiError(404, 'Student not found');
  res.json({ student, progress: await studentDetail(student._id) });
}));

export default router;
