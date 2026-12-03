import crypto from 'crypto';
import { LiveClass, Attendance } from '../models/Comms.js';
import { User } from '../models/User.js';
import { assertStudentCanAccessLiveClass, effectiveClassStudentIds } from './access.js';
import { emitToUsers, emitToAdmins } from './realtime.js';
import { logActivity } from './activity.js';
import { ApiError } from '../utils/http.js';

export const PRESENT_RATIO = 0.95;
export const JOIN_EARLY_MIN = 15;
export const HEARTBEAT_TIMEOUT_MS = process.env.NODE_ENV === 'test' ? 800 : 35000;

export const classWindowOpen = (lc, now = new Date()) => {
  if (!lc || lc.isDeleted || lc.status === 'cancelled' || lc.status === 'completed' || lc.finalizedAt) {
    return false;
  }
  const startsAt = new Date(lc.startsAt).getTime();
  const endsAt = new Date(lc.endsAt).getTime();
  const nowMs = now.getTime();
  return nowMs >= startsAt - JOIN_EARLY_MIN * 60000 && nowMs <= endsAt;
};

/**
 * Calculates actual non-overlapping attended seconds across all sessions,
 * intersected with the scheduled class window [startsAt, endsAt].
 * Early arrival is allowed and does not reduce attendance; time outside
 * [startsAt, endsAt] is never counted, and overlapping sessions are merged.
 */
export function calculateAttendedSeconds(sessions, lc, now = new Date()) {
  if (!sessions || sessions.length === 0) return 0;
  const intervals = [];
  const classStart = lc?.startsAt ? new Date(lc.startsAt).getTime() : 0;
  const classEnd = lc?.endsAt ? new Date(lc.endsAt).getTime() : Infinity;
  const nowMs = now.getTime();

  for (const s of sessions) {
    if (!s.joinedAt) continue;
    const rawStart = new Date(s.joinedAt).getTime();
    let rawEnd;
    if (s.leftAt) {
      rawEnd = new Date(s.leftAt).getTime();
    } else if (s.lastHeartbeatAt) {
      const hb = new Date(s.lastHeartbeatAt).getTime();
      if (nowMs - hb <= HEARTBEAT_TIMEOUT_MS && nowMs <= classEnd) {
        rawEnd = Math.min(nowMs, classEnd);
      } else if (classEnd - hb <= HEARTBEAT_TIMEOUT_MS && nowMs >= classEnd) {
        rawEnd = classEnd;
      } else {
        rawEnd = Math.min(hb, classEnd);
      }
    } else {
      if (nowMs - rawStart <= HEARTBEAT_TIMEOUT_MS && nowMs <= classEnd) {
        rawEnd = Math.min(nowMs, classEnd);
      } else if (classEnd - rawStart <= HEARTBEAT_TIMEOUT_MS && nowMs >= classEnd) {
        rawEnd = classEnd;
      } else {
        rawEnd = Math.min(rawStart, classEnd);
      }
    }

    const winStart = Math.max(rawStart, classStart);
    const winEnd = Math.min(rawEnd, classEnd);

    if (winEnd > winStart) {
      intervals.push([winStart, winEnd]);
    }
  }

  if (intervals.length === 0) return 0;

  intervals.sort((a, b) => a[0] - b[0]);

  const merged = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const cur = intervals[i];
    const prev = merged[merged.length - 1];
    if (cur[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      merged.push(cur);
    }
  }

  let totalMs = 0;
  for (const [st, en] of merged) {
    totalMs += (en - st);
  }
  const scheduledSec = Number.isFinite(classEnd)
    ? Math.max(1, Math.round((classEnd - classStart) / 1000))
    : Infinity;
  return Math.min(scheduledSec, Math.round(totalMs / 1000));
}

/**
 * Authoritative recomputation of duration, inClass connection state, and attendance status.
 * Once `att.finalizedAt` is set, the record is immutable and never modified.
 */
export function recompute(att, lc, now = new Date(), autoCloseStale = true, { forceCloseAt = null } = {}) {
  if (att.finalizedAt) return att;

  const nowMs = now.getTime();
  const classStart = lc?.startsAt ? new Date(lc.startsAt).getTime() : 0;
  const classEnd = lc?.endsAt ? new Date(lc.endsAt).getTime() : Infinity;
  const closeCapMs = forceCloseAt ? Math.min(new Date(forceCloseAt).getTime(), classEnd) : classEnd;

  let hasActiveOpen = false;
  for (const s of att.sessions) {
    const joinedMs = new Date(s.joinedAt).getTime();
    if (!s.leftAt) {
      const lastActive = s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).getTime() : joinedMs;
      const isRecentToNow = (nowMs - lastActive) <= HEARTBEAT_TIMEOUT_MS;
      const isBeforeClassEnd = nowMs <= classEnd && !forceCloseAt;

      if (forceCloseAt || (autoCloseStale && (!isRecentToNow || !isBeforeClassEnd))) {
        const refMs = forceCloseAt ? closeCapMs : Math.min(nowMs, classEnd);
        const recentAtRef = (refMs - lastActive) <= HEARTBEAT_TIMEOUT_MS;
        const effectiveLeave = recentAtRef ? refMs : Math.min(lastActive, refMs);
        s.leftAt = new Date(Math.max(joinedMs, effectiveLeave));
        const winStart = Math.max(joinedMs, classStart);
        const winEnd = Math.min(s.leftAt.getTime(), classEnd);
        s.durationSeconds = Math.max(0, Math.round((winEnd - winStart) / 1000));
      } else if (isRecentToNow && isBeforeClassEnd) {
        hasActiveOpen = true;
      }
    } else {
      const winStart = Math.max(joinedMs, classStart);
      const winEnd = Math.min(new Date(s.leftAt).getTime(), classEnd);
      s.durationSeconds = Math.max(0, Math.round((winEnd - winStart) / 1000));
    }
  }

  att.inClass = hasActiveOpen;
  att.totalSeconds = calculateAttendedSeconds(att.sessions, lc, now);

  const classSec = Math.max(1, Math.round((classEnd - classStart) / 1000));
  att.attendancePercentage = Math.min(100, Math.round((att.totalSeconds / classSec) * 100));
  att.status = att.totalSeconds <= 0
    ? 'absent'
    : att.totalSeconds >= classSec * PRESENT_RATIO
      ? 'present'
      : 'partial';

  att.scheduledStartAt = lc.startsAt;
  att.scheduledEndAt = lc.endsAt;
  att.joinAttempts = att.sessions.length;
  att.firstJoinedAt = att.sessions[0]?.joinedAt || null;

  if (att.inClass) {
    att.lastLeftAt = null;
  } else {
    const leftTimes = att.sessions.map((s) => (s.leftAt ? new Date(s.leftAt).getTime() : 0)).filter(Boolean);
    att.lastLeftAt = leftTimes.length ? new Date(Math.max(...leftTimes)) : null;
  }

  if (att.sessions.length > 0) {
    const last = att.sessions[att.sessions.length - 1];
    att.lastActiveAt = last.leftAt || last.lastHeartbeatAt || last.joinedAt;
  }
  return att;
}

async function broadcast(lc, att, student, kind) {
  const payload = {
    liveClassId: String(lc._id),
    studentId: String(student._id),
    studentName: student.name,
    kind,
    status: att.status,
    totalSeconds: att.totalSeconds,
    attendancePercentage: att.attendancePercentage ?? 0,
    joinAttempts: att.joinAttempts ?? (att.sessions?.length || 0),
    joinedAt: att.firstJoinedAt || att.sessions?.[0]?.joinedAt || null,
    leftAt: att.inClass ? null : (att.lastLeftAt || att.sessions?.[att.sessions.length - 1]?.leftAt || null),
    inClass: Boolean(att.inClass),
    at: new Date(),
  };
  emitToUsers([lc.trainer, student._id], 'attendance:update', payload);
  emitToAdmins('attendance:update', payload);
}

export async function joinClass(student, liveClassId, joinedAt = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc || lc.isDeleted) throw new ApiError(404, 'Live class not found');
  await assertStudentCanAccessLiveClass(student._id, lc);
  if (lc.status === 'cancelled') throw new ApiError(409, 'This class was cancelled');
  if (lc.status === 'completed' || lc.finalizedAt || joinedAt > lc.endsAt) {
    throw new ApiError(403, 'This live class has already ended');
  }
  if (!classWindowOpen(lc, joinedAt)) {
    throw new ApiError(403, 'This class is not open for joining right now');
  }

  let att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (att?.finalizedAt) {
    throw new ApiError(403, 'Attendance for this class has already been finalized');
  }
  if (!att) {
    att = new Attendance({
      liveClass: lc._id,
      student: student._id,
      course: lc.course,
      scheduledStartAt: lc.startsAt,
      scheduledEndAt: lc.endsAt,
      sessions: [],
      totalSeconds: 0,
      attendancePercentage: 0,
      status: 'absent',
      inClass: false,
    });
  }

  const open = att.sessions.find((s) => !s.leftAt);
  let isNewSession = false;

  if (open) {
    const lastActive = open.lastHeartbeatAt ? new Date(open.lastHeartbeatAt).getTime() : new Date(open.joinedAt).getTime();
    if (joinedAt.getTime() - lastActive <= HEARTBEAT_TIMEOUT_MS) {
      open.lastHeartbeatAt = joinedAt;
    } else {
      open.leftAt = new Date(lastActive);
      const winStart = Math.max(new Date(open.joinedAt).getTime(), new Date(lc.startsAt).getTime());
      const winEnd = Math.min(open.leftAt.getTime(), new Date(lc.endsAt).getTime());
      open.durationSeconds = Math.max(0, Math.round((winEnd - winStart) / 1000));
      att.sessions.push({
        sessionId: crypto.randomUUID(),
        joinedAt,
        leftAt: null,
        lastHeartbeatAt: joinedAt,
        durationSeconds: 0,
      });
      isNewSession = true;
    }
  } else {
    att.sessions.push({
      sessionId: crypto.randomUUID(),
      joinedAt,
      leftAt: null,
      lastHeartbeatAt: joinedAt,
      durationSeconds: 0,
    });
    isNewSession = true;
  }

  recompute(att, lc, joinedAt, false);
  att.inClass = joinedAt <= lc.endsAt;
  await att.save();

  if (isNewSession) {
    await logActivity(student, 'live_join', { entity: 'liveClass', entityId: lc._id, detail: lc.title });
  }
  await broadcast(lc, att, student, 'join');

  const currentSession = att.sessions[att.sessions.length - 1];
  return {
    meetingLink: lc.meetingLink,
    roomName: lc.roomName,
    status: att.status,
    totalSeconds: att.totalSeconds,
    attendancePercentage: att.attendancePercentage,
    inClass: att.inClass,
    joinedAt: currentSession?.joinedAt,
  };
}

export async function leaveClass(student, liveClassId, leftAt = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc) throw new ApiError(404, 'Live class not found');
  const att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (!att) return { status: 'absent', totalSeconds: 0, attendancePercentage: 0, inClass: false };
  if (att.finalizedAt) {
    return { status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage ?? 0, inClass: false };
  }

  const openSessions = att.sessions.filter((s) => !s.leftAt);
  if (openSessions.length === 0) {
    return { status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage ?? 0, inClass: false };
  }

  const validLeftAt = lc.endsAt && leftAt > lc.endsAt ? lc.endsAt : leftAt;
  for (const s of openSessions) {
    s.leftAt = validLeftAt > s.joinedAt ? validLeftAt : s.joinedAt;
  }

  att.inClass = false;
  recompute(att, lc, validLeftAt, false);
  await att.save();

  await logActivity(student, 'live_leave', { entity: 'liveClass', entityId: lc._id, detail: `${lc.title} (${att.totalSeconds}s)` });
  await broadcast(lc, att, student, 'leave');

  return { status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage, inClass: false };
}

export async function heartbeatClass(student, liveClassId, at = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc || lc.isDeleted || lc.status === 'cancelled' || lc.status === 'completed' || lc.finalizedAt) {
    return { ok: false, message: 'Class not active', inClass: false };
  }

  let att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (att?.finalizedAt) {
    return { ok: false, message: 'Class has ended', status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage ?? 0, inClass: false };
  }
  if (!att) {
    return joinClass(student, liveClassId, at);
  }
  await assertStudentCanAccessLiveClass(student._id, lc);
  if (lc.endsAt && at > lc.endsAt) {
    recompute(att, lc, lc.endsAt, true, { forceCloseAt: lc.endsAt });
    if (att.isModified()) await att.save();
    return { ok: false, message: 'Class has ended', status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage ?? 0, inClass: false };
  }

  let open = att.sessions.find((s) => !s.leftAt);
  if (!open) {
    open = {
      sessionId: crypto.randomUUID(),
      joinedAt: at,
      leftAt: null,
      lastHeartbeatAt: at,
      durationSeconds: 0,
    };
    att.sessions.push(open);
  } else {
    open.lastHeartbeatAt = at;
  }

  recompute(att, lc, at, false);
  att.inClass = true;
  await att.save();

  await broadcast(lc, att, student, 'heartbeat');

  return { ok: true, status: att.status, totalSeconds: att.totalSeconds, attendancePercentage: att.attendancePercentage, inClass: true };
}

/**
 * Closes all open attendance sessions and permanently finalizes attendance
 * for every assigned student (creating Absent records for students who never joined).
 * Idempotent: records with `finalizedAt` already set are left untouched.
 */
export async function finalizeClassAttendance(lc, finalizedAt = new Date(), { closeAt = null } = {}) {
  if (!lc) return { total: 0, present: 0, partial: 0, absent: 0 };
  const studentIds = await effectiveClassStudentIds(lc);
  const existing = await Attendance.find({ liveClass: lc._id });
  const byStudent = new Map(existing.map((r) => [String(r.student), r]));

  const effectiveClose = closeAt || lc.endedAt || lc.endsAt;
  const evalNow = new Date(Math.min(finalizedAt.getTime(), new Date(lc.endsAt).getTime()));

  let present = 0;
  let partial = 0;
  let absent = 0;

  for (const sid of studentIds) {
    let att = byStudent.get(String(sid));
    if (att) {
      if (!att.finalizedAt) {
        recompute(att, lc, evalNow, true, { forceCloseAt: effectiveClose });
        att.inClass = false;
        att.finalizedAt = finalizedAt;
        await att.save();
      }
    } else {
      att = await Attendance.findOneAndUpdate(
        { liveClass: lc._id, student: sid },
        {
          $setOnInsert: {
            liveClass: lc._id,
            student: sid,
            course: lc.course,
            scheduledStartAt: lc.startsAt,
            scheduledEndAt: lc.endsAt,
            sessions: [],
            firstJoinedAt: null,
            lastLeftAt: null,
            joinAttempts: 0,
            totalSeconds: 0,
            attendancePercentage: 0,
            status: 'absent',
            inClass: false,
            finalizedAt,
          },
        },
        { upsert: true, new: true }
      );
    }
    if (att.status === 'present') present += 1;
    else if (att.status === 'partial') partial += 1;
    else absent += 1;
  }

  return { total: studentIds.length, present, partial, absent };
}

/** Closes any active sessions when a class is cancelled or deleted without marking absent students finalized as completed. */
export async function closeOpenSessionsForClass(lc, closedAt = new Date()) {
  if (!lc) return;
  const openRecords = await Attendance.find({ liveClass: lc._id, finalizedAt: null, 'sessions.leftAt': null });
  for (const att of openRecords) {
    recompute(att, lc, closedAt, true, { forceCloseAt: closedAt });
    att.inClass = false;
    await att.save();
  }
}

/** Attendance table for one class: only selected students (or course students for legacy classes), joined or not. */
export async function attendanceView(liveClassId) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc) throw new ApiError(404, 'Live class not found');
  const studentIds = await effectiveClassStudentIds(lc);
  const [students, records] = await Promise.all([
    User.find({ _id: { $in: studentIds } }).select('name email avatar'),
    Attendance.find({ liveClass: lc._id, student: { $in: studentIds } }),
  ]);
  const byStudent = new Map(records.map((r) => [String(r.student), r]));
  const now = new Date();
  const scheduledDurationSeconds = Math.max(1, Math.round((new Date(lc.endsAt).getTime() - new Date(lc.startsAt).getTime()) / 1000));

  return Promise.all(
    students.map(async (s) => {
      const r = byStudent.get(String(s._id));
      if (!r) {
        return {
          student: s,
          status: 'absent',
          joinedAt: null,
          leftAt: null,
          totalSeconds: 0,
          scheduledDurationSeconds,
          attendancePercentage: 0,
          joinAttempts: 0,
          inClass: false,
          rejoins: 0,
          finalizedAt: lc.finalizedAt || null,
          sessions: [],
        };
      }

      if (!r.finalizedAt) {
        recompute(r, lc, now, true);
        if (r.isModified()) {
          await r.save();
        }
      }

      const first = r.firstJoinedAt || r.sessions[0]?.joinedAt || null;
      const last = r.inClass ? null : (r.lastLeftAt || r.sessions[r.sessions.length - 1]?.leftAt || null);
      return {
        student: s,
        status: r.status,
        joinedAt: first,
        leftAt: last,
        totalSeconds: r.totalSeconds,
        scheduledDurationSeconds,
        attendancePercentage: r.attendancePercentage ?? Math.min(100, Math.round((r.totalSeconds / scheduledDurationSeconds) * 100)),
        joinAttempts: r.joinAttempts ?? (r.sessions?.length || 0),
        inClass: Boolean(r.inClass),
        rejoins: Math.max(0, (r.sessions?.length || 0) - 1),
        finalizedAt: r.finalizedAt || null,
        sessions: (r.sessions || []).map((ses) => ({
          joinedAt: ses.joinedAt,
          leftAt: ses.leftAt,
          durationSeconds: ses.durationSeconds,
        })),
      };
    })
  );
}

/** Authoritative attendance map for student portal to ensure single source of truth across all views. */
export async function getStudentAttendances(studentId, liveClasses, now = new Date()) {
  if (!liveClasses || liveClasses.length === 0) return new Map();
  const classMap = new Map(liveClasses.map((c) => [String(c._id), c]));
  const records = await Attendance.find({ student: studentId, liveClass: { $in: liveClasses.map((c) => c._id) } });

  const result = new Map();
  for (const r of records) {
    const lc = classMap.get(String(r.liveClass));
    if (lc && !r.finalizedAt) {
      recompute(r, lc, now, true);
      if (r.isModified()) {
        await r.save();
      }
    }
    const scheduledSec = lc ? Math.max(1, Math.round((new Date(lc.endsAt).getTime() - new Date(lc.startsAt).getTime()) / 1000)) : 1;
    const first = r.firstJoinedAt || r.sessions[0]?.joinedAt || null;
    const last = r.inClass ? null : (r.lastLeftAt || r.sessions[r.sessions.length - 1]?.leftAt || null);
    result.set(String(r.liveClass), {
      status: r.status,
      totalSeconds: r.totalSeconds,
      attendancePercentage: r.attendancePercentage ?? Math.min(100, Math.round((r.totalSeconds / scheduledSec) * 100)),
      joinAttempts: r.joinAttempts ?? (r.sessions?.length || 0),
      inClass: Boolean(r.inClass),
      joinedAt: first,
      leftAt: last,
      finalizedAt: r.finalizedAt || null,
    });
  }
  return result;
}
