import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { User } from '../models/User.js';
import { Notification } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, pageParams, paged } from '../utils/http.js';
import { notifyUsers } from '../services/notify.js';
import { logActivity } from '../services/activity.js';
import { emitToUser } from '../services/realtime.js';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const p = pageParams(req.query, 20);
  const f = { recipient: req.user._id };
  if (req.query.unread === '1') f.readAt = null;
  const [items, total, unread] = await Promise.all([Notification.find(f).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('sender', 'name role').lean(), Notification.countDocuments(f), Notification.countDocuments({ recipient: req.user._id, readAt: null })]);
  res.json({ ...paged(items, total, p), unread });
}));
router.post('/read-all', asyncHandler(async (req, res) => {
  await Notification.updateMany({ recipient: req.user._id, readAt: null }, { readAt: new Date() });
  res.json({ ok: true });
}));
router.post('/:id/read', asyncHandler(async (req, res) => {
  // AUDIT FIX: Verify notification belongs to current user and preserve original readAt timestamp
  const n = await Notification.findOne({ _id: mustId(req.params.id), recipient: req.user._id });
  if (!n) throw new ApiError(404, 'Notification not found');
  if (!n.readAt) { n.readAt = new Date(); await n.save(); }
  res.json({ ok: true });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  // AUDIT FIX: Return 404 when notification does not exist or belongs to another user
  const r = await Notification.deleteOne({ _id: mustId(req.params.id), recipient: req.user._id });
  if (!r.deletedCount) throw new ApiError(404, 'Notification not found');
  res.json({ ok: true });
}));

/* ---------------------------------------------------------------- admin broadcast */
export const adminNotifications = Router();
adminNotifications.use(authenticate, requireRole('admin'));

const sendBody = z.object({
  audience: z.enum(['all', 'trainers', 'students', 'user']),
  userId: z.string().optional(),
  title: z.string().trim().min(2, 'Title is required').max(150),
  body: z.string().trim().min(1, 'Message is required').max(2000),
});

adminNotifications.post('/', validate(sendBody), asyncHandler(async (req, res) => {
  const { audience, userId, title, body } = req.body;
  let filter = { status: 'active' };
  let label = audience;
  if (audience === 'user') {
    const u = await User.findById(mustId(userId, 'user'));
    if (!u || u.role === 'admin') throw new ApiError(400, 'Select a valid trainer or student');
    filter = { _id: u._id };
    label = `user:${u.name}`;
  } else filter.role = audience === 'all' ? { $in: ['trainer', 'student'] } : audience === 'trainers' ? 'trainer' : 'student';
  const ids = (await User.find(filter).select('_id')).map((u) => u._id);
  if (!ids.length) throw new ApiError(400, 'No recipients match this audience');
  const batchId = crypto.randomUUID();
  await notifyUsers(ids, { title, body, type: 'admin_message', sender: req.user._id, batchId, audience: label });
  await logActivity(req.user, 'notification_send', { entity: 'notification', entityId: batchId, detail: `${title} → ${label} (${ids.length})` });
  res.status(201).json({ batchId, recipients: ids.length });
}));

adminNotifications.get('/', asyncHandler(async (req, res) => {
  const rows = await Notification.aggregate([
    { $match: { batchId: { $ne: '' }, type: 'admin_message' } },
    { $group: { _id: '$batchId', title: { $first: '$title' }, body: { $first: '$body' }, audience: { $first: '$audience' }, sentAt: { $min: '$createdAt' }, recipients: { $sum: 1 }, read: { $sum: { $cond: [{ $ne: ['$readAt', null] }, 1, 0] } } } },
    { $sort: { sentAt: -1 } }, { $limit: 200 },
  ]);
  res.json({ items: rows.map((r) => ({ batchId: r._id, ...r, _id: undefined })) });
}));

adminNotifications.delete('/:batchId', asyncHandler(async (req, res) => {
  const docs = await Notification.find({ batchId: req.params.batchId }).select('recipient');
  if (!docs.length) throw new ApiError(404, 'Notification not found');
  await Notification.deleteMany({ batchId: req.params.batchId });
  docs.forEach((d) => emitToUser(String(d.recipient), 'notification:removed', { batchId: req.params.batchId }));
  await logActivity(req.user, 'notification_delete', { entity: 'notification', entityId: req.params.batchId });
  res.json({ ok: true, removed: docs.length });
}));

export default router;
