import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { LiveClass, Attendance } from '../models/Comms.js';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId } from '../utils/http.js';
import { istDateRange } from '../utils/datetime.js';
import { assertTrainerOwnsCourse, courseIdsOfStudent, studentIdsOfCourse, assertStudentHasCourse } from '../services/access.js';
import { attendanceView, joinClass, leaveClass, heartbeatClass, classWindowOpen, getStudentAttendances } from '../services/attendance.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUsers, emitToAdmins } from '../services/realtime.js';
import { config } from '../config/env.js';
import { jaasEnabled, jaasMeetingUrl, jaasRoomName, jaasScriptUrl, signJaasJwt } from '../services/jaas.js';

const router = Router();
router.use(authenticate);

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
export const liveStatus = (c, now = new Date()) => (c.status === 'cancelled' ? 'cancelled' : now > c.endsAt ? 'completed' : now >= c.startsAt || c.status === 'live' ? 'live' : 'scheduled');
const view = (c, extra = {}) => {
  const o = c.toObject ? c.toObject() : { ...c };
  if (jaasEnabled() && o.roomName && (!o.meetingLink || o.meetingLink.includes('meet.jit.si'))) {
    o.meetingLink = jaasMeetingUrl(o.roomName);
  }
  return { ...o, status: liveStatus(o), canJoin: o.status !== 'cancelled' && classWindowOpen(o), ...extra };
};

const body = z.object({
  courseId: z.string(),
  title: z.string().trim().min(2, 'Class title is required').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  startsAt: z.coerce.date(),
  durationMin: z.coerce.number().int().min(10, 'Minimum 10 minutes').max(480),
  meetingLink: z.string().trim().url('Enter a valid meeting link').refine((u) => u.startsWith('https://'), 'Meeting link must use https').optional().or(z.literal('')),
});

async function assertNoConflict(trainerId, startsAt, endsAt, ignoreId = null) {
  const clash = await LiveClass.findOne({ trainer: trainerId, status: { $ne: 'cancelled' }, startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt }, ...(ignoreId ? { _id: { $ne: ignoreId } } : {}) }).populate('course', 'title');
  if (clash) throw new ApiError(409, `Schedule conflict with "${clash.title}" (${clash.course?.title}) at ${clash.startsAt.toISOString()}`);
}

async function fanout(c, event, extra = {}) {
  const students = await studentIdsOfCourse(c.course);
  const payload = { liveClassId: String(c._id), courseId: String(c.course), ...extra };
  emitToUsers([c.trainer, ...students], event, payload);
  emitToAdmins(event, payload);
  return students;
}

router.get('/', asyncHandler(async (req, res) => {
  const f = {};
  if (req.user.role === 'trainer') {
    const myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
    f.trainer = req.user._id;
    f.course = { $in: myCourseIds };
  } else if (req.user.role === 'student') {
    f.course = { $in: await courseIdsOfStudent(req.user._id) };
  }
  if (req.query.course) {
    const cid = mustId(req.query.course, 'course');
    if (req.user.role === 'student') {
      const allowed = f.course.$in || [];
      f.course = allowed.includes(cid) ? cid : { $in: [] };
    } else if (req.user.role === 'trainer') {
      await assertTrainerOwnsCourse(req.user._id, cid);
      f.course = cid;
    } else {
      f.course = cid;
    }
  }
  if (req.user.role === 'admin' && req.query.trainer) f.trainer = mustId(req.query.trainer);
  if (req.query.from || req.query.to) Object.assign(f, istDateRange(req.query, 'startsAt'));
  const items = await LiveClass.find(f).populate('course', 'title').populate('trainer', 'name avatar').sort({ startsAt: req.query.order === 'desc' ? -1 : 1 }).limit(500).lean();
  let out = items.map((c) => view(c));
  if (req.query.status) out = out.filter((c) => c.status === req.query.status);
  if (req.user.role === 'student') {
    const attMap = await getStudentAttendances(req.user._id, items);
    out = out.map((c) => {
      const a = attMap.get(String(c._id));
      return { ...c, myAttendance: a || null };
    });
  }
  res.json({ items: out, jitsiDomain: config.jaas.domain });
}));

router.post('/', requireRole('trainer'), validate(body), asyncHandler(async (req, res) => {
  const b = req.body;
  const course = await assertTrainerOwnsCourse(req.user._id, mustId(b.courseId, 'course'));
  if (b.startsAt < new Date(Date.now() - 5 * 60000)) throw new ApiError(400, 'Choose a start time in the future');
  const endsAt = new Date(b.startsAt.getTime() + b.durationMin * 60000);
  await assertNoConflict(req.user._id, b.startsAt, endsAt);
  const roomName = `lms-${slug(course.title)}-${crypto.randomBytes(5).toString('hex')}`;
  const defaultLink = jaasEnabled() ? jaasMeetingUrl(roomName) : `https://${config.jaas.domain}/${roomName}`;
  const c = await LiveClass.create({ course: course._id, trainer: req.user._id, title: b.title, description: b.description, startsAt: b.startsAt, endsAt, roomName, meetingLink: b.meetingLink || defaultLink });
  const students = await fanout(c, 'liveclass:changed', { type: 'created' });
  await notifyUsers(students, { title: 'Live class scheduled', body: `${c.title} – ${course.title} – ${c.startsAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, type: 'live_class', link: '/student/live', sender: req.user._id });
  await logActivity(req.user, 'live_schedule', { entity: 'liveClass', entityId: c._id, detail: `${c.title} (${course.title})` });
  res.status(201).json({ liveClass: view(c) });
}));

async function manageable(req) {
  const c = await LiveClass.findById(mustId(req.params.id));
  if (!c) throw new ApiError(404, 'Live class not found');
  if (req.user.role === 'trainer') {
    if (String(c.trainer) !== String(req.user._id)) throw new ApiError(403, 'This class belongs to another trainer');
    await assertTrainerOwnsCourse(req.user._id, c.course);
  }
  if (req.user.role === 'student') throw new ApiError(403, 'Forbidden');
  return c;
}

router.patch('/:id', requireRole('trainer', 'admin'), validate(body.partial().omit({ courseId: true })), asyncHandler(async (req, res) => {
  const c = await manageable(req);
  if (c.status === 'cancelled') throw new ApiError(409, 'A cancelled class cannot be edited');
  const b = req.body;
  const startsAt = b.startsAt || c.startsAt;
  const endsAt = b.durationMin ? new Date(startsAt.getTime() + b.durationMin * 60000) : b.startsAt ? new Date(startsAt.getTime() + (c.endsAt - c.startsAt)) : c.endsAt;
  await assertNoConflict(c.trainer, startsAt, endsAt, c._id);
  Object.assign(c, { ...(b.title && { title: b.title }), ...(b.description !== undefined && { description: b.description }), ...(b.meetingLink && { meetingLink: b.meetingLink }), startsAt, endsAt });
  await c.save();
  const students = await fanout(c, 'liveclass:changed', { type: 'updated' });
  await notifyUsers([...students, ...(req.user.role === 'admin' ? [c.trainer] : [])], { title: 'Live class updated', body: `${c.title} – ${c.startsAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, type: 'live_class', link: '/student/live', sender: req.user._id });
  await logActivity(req.user, 'live_update', { entity: 'liveClass', entityId: c._id, detail: c.title });
  res.json({ liveClass: view(c) });
}));

router.post('/:id/cancel', requireRole('trainer', 'admin'), asyncHandler(async (req, res) => {
  const c = await manageable(req);
  c.status = 'cancelled';
  await c.save();
  const students = await fanout(c, 'liveclass:changed', { type: 'cancelled' });
  await notifyUsers([...students, ...(req.user.role === 'admin' ? [c.trainer] : [])], { title: 'Live class cancelled', body: c.title, type: 'live_class', link: '/student/live', sender: req.user._id });
  await logActivity(req.user, 'live_cancel', { entity: 'liveClass', entityId: c._id, detail: c.title });
  res.json({ liveClass: view(c) });
}));

router.post('/:id/start', requireRole('trainer'), asyncHandler(async (req, res) => {
  const c = await manageable(req);
  if (c.status === 'cancelled') throw new ApiError(409, 'This class was cancelled');
  c.status = 'live';
  await c.save();
  await fanout(c, 'liveclass:changed', { type: 'started' });
  res.json({ liveClass: view(c), jitsiDomain: config.jaas.domain });
}));

router.post('/:id/token', requireRole('trainer', 'student', 'admin'), asyncHandler(async (req, res) => {
  const c = await LiveClass.findById(mustId(req.params.id));
  if (!c) throw new ApiError(404, 'Live class not found');
  if (c.status === 'cancelled') throw new ApiError(409, 'This class was cancelled');

  if (req.user.role === 'student') {
    await assertStudentHasCourse(req.user._id, c.course);
    if (!classWindowOpen(c)) {
      throw new ApiError(403, 'This class is not open for joining right now');
    }
  } else if (req.user.role === 'trainer') {
    if (String(c.trainer) !== String(req.user._id)) {
      throw new ApiError(403, 'This class belongs to another trainer');
    }
    await assertTrainerOwnsCourse(req.user._id, c.course);
  }

  const isModerator = req.user.role === 'trainer' || req.user.role === 'admin';
  const jwt = signJaasJwt({
    user: req.user,
    roomName: c.roomName,
    isModerator,
  });

  res.json({
    domain: config.jaas.domain,
    roomName: jaasRoomName(c.roomName),
    scriptUrl: jaasScriptUrl(),
    jwt,
    role: isModerator ? 'moderator' : 'participant',
    meetingUrl: jaasMeetingUrl(c.roomName),
  });
}));

router.get('/:id/attendance', requireRole('trainer', 'admin'), asyncHandler(async (req, res) => {
  const c = await manageable(req);
  res.json({ liveClass: view(await c.populate('course', 'title')), rows: await attendanceView(c._id) });
}));

// REST equivalents of the socket events (the UI uses sockets; REST works as a fallback and is what sendBeacon/keepalive fetch uses on page close).
router.post('/:id/join', requireRole('student'), asyncHandler(async (req, res) => res.json(await joinClass(req.user, mustId(req.params.id)))));
router.post('/:id/heartbeat', requireRole('student'), asyncHandler(async (req, res) => res.json(await heartbeatClass(req.user, mustId(req.params.id)))));
router.post('/:id/leave', requireRole('student'), asyncHandler(async (req, res) => res.json(await leaveClass(req.user, mustId(req.params.id)))));
router.get('/:id', asyncHandler(async (req, res) => {
  const c = await LiveClass.findById(mustId(req.params.id)).populate('course', 'title').populate('trainer', 'name');
  if (!c) throw new ApiError(404, 'Live class not found');
  if (req.user.role === 'student') await assertStudentHasCourse(req.user._id, c.course._id);
  if (req.user.role === 'trainer') {
    if (String(c.trainer._id) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertTrainerOwnsCourse(req.user._id, c.course._id);
  }
  res.json({ liveClass: view(c), jitsiDomain: config.jaas.domain });
}));

router.post('/:id/token', requireRole('trainer', 'student', 'admin'), asyncHandler(async (req, res) => {
  const c = await LiveClass.findById(mustId(req.params.id));
  if (!c) throw new ApiError(404, 'Live class not found');
  if (c.status === 'cancelled') throw new ApiError(409, 'This class was cancelled');

  if (req.user.role === 'student') {
    await assertStudentHasCourse(req.user._id, c.course);
    if (!classWindowOpen(c)) {
      throw new ApiError(403, 'This class is not open for joining right now');
    }
  } else if (req.user.role === 'trainer') {
    if (String(c.trainer) !== String(req.user._id)) {
      throw new ApiError(403, 'This class belongs to another trainer');
    }
    await assertTrainerOwnsCourse(req.user._id, c.course);
  }

  const isModerator = req.user.role === 'trainer' || req.user.role === 'admin';
  const jwt = signJaasJwt({
    user: req.user,
    roomName: c.roomName,
    isModerator,
  });

  res.json({
    domain: config.jaas.domain,
    roomName: jaasRoomName(c.roomName),
    scriptUrl: jaasScriptUrl(),
    jwt,
    role: isModerator ? 'moderator' : 'participant',
    meetingUrl: jaasMeetingUrl(c.roomName),
  });
}));

export default router;
