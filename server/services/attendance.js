import crypto from 'crypto';
import { LiveClass, Attendance } from '../models/Comms.js';
import { User } from '../models/User.js';
import { assertStudentCanAccessLiveClass, effectiveClassStudentIds } from './access.js';
import { emitToUsers, emitToAdmins } from './realtime.js';
import { logActivity } from './activity.js';
import { ApiError } from '../utils/http.js';

export const PRESENT_RATIO = 0.75;
const JOIN_EARLY_MIN = 15;
const JOIN_LATE_MIN = 60;
export const HEARTBEAT_TIMEOUT_MS = process.env.NODE_ENV === 'test' ? 800 : 35000;

export const classWindowOpen = (lc, now = new Date()) =>
  now >= new Date(lc.startsAt.getTime() - JOIN_EARLY_MIN * 60000) &&
  now <= new Date(lc.endsAt.getTime() + JOIN_LATE_MIN * 60000);

/**
 * Calculates actual non-overlapping attended seconds across all sessions.
 * Overlapping intervals from multi-tab or concurrent connections are merged
 * so that participation is never double-counted.
 */
export function calculateAttendedSeconds(sessions, lc, now = new Date()) {
  if (!sessions || sessions.length === 0) return 0;
  const intervals = [];
  const classEnd = lc?.endsAt ? new Date(lc.endsAt).getTime() : Infinity;
  const nowMs = now.getTime();

  for (const s of sessions) {
    if (!s.joinedAt) continue;
    const start = new Date(s.joinedAt).getTime();
    let end;
    if (s.leftAt) {
      end = new Date(s.leftAt).getTime();
    } else if (s.lastHeartbeatAt) {
      const hb = new Date(s.lastHeartbeatAt).getTime();
      if (nowMs - hb <= HEARTBEAT_TIMEOUT_MS && nowMs <= classEnd) {
        end = Math.min(nowMs, classEnd);
      } else {
        end = Math.min(hb, classEnd);
      }
    } else {
      if (nowMs - start <= HEARTBEAT_TIMEOUT_MS && nowMs <= classEnd) {
        end = Math.min(nowMs, classEnd);
      } else {
        end = Math.min(start, classEnd);
      }
    }

    end = Math.min(end, classEnd);

    if (end > start) {
      intervals.push([start, end]);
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
  return Math.round(totalMs / 1000);
}

/**
 * Authoritative recomputation of duration, inClass connection state, and attendance status.
 * Automatically closes stale open sessions where heartbeat has timed out.
 */
export function recompute(att, lc, now = new Date(), autoCloseStale = true) {
  const nowMs = now.getTime();
  const classEnd = lc?.endsAt ? new Date(lc.endsAt).getTime() : Infinity;

  let hasActiveOpen = false;
  for (const s of att.sessions) {
    if (!s.leftAt) {
      const lastActive = s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).getTime() : new Date(s.joinedAt).getTime();
      const isRecent = (nowMs - lastActive) <= HEARTBEAT_TIMEOUT_MS;
      const isBeforeClassEnd = nowMs <= classEnd;

      if (autoCloseStale && (!isRecent || !isBeforeClassEnd)) {
        const effectiveLeave = Math.min(lastActive, classEnd);
        s.leftAt = new Date(Math.max(new Date(s.joinedAt).getTime(), effectiveLeave));
        s.durationSeconds = Math.max(0, Math.round((s.leftAt.getTime() - new Date(s.joinedAt).getTime()) / 1000));
      } else if (isRecent && isBeforeClassEnd) {
        hasActiveOpen = true;
      }
    } else {
      s.durationSeconds = Math.max(0, Math.round((new Date(s.leftAt).getTime() - new Date(s.joinedAt).getTime()) / 1000));
    }
  }

  att.inClass = hasActiveOpen;
  att.totalSeconds = calculateAttendedSeconds(att.sessions, lc, now);

  const classSec = Math.max(60, (new Date(lc.endsAt).getTime() - new Date(lc.startsAt).getTime()) / 1000);
  att.status = att.totalSeconds <= 0 ? 'absent' : att.totalSeconds >= classSec * PRESENT_RATIO ? 'present' : 'partial';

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
    inClass: Boolean(att.inClass),
    at: new Date(),
  };
  emitToUsers([lc.trainer, student._id], 'attendance:update', payload);
  emitToAdmins('attendance:update', payload);
}

export async function joinClass(student, liveClassId, joinedAt = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc) throw new ApiError(404, 'Live class not found');
  await assertStudentCanAccessLiveClass(student._id, lc);
  if (lc.status === 'cancelled') throw new ApiError(409, 'This class was cancelled');
  if (!classWindowOpen(lc, joinedAt)) throw new ApiError(403, 'This class is not open for joining right now');

  let att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (!att) {
    att = new Attendance({
      liveClass: lc._id,
      student: student._id,
      course: lc.course,
      sessions: [],
      totalSeconds: 0,
      status: 'absent',
      inClass: false,
    });
  }

  const open = att.sessions.find((s) => !s.leftAt);
  let isNewSession = false;

  if (open) {
    const lastActive = open.lastHeartbeatAt ? new Date(open.lastHeartbeatAt).getTime() : new Date(open.joinedAt).getTime();
    if (joinedAt.getTime() - lastActive <= HEARTBEAT_TIMEOUT_MS) {
      // Continuing active session (e.g. reconnect or page refresh)
      open.lastHeartbeatAt = joinedAt;
    } else {
      // Stale abandoned session, close it and start a new session
      open.leftAt = new Date(lastActive);
      open.durationSeconds = Math.max(0, Math.round((open.leftAt.getTime() - new Date(open.joinedAt).getTime()) / 1000));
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
  // AUDIT FIX: Only mark inClass true when joinedAt is at or before class endsAt
  att.inClass = !lc.endsAt || joinedAt <= lc.endsAt;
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
    inClass: att.inClass,
    joinedAt: currentSession?.joinedAt,
  };
}

export async function leaveClass(student, liveClassId, leftAt = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc) throw new ApiError(404, 'Live class not found');
  const att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (!att) return { status: 'absent', totalSeconds: 0, inClass: false };

  const openSessions = att.sessions.filter((s) => !s.leftAt);
  if (openSessions.length === 0) {
    return { status: att.status, totalSeconds: att.totalSeconds, inClass: false };
  }

  const validLeftAt = lc.endsAt && leftAt > lc.endsAt ? lc.endsAt : leftAt;
  for (const s of openSessions) {
    s.leftAt = validLeftAt > s.joinedAt ? validLeftAt : s.joinedAt;
    s.durationSeconds = Math.max(0, Math.round((new Date(s.leftAt).getTime() - new Date(s.joinedAt).getTime()) / 1000));
  }

  att.inClass = false;
  recompute(att, lc, validLeftAt, false);
  await att.save();

  await logActivity(student, 'live_leave', { entity: 'liveClass', entityId: lc._id, detail: `${lc.title} (${att.totalSeconds}s)` });
  await broadcast(lc, att, student, 'leave');

  return { status: att.status, totalSeconds: att.totalSeconds, inClass: false };
}

export async function heartbeatClass(student, liveClassId, at = new Date()) {
  const lc = await LiveClass.findById(liveClassId);
  if (!lc || lc.status === 'cancelled') return { ok: false, message: 'Class not active' };

  let att = await Attendance.findOne({ liveClass: lc._id, student: student._id });
  if (!att) {
    return joinClass(student, liveClassId, at);
  }
  // AUDIT FIX: Verify course & private class access and prevent setting inClass=true after class has ended
  await assertStudentCanAccessLiveClass(student._id, lc);
  if (lc.endsAt && at > lc.endsAt) {
    recompute(att, lc, at, true);
    if (att.isModified()) await att.save();
    return { ok: false, message: 'Class has ended', status: att.status, totalSeconds: att.totalSeconds, inClass: false };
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

  const prevStatus = att.status;
  recompute(att, lc, at, false);
  att.inClass = true;
  await att.save();

  if (att.status !== prevStatus) {
    await broadcast(lc, att, student, 'heartbeat');
  }

  return { ok: true, status: att.status, totalSeconds: att.totalSeconds, inClass: true };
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

  return Promise.all(
    students.map(async (s) => {
      const r = byStudent.get(String(s._id));
      if (!r) return { student: s, status: 'absent', joinedAt: null, leftAt: null, totalSeconds: 0, inClass: false, rejoins: 0 };

      recompute(r, lc, now, true);
      if (r.isModified()) {
        await r.save();
      }

      const first = r.sessions[0];
      const last = r.sessions[r.sessions.length - 1];
      return {
        student: s,
        status: r.status,
        joinedAt: first?.joinedAt || null,
        leftAt: r.inClass ? null : (last?.leftAt || null),
        totalSeconds: r.totalSeconds,
        inClass: Boolean(r.inClass),
        rejoins: Math.max(0, (r.sessions?.length || 0) - 1),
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
    if (lc) {
      recompute(r, lc, now, true);
      if (r.isModified()) {
        await r.save();
      }
    }
    const first = r.sessions[0];
    const last = r.sessions[r.sessions.length - 1];
    result.set(String(r.liveClass), {
      status: r.status,
      totalSeconds: r.totalSeconds,
      inClass: Boolean(r.inClass),
      joinedAt: first?.joinedAt || null,
      leftAt: r.inClass ? null : (last?.leftAt || null),
    });
  }
  return result;
}
