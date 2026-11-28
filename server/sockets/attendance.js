import { joinClass, leaveClass, heartbeatClass } from '../services/attendance.js';
import { Attendance } from '../models/Comms.js';
import { logActivity } from '../services/activity.js';

// A dropped connection is not an immediate "leave": the client gets a short grace period to reconnect.
const GRACE_MS = process.env.NODE_ENV === 'test' ? 300 : 20000;
const pendingLeaves = new Map();

export function registerAttendanceSocket(_io, socket) {
  const me = socket.data.user;
  if (me.role !== 'student') return;
  socket.data.classes = new Set();

  const guard = (fn) => async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      reply({ ok: true, ...(await fn(payload || {})) });
    } catch (e) {
      reply({ ok: false, message: e.status && e.status < 500 ? e.message : 'Could not update attendance' });
    }
  };

  socket.on('attendance:join', guard(async ({ liveClassId }) => {
    const key = `${me._id}:${liveClassId}`;
    clearTimeout(pendingLeaves.get(key));
    pendingLeaves.delete(key);
    const r = await joinClass(me, liveClassId);
    socket.data.classes.add(String(liveClassId));
    await logActivity(me, 'live_class_join', { entity: 'live_class', entityId: liveClassId, module: 'live', detail: `Joined live class`, metadata: { status: r.status } });
    return r;
  }));

  socket.on('attendance:heartbeat', guard(async ({ liveClassId }) => {
    const key = `${me._id}:${liveClassId}`;
    if (pendingLeaves.has(key)) {
      clearTimeout(pendingLeaves.get(key));
      pendingLeaves.delete(key);
    }
    socket.data.classes.add(String(liveClassId));
    return heartbeatClass(me, liveClassId);
  }));

  socket.on('attendance:leave', guard(async ({ liveClassId }) => {
    const key = `${me._id}:${liveClassId}`;
    clearTimeout(pendingLeaves.get(key));
    pendingLeaves.delete(key);
    socket.data.classes.delete(String(liveClassId));
    const r = await leaveClass(me, liveClassId);
    await logActivity(me, 'live_class_leave', { entity: 'live_class', entityId: liveClassId, module: 'live', detail: `Left live class (${r.status}, ${Math.round((r.totalSeconds || 0) / 60)} min)`, metadata: { status: r.status, totalSeconds: r.totalSeconds || 0 } });
    return r;
  }));

  socket.on('disconnect', () => {
    const droppedAt = new Date();
    for (const classId of socket.data.classes) {
      const key = `${me._id}:${classId}`;
      clearTimeout(pendingLeaves.get(key));
      pendingLeaves.set(key, setTimeout(async () => {
        pendingLeaves.delete(key);
        try { await leaveClass(me, classId, droppedAt); } catch { /* ignore */ }
      }, GRACE_MS));
    }
  });
}
export { Attendance };
