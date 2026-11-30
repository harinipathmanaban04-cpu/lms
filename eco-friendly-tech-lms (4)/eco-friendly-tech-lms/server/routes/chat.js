import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { Conversation, Message } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadChatFile, cleanup, IMAGE_EXT } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError, mustId, pageParams, paged, escapeRegex } from '../utils/http.js';
import { resolvePair, getConversation, sendMessage, markRead, serializeMessage, calculateResponseTimes } from '../services/chat.js';
import { courseAssignmentsOfStudent, studentAssignmentsOfTrainer } from '../services/access.js';
import { persistFile, deleteStored, sendStored } from '../services/storage.js';
import { emitToUsers, emitToAdmins } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';
import { isOnline } from '../sockets/index.js';
import path from 'path';

const router = Router();
router.use(authenticate);

/* ---------------------------------------------------------------- trainer / student */

router.get('/conversations', requireRole('trainer', 'student'), asyncHandler(async (req, res) => {
  const me = req.user;

  if (me.role === 'trainer') {
    const assignments = await studentAssignmentsOfTrainer(me._id);
    const convs = await Conversation.find({ trainer: me._id })
      .populate('student', 'name email avatar phone')
      .populate('course', 'title code')
      .lean();

    const usedConvIds = new Set();
    const items = assignments.map((a) => {
      const studentId = String(a.student._id);
      const courseId = a.course ? String(a.course._id) : null;
      let c = convs.find((x) => String(x.student?._id || x.student) === studentId && (courseId ? String(x.course?._id || x.course) === courseId : !x.course));
      if (!c) {
        c = convs.find((x) => String(x.student?._id || x.student) === studentId && !x.course);
      }
      if (!c && assignments.filter((as) => String(as.student._id) === studentId).length === 1) {
        c = convs.find((x) => String(x.student?._id || x.student) === studentId);
      }
      if (c) usedConvIds.add(String(c._id));

      return {
        conversationId: c?._id ? String(c._id) : null,
        peer: {
          _id: a.student._id,
          name: a.student.name,
          email: a.student.email,
          avatar: a.student.avatar,
          phone: a.student.phone,
          online: isOnline(a.student._id),
        },
        course: a.course ? { _id: a.course._id, title: a.course.title, code: a.course.code } : null,
        lastMessage: c?.lastMessage || null,
        unread: c?.unreadTrainer || 0,
      };
    });

    for (const c of convs) {
      if (!usedConvIds.has(String(c._id)) && c.student && (c.lastMessage?.text || c.lastMessage?.at)) {
        items.push({
          conversationId: String(c._id),
          peer: {
            _id: c.student._id,
            name: c.student.name,
            email: c.student.email,
            avatar: c.student.avatar,
            phone: c.student.phone,
            online: isOnline(c.student._id),
          },
          course: c.course ? { _id: c.course._id, title: c.course.title, code: c.course.code } : null,
          lastMessage: c.lastMessage || null,
          unread: c.unreadTrainer || 0,
        });
      }
    }

    items.sort((a, b) => {
      const timeDiff = new Date(b.lastMessage?.at || 0) - new Date(a.lastMessage?.at || 0);
      if (timeDiff !== 0) return timeDiff;
      return (a.peer?.name || '').localeCompare(b.peer?.name || '');
    });

    return res.json({ items, totalUnread: items.reduce((s, i) => s + (i.unread || 0), 0) });
  }

  // Student portal
  const assignments = await courseAssignmentsOfStudent(me._id);
  const convs = await Conversation.find({ student: me._id })
    .populate('trainer', 'name email avatar phone')
    .populate('course', 'title code')
    .lean();

  const usedConvIds = new Set();
  const items = assignments.map((a) => {
    const trainerId = String(a.trainer._id);
    const courseId = a.course ? String(a.course._id) : null;
    let c = convs.find((x) => String(x.trainer?._id || x.trainer) === trainerId && (courseId ? String(x.course?._id || x.course) === courseId : !x.course));
    if (!c) {
      c = convs.find((x) => String(x.trainer?._id || x.trainer) === trainerId && !x.course);
    }
    if (!c && assignments.filter((as) => String(as.trainer._id) === trainerId).length === 1) {
      c = convs.find((x) => String(x.trainer?._id || x.trainer) === trainerId);
    }
    if (c) usedConvIds.add(String(c._id));

    return {
      conversationId: c?._id ? String(c._id) : null,
      peer: {
        _id: a.trainer._id,
        name: a.trainer.name,
        email: a.trainer.email,
        avatar: a.trainer.avatar,
        phone: a.trainer.phone,
        online: isOnline(a.trainer._id),
      },
      course: a.course ? { _id: a.course._id, title: a.course.title, code: a.course.code } : null,
      lastMessage: c?.lastMessage || null,
      unread: c?.unreadStudent || 0,
    };
  });

  for (const c of convs) {
    if (!usedConvIds.has(String(c._id)) && c.trainer && (c.lastMessage?.text || c.lastMessage?.at)) {
      items.push({
        conversationId: String(c._id),
        peer: {
          _id: c.trainer._id,
          name: c.trainer.name,
          email: c.trainer.email,
          avatar: c.trainer.avatar,
          phone: c.trainer.phone,
          online: isOnline(c.trainer._id),
        },
        course: c.course ? { _id: c.course._id, title: c.course.title, code: c.course.code } : null,
        lastMessage: c.lastMessage || null,
        unread: c.unreadStudent || 0,
      });
    }
  }

  items.sort((a, b) => {
    const timeDiff = new Date(b.lastMessage?.at || 0) - new Date(a.lastMessage?.at || 0);
    if (timeDiff !== 0) return timeDiff;
    return (a.peer?.name || '').localeCompare(b.peer?.name || '');
  });

  res.json({ items, totalUnread: items.reduce((s, i) => s + (i.unread || 0), 0) });
}));

router.get('/with/:peerId', requireRole('trainer', 'student'), asyncHandler(async (req, res) => {
  const peerId = mustId(req.params.peerId, 'user');
  const courseId = req.query.courseId && req.query.courseId !== 'null' && req.query.courseId !== 'general'
    ? mustId(req.query.courseId, 'course')
    : null;

  const { trainerId, studentId, courseId: resolvedCourseId, peer, course } = await resolvePair(req.user, peerId, courseId);
  const conv = await getConversation(trainerId, studentId, resolvedCourseId, false);

  const peerData = {
    _id: peer._id,
    name: peer.name,
    avatar: peer.avatar,
    email: peer.email,
    phone: peer.phone,
    online: isOnline(peer._id),
  };
  const courseData = course ? { _id: course._id, title: course.title, code: course.code } : null;

  if (!conv) {
    return res.json({
      messages: [],
      conversationId: null,
      hasMore: false,
      peer: peerData,
      course: courseData,
    });
  }

  const filter = { conversation: conv._id };
  if (req.query.before) filter.createdAt = { $lt: new Date(req.query.before) };
  const limit = Math.min(100, parseInt(req.query.limit, 10) || 40);
  const rows = await Message.find(filter).sort({ createdAt: -1 }).limit(limit + 1);
  const hasMore = rows.length > limit;
  const msgs = rows.slice(0, limit).reverse();

  await Message.updateMany({ conversation: conv._id, sender: peerId, deliveredAt: null }, { $set: { deliveredAt: new Date() } });

  res.json({
    messages: msgs.map(serializeMessage),
    conversationId: conv._id,
    hasMore,
    peer: peerData,
    course: courseData,
  });
}));

const sendBody = z.object({
  toUserId: z.string().min(1),
  courseId: z.string().optional().nullable(),
  text: z.string().max(4000).optional().default(''),
  clientId: z.string().max(64).optional(),
});

router.post('/messages', requireRole('trainer', 'student'), (req, res, next) => uploadChatFile(req, res, next), asyncHandler(async (req, res) => {
  try {
    const b = sendBody.parse(req.body);
    let attachment = null;
    if (req.file) {
      const kind = IMAGE_EXT.includes(path.extname(req.file.originalname).toLowerCase()) && req.file.mimetype.startsWith('image/') ? 'image' : 'file';
      const stored = await persistFile(req.file, { kind: 'chat' });
      attachment = { provider: stored.provider, key: stored.key, originalName: stored.originalName, mime: stored.mime, size: stored.size, kind };
    }
    const cleanCourseId = b.courseId && b.courseId !== 'null' && b.courseId !== 'general' ? b.courseId : null;
    const r = await sendMessage(req.user, { toUserId: b.toUserId, courseId: cleanCourseId, text: b.text, attachment, clientId: b.clientId });
    res.status(201).json(r);
  } catch (e) {
    await cleanup(req.file);
    throw e;
  }
}));

router.post('/read', requireRole('trainer', 'student'), validate(z.object({
  peerId: z.string().optional(),
  courseId: z.string().optional().nullable(),
  conversationId: z.string().optional(),
})), asyncHandler(async (req, res) => {
  res.json(await markRead(req.user, req.body));
}));

router.get('/messages/:id/file', asyncHandler(async (req, res) => {
  const m = await Message.findById(mustId(req.params.id));
  if (!m?.attachment?.key) throw new ApiError(404, 'File not found');
  const conv = await Conversation.findById(m.conversation);
  if (!conv) throw new ApiError(404, 'Conversation not found');
  const mine = [String(conv.trainer), String(conv.student)].includes(String(req.user._id));
  if (!mine && req.user.role !== 'admin') throw new ApiError(403, 'Forbidden');
  const att = m.attachment.toObject ? m.attachment.toObject() : m.attachment;
  await sendStored(req, res, { ...att, provider: att.provider || 'local' }, { download: req.query.download === '1' });
}));

/* ---------------------------------------------------------------- admin monitoring */
export const adminChat = Router();
adminChat.use(authenticate, requireRole('admin'));

adminChat.get('/conversations', asyncHandler(async (req, res) => {
  const p = pageParams(req.query);
  const f = {};
  if (req.query.trainer) f.trainer = mustId(req.query.trainer);
  if (req.query.student) f.student = mustId(req.query.student);
  if (req.query.course) f.course = mustId(req.query.course);

  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    const users = await User.find({ name: rx, role: { $in: ['trainer', 'student'] } }).select('_id');
    const uIds = users.map((u) => u._id);
    const msgConvs = await Message.find({ text: rx }).distinct('conversation');
    f.$or = [{ trainer: { $in: uIds } }, { student: { $in: uIds } }, { _id: { $in: msgConvs } }];
  }

  const [convs, total] = await Promise.all([
    Conversation.find(f)
      .populate('trainer', 'name email avatar phone')
      .populate('student', 'name email avatar phone')
      .populate('course', 'title code')
      .sort({ 'lastMessage.at': -1 })
      .skip(p.skip)
      .limit(p.limit)
      .lean(),
    Conversation.countDocuments(f),
  ]);

  const convIds = convs.map((c) => c._id);
  const msgFilter = { conversation: { $in: convIds } };
  if (req.query.from || req.query.to) {
    msgFilter.createdAt = {};
    if (req.query.from) msgFilter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) msgFilter.createdAt.$lte = new Date(new Date(req.query.to).setHours(23, 59, 59, 999));
  }

  // AUDIT FIX: Project only fields needed for response-time/doubt metrics instead of loading full message text/attachments
  const allMessages = await Message.find(msgFilter).select('conversation senderRole createdAt isDoubt respondedAt responseSeconds').sort({ createdAt: 1 }).lean();

  const items = convs.map((c) => {
    const cMsgs = allMessages.filter((m) => String(m.conversation) === String(c._id));
    const metrics = calculateResponseTimes(cMsgs);
    const firstDoubt = cMsgs.find((m) => m.isDoubt);

    return {
      _id: c._id,
      trainer: c.trainer,
      student: c.student,
      course: c.course,
      // AUDIT FIX: Include backward-compatible courses, firstResponseSeconds, and doubtSubmittedAt fields
      courses: c.course?.title ? [c.course.title] : [],
      firstResponseSeconds: firstDoubt?.responseSeconds ?? metrics.minTrainerResponseSec ?? null,
      doubtSubmittedAt: firstDoubt?.createdAt || cMsgs.find((m) => m.senderRole === 'student')?.createdAt || null,
      lastMessage: c.lastMessage,
      unreadTrainer: c.unreadTrainer,
      unreadStudent: c.unreadStudent,
      messageCount: metrics.totalMessages,
      avgTrainerResponseSec: metrics.avgTrainerResponseSec,
      minTrainerResponseSec: metrics.minTrainerResponseSec,
      maxTrainerResponseSec: metrics.maxTrainerResponseSec,
      avgStudentResponseSec: metrics.avgStudentResponseSec,
      isUnanswered: metrics.isUnanswered,
      pendingStudentMessages: metrics.pendingStudentMessages,
      pendingSince: metrics.pendingSince,
      lastMessageAt: metrics.lastMessageAt || c.lastMessage?.at || null,
      createdAt: c.createdAt,
    };
  });

  res.json(paged(items, total, p));
}));

adminChat.get('/stats', asyncHandler(async (req, res) => {
  const f = {};
  if (req.query.trainer) f.trainer = mustId(req.query.trainer);
  if (req.query.student) f.student = mustId(req.query.student);
  if (req.query.course) f.course = mustId(req.query.course);

  const convs = await Conversation.find(f).select('_id trainer student course').lean();
  const convIds = convs.map((c) => c._id);

  const msgFilter = { conversation: { $in: convIds } };
  if (req.query.from || req.query.to) {
    msgFilter.createdAt = {};
    if (req.query.from) msgFilter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) msgFilter.createdAt.$lte = new Date(new Date(req.query.to).setHours(23, 59, 59, 999));
  }

  // AUDIT FIX: Project only fields needed for response-time calculations
  const allMessages = await Message.find(msgFilter).select('conversation senderRole createdAt').sort({ createdAt: 1 }).lean();

  const convGroup = new Map();
  for (const m of allMessages) {
    const cid = String(m.conversation);
    if (!convGroup.has(cid)) convGroup.set(cid, []);
    convGroup.get(cid).push(m);
  }

  let totalTrainerReplies = 0;
  let totalStudentReplies = 0;
  let trainerResponseSum = 0;
  let studentResponseSum = 0;
  let minTrainerSec = null;
  let maxTrainerSec = null;
  let totalPendingMessages = 0;
  let totalUnansweredConvs = 0;
  let latestMsgAt = null;

  for (const msgs of convGroup.values()) {
    const m = calculateResponseTimes(msgs);
    totalTrainerReplies += m.trainerRepliesCount;
    totalStudentReplies += m.studentRepliesCount;
    if (m.avgTrainerResponseSec != null) {
      trainerResponseSum += m.avgTrainerResponseSec * m.trainerRepliesCount;
    }
    if (m.avgStudentResponseSec != null) {
      studentResponseSum += m.avgStudentResponseSec * m.studentRepliesCount;
    }
    if (m.minTrainerResponseSec != null) {
      minTrainerSec = minTrainerSec == null ? m.minTrainerResponseSec : Math.min(minTrainerSec, m.minTrainerResponseSec);
    }
    if (m.maxTrainerResponseSec != null) {
      maxTrainerSec = maxTrainerSec == null ? m.maxTrainerResponseSec : Math.max(maxTrainerSec, m.maxTrainerResponseSec);
    }
    if (m.isUnanswered) {
      totalUnansweredConvs++;
      totalPendingMessages += m.pendingStudentMessages;
    }
    if (m.lastMessageAt && (!latestMsgAt || m.lastMessageAt > latestMsgAt)) {
      latestMsgAt = m.lastMessageAt;
    }
  }

  const avgTrainerResponseSec = totalTrainerReplies ? Math.round(trainerResponseSum / totalTrainerReplies) : null;
  const avgStudentResponseSec = totalStudentReplies ? Math.round(studentResponseSum / totalStudentReplies) : null;

  res.json({
    conversations: convs.length,
    messages: allMessages.length,
    avgTrainerResponseSec,
    // AUDIT FIX: Include backward-compatible avgResponseSeconds alias
    avgResponseSeconds: avgTrainerResponseSec,
    minTrainerResponseSec: minTrainerSec,
    maxTrainerResponseSec: maxTrainerSec,
    avgStudentResponseSec,
    pendingStudentMessages: totalPendingMessages,
    unansweredConversations: totalUnansweredConvs,
    lastMessageAt: latestMsgAt,
  });
}));

adminChat.get('/trainers', asyncHandler(async (req, res) => {
  const trainers = await User.find({ role: 'trainer', status: 'active' }).select('name email avatar phone').lean();
  const convs = await Conversation.find().populate('course', 'title code').lean();
  // AUDIT FIX: Project only fields needed for response-time calculations
  const allMessages = await Message.find().select('conversation senderRole createdAt').sort({ createdAt: 1 }).lean();

  const convMessages = new Map();
  for (const m of allMessages) {
    const cid = String(m.conversation);
    if (!convMessages.has(cid)) convMessages.set(cid, []);
    convMessages.get(cid).push(m);
  }

  const items = trainers.map((t) => {
    const tid = String(t._id);
    const myConvs = convs.filter((c) => String(c.trainer) === tid);
    const myConvIds = new Set(myConvs.map((c) => String(c._id)));

    let msgCount = 0;
    let trainerReplies = 0;
    let trainerSecSum = 0;
    let minSec = null;
    let maxSec = null;
    let pendingCount = 0;
    let unansweredCount = 0;

    for (const cid of myConvIds) {
      const msgs = convMessages.get(cid) || [];
      const met = calculateResponseTimes(msgs);
      msgCount += met.totalMessages;
      trainerReplies += met.trainerRepliesCount;
      if (met.avgTrainerResponseSec != null) {
        trainerSecSum += met.avgTrainerResponseSec * met.trainerRepliesCount;
      }
      if (met.minTrainerResponseSec != null) {
        minSec = minSec == null ? met.minTrainerResponseSec : Math.min(minSec, met.minTrainerResponseSec);
      }
      if (met.maxTrainerResponseSec != null) {
        maxSec = maxSec == null ? met.maxTrainerResponseSec : Math.max(maxSec, met.maxTrainerResponseSec);
      }
      if (met.isUnanswered) {
        unansweredCount++;
        pendingCount += met.pendingStudentMessages;
      }
    }

    const avgSec = trainerReplies ? Math.round(trainerSecSum / trainerReplies) : null;
    const courses = [...new Set(myConvs.map((c) => c.course?.title).filter(Boolean))];

    return {
      trainer: t,
      conversations: myConvs.length,
      messages: msgCount,
      replies: trainerReplies,
      avgResponseSec: avgSec,
      minResponseSec: minSec,
      maxResponseSec: maxSec,
      pendingMessages: pendingCount,
      unansweredConversations: unansweredCount,
      courses,
    };
  }).sort((a, b) => b.messages - a.messages || a.trainer.name.localeCompare(b.trainer.name));

  res.json({ items });
}));

adminChat.get('/courses', asyncHandler(async (req, res) => {
  const courses = await Course.find({ status: 'active' }).populate('trainer', 'name email').lean();
  const convs = await Conversation.find().populate('course', 'title code').lean();
  // AUDIT FIX: Project only fields needed for response-time calculations
  const allMessages = await Message.find().select('conversation senderRole createdAt').sort({ createdAt: 1 }).lean();

  const convMessages = new Map();
  for (const m of allMessages) {
    const cid = String(m.conversation);
    if (!convMessages.has(cid)) convMessages.set(cid, []);
    convMessages.get(cid).push(m);
  }

  const items = courses.map((course) => {
    const cid = String(course._id);
    const myConvs = convs.filter((c) => String(c.course?._id || c.course) === cid);

    let msgCount = 0;
    let trainerReplies = 0;
    let trainerSecSum = 0;
    let pendingCount = 0;
    let unansweredCount = 0;

    for (const c of myConvs) {
      const msgs = convMessages.get(String(c._id)) || [];
      const met = calculateResponseTimes(msgs);
      msgCount += met.totalMessages;
      trainerReplies += met.trainerRepliesCount;
      if (met.avgTrainerResponseSec != null) {
        trainerSecSum += met.avgTrainerResponseSec * met.trainerRepliesCount;
      }
      if (met.isUnanswered) {
        unansweredCount++;
        pendingCount += met.pendingStudentMessages;
      }
    }

    const avgSec = trainerReplies ? Math.round(trainerSecSum / trainerReplies) : null;

    return {
      course,
      trainer: course.trainer,
      conversations: myConvs.length,
      messages: msgCount,
      avgResponseSec: avgSec,
      pendingMessages: pendingCount,
      unansweredConversations: unansweredCount,
    };
  }).sort((a, b) => b.messages - a.messages || a.course.title.localeCompare(b.course.title));

  res.json({ items });
}));

adminChat.get('/conversations/:id/messages', asyncHandler(async (req, res) => {
  const conv = await Conversation.findById(mustId(req.params.id))
    .populate('trainer', 'name email avatar phone')
    .populate('student', 'name email avatar phone')
    .populate('course', 'title code');
  if (!conv) throw new ApiError(404, 'Conversation not found');
  const messages = await Message.find({ conversation: conv._id }).sort({ createdAt: 1 }).limit(1000);
  res.json({ conversation: conv, messages: messages.map(serializeMessage) });
}));

async function removeConversations(ids, admin) {
  const convs = await Conversation.find({ _id: { $in: ids } });
  for (const c of convs) {
    const msgs = await Message.find({ conversation: c._id, 'attachment.key': { $exists: true } }).select('attachment');
    await Promise.all(msgs.map((m) => deleteStored({ ...m.attachment.toObject(), provider: m.attachment.provider || 'local' })));
    await Message.deleteMany({ conversation: c._id });
    await c.deleteOne();
    emitToUsers([c.trainer, c.student], 'chat:deleted', { conversationId: String(c._id), trainerId: String(c.trainer), studentId: String(c.student) });
    emitToAdmins('chat:deleted', { conversationId: String(c._id) });
  }
  await logActivity(admin, 'chat_delete', { entity: 'conversation', detail: `${convs.length} conversation(s) deleted` });
  return convs.length;
}

adminChat.delete('/conversations/:id', asyncHandler(async (req, res) => {
  if (!(await removeConversations([mustId(req.params.id)], req.user))) throw new ApiError(404, 'Conversation not found');
  res.json({ ok: true });
}));

adminChat.post('/conversations/bulk-delete', validate(z.object({ ids: z.array(z.string()).min(1).max(200) })), asyncHandler(async (req, res) => {
  req.body.ids.forEach((i) => mustId(i));
  res.json({ deleted: await removeConversations(req.body.ids, req.user) });
}));

export default router;
