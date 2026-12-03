import { LiveClass } from '../models/Comms.js';
import { effectiveClassStudentIds } from './access.js';
import { finalizeClassAttendance } from './attendance.js';
import { emitToUsers, emitToAdmins } from './realtime.js';

const SWEEP_INTERVAL_MS = 5000;
const classTimers = new Map();
let sweepHandle = null;
let runningSweep = false;

export function clearClassTimers(classId) {
  const id = String(classId);
  for (const suffix of ['start', 'end']) {
    const key = `${id}:${suffix}`;
    const t = classTimers.get(key);
    if (t) {
      clearTimeout(t);
      classTimers.delete(key);
    }
  }
}

async function emitClassState(lc, event, payload) {
  const students = await effectiveClassStudentIds(lc);
  const data = { liveClassId: String(lc._id), courseId: String(lc.course?._id || lc.course), ...payload };
  emitToUsers([lc.trainer?._id || lc.trainer, ...students], event, data);
  emitToAdmins(event, data);
}

/**
 * Atomically ends a live class and finalizes all student attendance.
 * Idempotent: concurrent calls or restarts will only finalize once.
 */
export async function endAndFinalizeClass(classId, now = new Date(), { manualEnd = false } = {}) {
  const existing = await LiveClass.findById(classId).select('endsAt').lean();
  if (!existing) return null;

  const endTimestamp = manualEnd ? now : existing.endsAt;
  const updated = await LiveClass.findOneAndUpdate(
    {
      _id: classId,
      isDeleted: { $ne: true },
      status: { $in: ['scheduled', 'live'] },
      finalizedAt: null,
    },
    {
      $set: {
        status: 'completed',
        endedAt: endTimestamp,
        finalizedAt: now,
      },
    },
    { new: true }
  );

  if (!updated) return null;

  clearClassTimers(classId);
  const summary = await finalizeClassAttendance(updated, now, { closeAt: endTimestamp });

  await emitClassState(updated, 'liveclass:changed', {
    type: 'completed',
    endedAt: updated.endedAt,
    summary,
  });
  await emitClassState(updated, 'attendance:finalized', { summary });
  return { liveClass: updated, summary };
}

/**
 * Atomically transitions a scheduled class to `live` when `startsAt <= now < endsAt`.
 */
export async function startDueClass(classId, now = new Date()) {
  const updated = await LiveClass.findOneAndUpdate(
    {
      _id: classId,
      isDeleted: { $ne: true },
      status: 'scheduled',
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    },
    { $set: { status: 'live' } },
    { new: true }
  );
  if (!updated) return null;

  await emitClassState(updated, 'liveclass:changed', { type: 'started' });
  return updated;
}

/**
 * Schedules exact in-memory timers for classes starting or ending within the next 2 minutes,
 * while the periodic sweep guarantees persistence across restarts and long horizons.
 */
export function scheduleClassTimers(lc, now = new Date()) {
  if (!lc || lc.isDeleted || lc.status === 'cancelled' || lc.status === 'completed' || lc.finalizedAt) {
    return;
  }
  const id = String(lc._id);
  clearClassTimers(id);
  const nowMs = now.getTime();
  const horizonMs = 120000;

  const startMs = new Date(lc.startsAt).getTime();
  if (lc.status === 'scheduled' && startMs > nowMs && startMs - nowMs <= horizonMs) {
    const t = setTimeout(() => {
      classTimers.delete(`${id}:start`);
      startDueClass(id, new Date()).catch((e) => console.error('[liveScheduler] start error:', e));
    }, startMs - nowMs);
    t.unref?.();
    classTimers.set(`${id}:start`, t);
  }

  const endMs = new Date(lc.endsAt).getTime();
  if (endMs > nowMs && endMs - nowMs <= horizonMs) {
    const t = setTimeout(() => {
      classTimers.delete(`${id}:end`);
      endAndFinalizeClass(id, new Date()).catch((e) => console.error('[liveScheduler] end error:', e));
    }, endMs - nowMs);
    t.unref?.();
    classTimers.set(`${id}:end`, t);
  }
}

/**
 * Persistent MongoDB sweep: starts due classes, ends expired classes, and schedules near-term timers.
 * Safe to run on startup and periodically.
 */
export async function processDueLiveClasses(now = new Date()) {
  if (runningSweep) return { started: 0, ended: 0 };
  runningSweep = true;
  let started = 0;
  let ended = 0;

  try {
    const dueToStart = await LiveClass.find({
      isDeleted: { $ne: true },
      status: 'scheduled',
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    }).select('_id').lean();

    for (const c of dueToStart) {
      const res = await startDueClass(c._id, now);
      if (res) started += 1;
    }

    const dueToEnd = await LiveClass.find({
      isDeleted: { $ne: true },
      status: { $in: ['scheduled', 'live'] },
      endsAt: { $lte: now },
      finalizedAt: null,
    }).select('_id').lean();

    for (const c of dueToEnd) {
      const res = await endAndFinalizeClass(c._id, now);
      if (res) ended += 1;
    }

    const horizon = new Date(now.getTime() + 120000);
    const upcoming = await LiveClass.find({
      isDeleted: { $ne: true },
      status: { $in: ['scheduled', 'live'] },
      finalizedAt: null,
      $or: [
        { status: 'scheduled', startsAt: { $gt: now, $lte: horizon } },
        { endsAt: { $gt: now, $lte: horizon } },
      ],
    }).select('_id status startsAt endsAt finalizedAt isDeleted').lean();

    for (const c of upcoming) {
      scheduleClassTimers(c, now);
    }
  } catch (err) {
    console.error('[liveScheduler] sweep failed:', err?.message || err);
  } finally {
    runningSweep = false;
  }

  return { started, ended };
}

export function startLiveClassScheduler() {
  if (sweepHandle) return;
  processDueLiveClasses(new Date()).catch(() => {});
  sweepHandle = setInterval(() => {
    processDueLiveClasses(new Date()).catch(() => {});
  }, SWEEP_INTERVAL_MS);
  sweepHandle.unref?.();
}

export function stopLiveClassScheduler() {
  if (sweepHandle) {
    clearInterval(sweepHandle);
    sweepHandle = null;
  }
  for (const t of classTimers.values()) {
    clearTimeout(t);
  }
  classTimers.clear();
}
