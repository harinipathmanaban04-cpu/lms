import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { LiveClass } from '../models/Comms.js';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, isId } from '../utils/http.js';
import { istDateRange } from '../utils/datetime.js';
import {
  assertTrainerOwnsCourse,
  courseIdsOfStudent,
  trainerStudentsForCourse,
  studentLiveClassFilter,
  assertStudentCanAccessLiveClass,
  effectiveClassStudentIds,
} from '../services/access.js';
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
const view = (c, extra = {}, { hideSelectedStudents = false } = {}) => {
  const o = c.toObject ? c.toObject() : { ...c };
  if (jaasEnabled() && o.roomName && (!o.meetingLink || o.meetingLink.includes('meet.jit.si'))) {
    o.meetingLink = jaasMeetingUrl(o.roomName);
  }
  if (hideSelectedStudents) {
    delete o.selectedStudents;
  }
  return { ...o, status: liveStatus(o), canJoin: o.status !== 'cancelled' && classWindowOpen(o), ...extra };
};

const meetingSettingsSchema = z.object({
  startWithAudioMuted: z.boolean().optional().default(false),
  startWithVideoMuted: z.boolean().optional().default(false),
  prejoinPageEnabled: z.boolean().optional().default(false),
}).optional();

const recurrenceSchema = z.object({
  enabled: z.boolean().optional().default(false),
  frequency: z.enum(['none', 'daily', 'weekly']).optional().default('none'),
  count: z.coerce.number().int().min(1).max(12).optional().default(1),
}).optional();

const createBody = z.object({
  courseId: z.string(),
  title: z.string().trim().min(2, 'Class title is required').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  startsAt: z.coerce.date(),
  durationMin: z.coerce.number().int().min(10, 'Minimum 10 minutes').max(480),
  meetingLink: z.string().trim().url('Enter a valid meeting link').refine((u) => u.startsWith('https://'), 'Meeting link must use https').optional().or(z.literal('')),
  selectedStudents: z.array(z.string()).min(1, 'Select at least one student'),
  meetingSettings: meetingSettingsSchema,
  recurrence: recurrenceSchema,
});

const patchBody = z.object({
  title: z.string().trim().min(2, 'Class title is required').max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  startsAt: z.coerce.date().optional(),
  durationMin: z.coerce.number().int().min(10, 'Minimum 10 minutes').max(480).optional(),
  meetingLink: z.string().trim().url('Enter a valid meeting link').refine((u) => u.startsWith('https://'), 'Meeting link must use https').optional().or(z.literal('')),
  selectedStudents: z.array(z.string()).min(1, 'Select at least one student').optional(),
  meetingSettings: meetingSettingsSchema,
  editScope: z.enum(['single', 'series']).optional().default('single'),
});

async function validateSelectedStudents(trainerId, courseId, rawIds) {
  const uniqueRaw = [...new Set((rawIds || []).map(String).filter(Boolean))];
  if (!uniqueRaw.length) {
    throw new ApiError(400, 'Select at least one student for this live class');
  }
  for (const id of uniqueRaw) {
    if (!isId(id)) throw new ApiError(400, 'Invalid student ID in selection');
  }
  const eligible = await trainerStudentsForCourse(trainerId, courseId);
  const eligibleSet = new Set(eligible.map((s) => String(s._id)));
  const unauthorized = uniqueRaw.filter((id) => !eligibleSet.has(id));
  if (unauthorized.length) {
    throw new ApiError(403, 'One or more selected students are not assigned to you for this course');
  }
  return uniqueRaw;
}

function formatIstRange(startsAt, endsAt) {
  const dateStr = startsAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
  const startStr = startsAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const endStr = endsAt.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  return `${dateStr} · ${startStr} – ${endStr} IST`;
}

async function assertNoConflict(trainerId, startsAt, endsAt, ignoreId = null) {
  const clash = await LiveClass.findOne({ trainer: trainerId, status: { $ne: 'cancelled' }, startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt }, ...(ignoreId ? { _id: { $ne: ignoreId } } : {}) }).populate('course', 'title');
  if (clash) throw new ApiError(409, `Schedule conflict with "${clash.title}" (${clash.course?.title}) at ${clash.startsAt.toISOString()}`);
}

async function fanout(c, event, extra = {}, explicitStudents = null) {
  const students = explicitStudents || await effectiveClassStudentIds(c);
  const payload = { liveClassId: String(c._id), courseId: String(c.course?._id || c.course), ...extra };
  emitToUsers([c.trainer?._id || c.trainer, ...students], event, payload);
  emitToAdmins(event, payload);
  return students;
}

router.get('/trainer-students', requireRole('trainer'), asyncHandler(async (req, res) => {
  const courseId = mustId(req.query.courseId, 'course');
  const items = await trainerStudentsForCourse(req.user._id, courseId);
  res.json({ items });
}));

router.get('/', asyncHandler(async (req, res) => {
  const f = {};
  if (req.user.role === 'trainer') {
    const myCourseIds = (await Course.find(courseQueryForTrainer(req.user._id)).select('_id').lean()).map((c) => c._id);
    f.trainer = req.user._id;
    f.course = { $in: myCourseIds };
  } else if (req.user.role === 'student') {
    f.course = { $in: await courseIdsOfStudent(req.user._id) };
    Object.assign(f, studentLiveClassFilter(req.user._id));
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
  let q = LiveClass.find(f).populate('course', 'title').populate('trainer', 'name avatar');
  if (req.user.role !== 'student') {
    q = q.populate('selectedStudents', 'name email avatar');
  }
  const items = await q.sort({ startsAt: req.query.order === 'desc' ? -1 : 1 }).limit(500).lean();
  const hideSelectedStudents = req.user.role === 'student';
  let out = items.map((c) => view(c, {}, { hideSelectedStudents }));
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

router.post('/', requireRole('trainer'), validate(createBody), asyncHandler(async (req, res) => {
  const b = req.body;
  const course = await assertTrainerOwnsCourse(req.user._id, mustId(b.courseId, 'course'));
  if (b.startsAt < new Date(Date.now() - 5 * 60000)) throw new ApiError(400, 'Choose a start time in the future');

  const selectedStudentIds = await validateSelectedStudents(req.user._id, course._id, b.selectedStudents);

  const isRecurring = Boolean(b.recurrence?.enabled && b.recurrence.frequency && b.recurrence.frequency !== 'none' && (b.recurrence.count || 1) > 1);
  const count = isRecurring ? Math.min(12, Math.max(1, Number(b.recurrence.count) || 1)) : 1;
  const stepMs = b.recurrence?.frequency === 'weekly' ? 7 * 86400000 : 86400000;
  const seriesId = isRecurring ? crypto.randomUUID() : '';

  const slots = [];
  for (let i = 0; i < count; i++) {
    const startsAt = new Date(b.startsAt.getTime() + i * stepMs);
    const endsAt = new Date(startsAt.getTime() + b.durationMin * 60000);
    await assertNoConflict(req.user._id, startsAt, endsAt);
    slots.push({ startsAt, endsAt });
  }

  const created = [];
  for (const slot of slots) {
    const roomName = `lms-${slug(course.title)}-${crypto.randomBytes(5).toString('hex')}`;
    const defaultLink = jaasEnabled() ? jaasMeetingUrl(roomName) : `https://${config.jaas.domain}/${roomName}`;
    const c = await LiveClass.create({
      course: course._id,
      trainer: req.user._id,
      title: b.title,
      description: b.description,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      roomName,
      meetingLink: b.meetingLink || defaultLink,
      selectedStudents: selectedStudentIds,
      meetingSettings: b.meetingSettings || {},
      recurrence: {
        enabled: isRecurring,
        frequency: isRecurring ? b.recurrence.frequency : 'none',
        count,
        seriesId,
      },
    });
    created.push(c);
  }

  const first = created[0];
  await fanout(first, 'liveclass:changed', { type: 'created', count: created.length }, selectedStudentIds);
  const scheduleLabel = isRecurring
    ? `${count} ${b.recurrence.frequency} sessions starting ${formatIstRange(first.startsAt, first.endsAt)}`
    : formatIstRange(first.startsAt, first.endsAt);
  await notifyUsers(selectedStudentIds, {
    title: 'Live class scheduled',
    body: `${first.title} · ${course.title} · Trainer: ${req.user.name} · ${scheduleLabel} (Join opens 15 min before start)`,
    type: 'live_class',
    link: '/student/live',
    sender: req.user._id,
  });
  await logActivity(req.user, 'live_schedule', { entity: 'liveClass', entityId: first._id, detail: `${first.title} (${course.title}, ${selectedStudentIds.length} students)` });
  const populated = await LiveClass.findById(first._id).populate('course', 'title').populate('trainer', 'name avatar').populate('selectedStudents', 'name email avatar');
  res.status(201).json({ liveClass: view(populated || first), createdCount: created.length });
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

router.patch('/:id', requireRole('trainer', 'admin'), validate(patchBody), asyncHandler(async (req, res) => {
  const c = await manageable(req);
  if (c.status === 'cancelled') throw new ApiError(409, 'A cancelled class cannot be edited');
  const b = req.body;
  const prevStartsAt = c.startsAt;
  const prevEndsAt = c.endsAt;
  const prevTitle = c.title;
  const prevLink = c.meetingLink;
  const prevSelected = Array.isArray(c.selectedStudents) ? c.selectedStudents.map(String) : [];

  const startsAt = b.startsAt || c.startsAt;
  const endsAt = b.durationMin ? new Date(startsAt.getTime() + b.durationMin * 60000) : b.startsAt ? new Date(startsAt.getTime() + (c.endsAt - c.startsAt)) : c.endsAt;
  await assertNoConflict(c.trainer, startsAt, endsAt, c._id);

  let nextSelected = prevSelected;
  if (b.selectedStudents !== undefined) {
    nextSelected = await validateSelectedStudents(c.trainer, c.course, b.selectedStudents);
  }

  Object.assign(c, {
    ...(b.title && { title: b.title }),
    ...(b.description !== undefined && { description: b.description }),
    ...(b.meetingLink && { meetingLink: b.meetingLink }),
    ...(b.selectedStudents !== undefined && { selectedStudents: nextSelected }),
    ...(b.meetingSettings && { meetingSettings: { ...(c.meetingSettings?.toObject ? c.meetingSettings.toObject() : c.meetingSettings), ...b.meetingSettings } }),
    startsAt,
    endsAt,
  });
  await c.save();

  if (b.editScope === 'series' && c.recurrence?.seriesId) {
    const futureFilter = {
      'recurrence.seriesId': c.recurrence.seriesId,
      _id: { $ne: c._id },
      startsAt: { $gte: prevStartsAt },
      status: { $in: ['scheduled', 'live'] },
    };
    const siblings = await LiveClass.find(futureFilter);
    const deltaMs = startsAt.getTime() - prevStartsAt.getTime();
    const durationMs = endsAt.getTime() - startsAt.getTime();
    for (const sib of siblings) {
      const sibStart = new Date(sib.startsAt.getTime() + deltaMs);
      const sibEnd = new Date(sibStart.getTime() + durationMs);
      Object.assign(sib, {
        ...(b.title && { title: b.title }),
        ...(b.description !== undefined && { description: b.description }),
        ...(b.selectedStudents !== undefined && { selectedStudents: nextSelected }),
        ...(b.meetingSettings && { meetingSettings: c.meetingSettings }),
        ...(b.startsAt || b.durationMin ? { startsAt: sibStart, endsAt: sibEnd } : {}),
      });
      await sib.save();
    }
  }

  const effectiveStudents = Array.isArray(c.selectedStudents) ? c.selectedStudents.map(String) : await effectiveClassStudentIds(c);
  const prevSet = new Set(prevSelected);
  const nextSet = new Set(effectiveStudents);
  const added = effectiveStudents.filter((id) => !prevSet.has(id));
  const removed = prevSelected.filter((id) => !nextSet.has(id));
  const kept = effectiveStudents.filter((id) => prevSet.has(id));

  await fanout(c, 'liveclass:changed', { type: 'updated' }, effectiveStudents);
  if (removed.length) {
    emitToUsers(removed, 'liveclass:changed', { liveClassId: String(c._id), courseId: String(c.course), type: 'removed' });
  }

  const populated = await LiveClass.findById(c._id).populate('course', 'title').populate('trainer', 'name avatar').populate('selectedStudents', 'name email avatar');
  const courseTitle = populated?.course?.title || 'Course';
  const trainerName = populated?.trainer?.name || req.user.name;
  const timeInfo = formatIstRange(c.startsAt, c.endsAt);

  if (added.length) {
    await notifyUsers(added, {
      title: 'Live class scheduled',
      body: `${c.title} · ${courseTitle} · Trainer: ${trainerName} · ${timeInfo} (Join opens 15 min before start)`,
      type: 'live_class',
      link: '/student/live',
      sender: req.user._id,
    });
  }

  const scheduleChanged =
    c.title !== prevTitle ||
    c.startsAt.getTime() !== prevStartsAt.getTime() ||
    c.endsAt.getTime() !== prevEndsAt.getTime() ||
    c.meetingLink !== prevLink;

  if (kept.length && scheduleChanged) {
    await notifyUsers(kept, {
      title: 'Live class updated',
      body: `${c.title} · ${courseTitle} · ${timeInfo}`,
      type: 'live_class',
      link: '/student/live',
      sender: req.user._id,
    });
  }
  if (req.user.role === 'admin') {
    await notifyUsers([c.trainer], {
      title: 'Live class updated',
      body: `${c.title} · ${timeInfo}`,
      type: 'live_class',
      link: '/trainer/live',
      sender: req.user._id,
    });
  }

  await logActivity(req.user, 'live_update', { entity: 'liveClass', entityId: c._id, detail: c.title });
  res.json({ liveClass: view(populated || c) });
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
    await assertStudentCanAccessLiveClass(req.user._id, c);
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
  let q = LiveClass.findById(mustId(req.params.id)).populate('course', 'title').populate('trainer', 'name');
  if (req.user.role !== 'student') {
    q = q.populate('selectedStudents', 'name email avatar');
  }
  const c = await q;
  if (!c) throw new ApiError(404, 'Live class not found');
  if (req.user.role === 'student') await assertStudentCanAccessLiveClass(req.user._id, c);
  if (req.user.role === 'trainer') {
    if (String(c.trainer._id) !== String(req.user._id)) throw new ApiError(403, 'Forbidden');
    await assertTrainerOwnsCourse(req.user._id, c.course._id);
  }
  res.json({ liveClass: view(c, {}, { hideSelectedStudents: req.user.role === 'student' }), jitsiDomain: config.jaas.domain });
}));

export default router;
