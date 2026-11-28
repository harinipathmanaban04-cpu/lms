import { Conversation, Message } from '../models/Comms.js';
import { User } from '../models/User.js';
import { Course, courseQueryForTrainer } from '../models/Course.js';
import { trainerOfStudent, trainersOfStudent, studentIdsOfTrainer, courseAssignmentsOfStudent, studentAssignmentsOfTrainer } from './access.js';
import { emitToUser, emitToAdmins, isOnline } from './realtime.js';
import { notifyUsers } from './notify.js';
import { logActivity } from './activity.js';
import { ApiError, isId } from '../utils/http.js';

/** Validates that sender and recipient form a legitimate trainer<->student pair for a course and returns ids. */
export async function resolvePair(me, peerId, courseId = null) {
  if (!peerId) throw new ApiError(400, 'Recipient ID is required');
  const targetPeerId = String(peerId);
  if (!isId(targetPeerId)) throw new ApiError(400, 'Invalid user identifier');

  if (String(me._id) === targetPeerId) {
    throw new ApiError(400, 'You cannot start a conversation with yourself');
  }
  let trainerId;
  let studentId;
  let peer;
  let course = null;
  const cleanCourseId = isId(courseId) ? String(courseId) : null;

  if (me.role === 'trainer') {
    trainerId = String(me._id);
    studentId = targetPeerId;
    const assignedStudents = await studentIdsOfTrainer(me._id);
    if (!assignedStudents.includes(studentId)) {
      throw new ApiError(403, 'You can only chat with your assigned students');
    }
    peer = await User.findOne({ _id: studentId, role: 'student', status: 'active' });
    if (!peer) throw new ApiError(403, 'This student is not available');

    if (cleanCourseId) {
      course = await Course.findOne({ _id: cleanCourseId, ...courseQueryForTrainer(me._id), status: { $ne: 'archived' } });
    }
    if (!course) {
      course = await Course.findOne({ ...courseQueryForTrainer(me._id), status: { $ne: 'archived' } });
    }
    return { trainerId, studentId, courseId: course ? String(course._id) : null, peer, course };
  }

  if (me.role === 'student') {
    trainerId = targetPeerId;
    studentId = String(me._id);
    const trainers = await trainersOfStudent(me._id);
    const assigned = trainers.find((t) => String(t.trainerId) === trainerId);
    if (!assigned) {
      throw new ApiError(403, 'You can only chat with your assigned trainer');
    }
    peer = await User.findOne({ _id: trainerId, role: 'trainer', status: 'active' });
    if (!peer) throw new ApiError(403, 'Your trainer is not available');

    if (cleanCourseId) {
      course = await Course.findOne({ _id: cleanCourseId, ...courseQueryForTrainer(trainerId), status: { $ne: 'archived' } });
    }
    if (!course) {
      course = await Course.findOne({ ...courseQueryForTrainer(trainerId), status: { $ne: 'archived' } });
    }
    return { trainerId, studentId, courseId: course ? String(course._id) : null, peer, course };
  }

  throw new ApiError(403, 'Chat is only available to trainers and students');
}

export async function getConversation(trainerId, studentId, courseId = null, create = true) {
  const cleanCourseId = isId(courseId) ? String(courseId) : null;
  const query = { trainer: trainerId, student: studentId, course: cleanCourseId || null };

  let c = await Conversation.findOne(query);
  if (!c && !cleanCourseId) {
    c = await Conversation.findOne({ trainer: trainerId, student: studentId });
  }
  if (!c && cleanCourseId) {
    // If a conversation without course exists for this exact pair, link it to the course
    c = await Conversation.findOne({ trainer: trainerId, student: studentId, course: null });
    if (c) {
      c.course = cleanCourseId;
      await c.save().catch(() => {});
    }
  }

  if (!c && create) {
    try {
      c = await Conversation.create(query);
    } catch {
      c = await Conversation.findOne(query) || (await Conversation.findOne({ trainer: trainerId, student: studentId }));
    }
  }
  return c;
}

export const serializeMessage = (m) => {
  const o = m.toJSON ? m.toJSON() : { ...m };
  if (o.attachment?.key) {
    o.attachment = {
      name: o.attachment.originalName,
      mime: o.attachment.mime,
      size: o.attachment.size,
      kind: o.attachment.kind,
      url: `/api/chat/messages/${o._id}/file`,
    };
  }
  return o;
};

export async function sendMessage(me, { toUserId, courseId = null, text = '', attachment = null, clientId }) {
  text = String(text || '').trim().slice(0, 4000);
  if (!text && !attachment) throw new ApiError(400, 'Write a message or attach a file');
  const { trainerId, studentId, courseId: resolvedCourseId } = await resolvePair(me, toUserId, courseId);
  const conv = await getConversation(trainerId, studentId, resolvedCourseId);
  if (!conv) throw new ApiError(500, 'Unable to initialize conversation record');

  if (clientId) {
    const dup = await Message.findOne({ conversation: conv._id, clientId });
    if (dup) return { message: serializeMessage(dup), duplicate: true, conversationId: String(conv._id) };
  }

  const now = new Date();
  let isDoubt = false;
  if (me.role === 'student') {
    isDoubt = !(await Message.exists({ conversation: conv._id, senderRole: 'student', isDoubt: true, respondedAt: null }));
  } else {
    const open = await Message.find({ conversation: conv._id, senderRole: 'student', isDoubt: true, respondedAt: null });
    for (const d of open) {
      d.respondedAt = now;
      d.responseSeconds = Math.max(0, Math.round((now - d.createdAt) / 1000));
      await d.save();
    }
  }

  const recipientOnline = isOnline(toUserId);
  let msg;
  try {
    msg = await Message.create({
      conversation: conv._id,
      sender: me._id,
      senderRole: me.role,
      text,
      attachment: attachment || undefined,
      clientId: clientId || undefined,
      isDoubt,
      deliveredAt: recipientOnline ? now : undefined,
    });
  } catch (e) {
    if (e.code === 11000 && clientId) {
      return { message: serializeMessage(await Message.findOne({ conversation: conv._id, clientId })), duplicate: true, conversationId: String(conv._id) };
    }
    throw e;
  }

  const preview = text || (attachment?.kind === 'image' ? '📷 Photo' : `📎 ${attachment?.originalName}`);
  const unreadField = me.role === 'trainer' ? 'unreadStudent' : 'unreadTrainer';
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: { text: preview, kind: attachment ? attachment.kind : 'text', sender: me._id, at: now } }, $inc: { [unreadField]: 1 } }
  );

  const out = serializeMessage(msg);
  const payload = {
    conversationId: String(conv._id),
    trainerId,
    studentId,
    courseId: resolvedCourseId ? String(resolvedCourseId) : null,
    message: out,
  };
  emitToUser(me._id, 'chat:message', payload);
  emitToUser(toUserId, 'chat:message', payload);
  emitToAdmins('chat:monitor', payload);
  await logActivity(me, 'chat_message_sent', {
    entity: 'conversation',
    entityId: conv._id,
    module: 'chat',
    detail: `${me.role === 'trainer' ? 'Trainer' : 'Student'} sent ${attachment ? 'attachment' : 'message'}`,
    metadata: { recipientId: String(toUserId), courseId: resolvedCourseId ? String(resolvedCourseId) : null, kind: attachment ? 'attachment' : 'text' },
  });

  if (!recipientOnline) {
    notifyUsers([toUserId], {
      title: `New message from ${me.name}`,
      body: preview.slice(0, 120),
      type: 'chat',
      link: `/${me.role === 'trainer' ? 'student' : 'trainer'}/chat`,
      sender: me._id,
    }).catch((err) => {
      console.warn('[Chat] Offline notification error:', err.message);
    });
  }
  return { message: out, conversationId: String(conv._id) };
}

export async function markRead(me, target) {
  let conversationId = null;
  let peerId = null;
  let courseId = null;

  if (typeof target === 'string') {
    peerId = target;
  } else if (target && typeof target === 'object') {
    conversationId = target.conversationId;
    peerId = target.peerId;
    courseId = target.courseId;
  }

  let conv;
  if (conversationId && isId(conversationId)) {
    conv = await Conversation.findById(conversationId);
  } else if (peerId && isId(peerId)) {
    const { trainerId, studentId, courseId: resCourseId } = await resolvePair(me, peerId, courseId);
    conv = await getConversation(trainerId, studentId, resCourseId, false);
  }

  if (!conv) return { updated: 0 };
  const isTrainer = String(conv.trainer) === String(me._id);
  const isStudent = String(conv.student) === String(me._id);
  if (!isTrainer && !isStudent && me.role !== 'admin') {
    throw new ApiError(403, 'Forbidden');
  }

  const peer = isTrainer ? conv.student : conv.trainer;
  const now = new Date();
  const r = await Message.updateMany({ conversation: conv._id, sender: peer, readAt: null }, { $set: { readAt: now, deliveredAt: now } });
  await Conversation.updateOne({ _id: conv._id }, { [isTrainer ? 'unreadTrainer' : 'unreadStudent']: 0 });

  if (r.modifiedCount) {
    const payload = { conversationId: String(conv._id), readerId: String(me._id), readAt: now };
    emitToUser(peer, 'chat:read', payload);
    emitToUser(me._id, 'chat:read', payload);
  }
  return { updated: r.modifiedCount };
}

export async function markDeliveredOnConnect(user) {
  const field = user.role === 'trainer' ? 'trainer' : 'student';
  const convs = await Conversation.find({ [field]: user._id }).select('_id trainer student');
  for (const c of convs) {
    const r = await Message.updateMany({ conversation: c._id, sender: { $ne: user._id }, deliveredAt: null }, { $set: { deliveredAt: new Date() } });
    if (r.modifiedCount) emitToUser(user.role === 'trainer' ? c.student : c.trainer, 'chat:delivered', { conversationId: String(c._id) });
  }
}

/**
 * Calculates response-time metrics for a set of messages.
 * Excludes consecutive messages from the same sender.
 * When a student sends a message (or series of messages), the time until the trainer's next reply is the trainer response time.
 * When a trainer sends a message (or series of messages), the time until the student's next reply is the student response time.
 */
export function calculateResponseTimes(messages) {
  const msgs = [...messages].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  const trainerResponseTimes = [];
  const studentResponseTimes = [];
  let pendingStudentBurst = null;
  let pendingTrainerBurst = null;

  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const at = new Date(m.createdAt);
    const role = m.senderRole || (String(m.sender?.role || ''));

    if (role === 'student') {
      if (pendingTrainerBurst) {
        const diffSec = Math.max(0, Math.round((at - pendingTrainerBurst.at) / 1000));
        studentResponseTimes.push(diffSec);
        pendingTrainerBurst = null;
      }
      if (!pendingStudentBurst) {
        pendingStudentBurst = { at, text: m.text, count: 1 };
      } else {
        pendingStudentBurst.count++;
      }
    } else if (role === 'trainer') {
      if (pendingStudentBurst) {
        const diffSec = Math.max(0, Math.round((at - pendingStudentBurst.at) / 1000));
        trainerResponseTimes.push(diffSec);
        pendingStudentBurst = null;
      }
      if (!pendingTrainerBurst) {
        pendingTrainerBurst = { at, text: m.text, count: 1 };
      } else {
        pendingTrainerBurst.count++;
      }
    }
  }

  const avg = (arr) => (arr.length ? Math.round(arr.reduce((s, x) => s + x, 0) / arr.length) : null);
  const min = (arr) => (arr.length ? Math.min(...arr) : null);
  const max = (arr) => (arr.length ? Math.max(...arr) : null);

  return {
    totalMessages: msgs.length,
    trainerRepliesCount: trainerResponseTimes.length,
    avgTrainerResponseSec: avg(trainerResponseTimes),
    minTrainerResponseSec: min(trainerResponseTimes),
    maxTrainerResponseSec: max(trainerResponseTimes),
    trainerResponseTimes,

    studentRepliesCount: studentResponseTimes.length,
    avgStudentResponseSec: avg(studentResponseTimes),
    minStudentResponseSec: min(studentResponseTimes),
    maxStudentResponseSec: max(studentResponseTimes),

    isUnanswered: Boolean(pendingStudentBurst),
    pendingStudentMessages: pendingStudentBurst ? pendingStudentBurst.count : 0,
    pendingSince: pendingStudentBurst ? pendingStudentBurst.at : null,
    lastMessageAt: msgs.length ? new Date(msgs[msgs.length - 1].createdAt) : null,
    lastMessage: msgs.length ? msgs[msgs.length - 1] : null,
  };
}
