import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { User } from '../models/User.js';
import { Team, Course } from '../models/Course.js';
import { Video, VideoProgress, QuizAttempt, Quiz, StudyMaterial, Certificate, Assignment, AssignmentSubmission } from '../models/Learning.js';
import { Conversation, Message, Notification, Attendance, LiveClass } from '../models/Comms.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError, mustId, pageParams, paged, escapeRegex } from '../utils/http.js';
import { passwordRule } from './profile.js';
import { logActivity } from '../services/activity.js';
import { emitToUser, emitToUsers } from '../services/realtime.js';
import { disconnectUser, isOnline } from '../sockets/index.js';
import { deleteStored } from '../services/storage.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

export const generatePassword = () => {
  const pick = (s) => s[crypto.randomInt(0, s.length)];
  const all = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const chars = [pick('ABCDEFGHJKMNPQRSTUVWXYZ'), pick('abcdefghjkmnpqrstuvwxyz'), pick('23456789'), ...Array.from({ length: 7 }, () => pick(all))];
  return chars.sort(() => crypto.randomInt(0, 3) - 1).join('');
};

const phone = z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, 'Phone may only contain digits, spaces, + - ( )').optional().default('');
const createSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone,
  role: z.enum(['trainer', 'student']),
  password: passwordRule.optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: phone.optional(),
  password: passwordRule.optional(),
});

const withTeam = async (users) => {
  const ids = users.map((u) => u._id);
  const teams = await Team.find({ $or: [{ students: { $in: ids } }, { trainer: { $in: ids } }] }).populate('trainer', 'name').lean();
  return users.map((u) => {
    const o = u.toJSON();
    o.online = isOnline(u._id);
    if (u.role === 'student') {
      const t = teams.find((x) => x.students.some((s) => String(s) === String(u._id)));
      o.team = t ? { _id: t._id, name: t.name, trainer: t.trainer } : null;
    }
    if (u.role === 'trainer') o.teamCount = teams.filter((x) => String(x.trainer._id) === String(u._id)).length;
    return o;
  });
};

router.get('/', asyncHandler(async (req, res) => {
  const { role, status, q } = req.query;
  const p = pageParams(req.query);
  const filter = { role: role && ['admin', 'trainer', 'student'].includes(role) ? role : { $in: ['trainer', 'student'] } };
  if (['active', 'inactive'].includes(status)) filter.status = status;
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ name: rx }, { email: rx }, { phone: rx }]; }
  const [users, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), User.countDocuments(filter)]);
  res.json({ ...paged(await withTeam(users), total, p), counts: {
    trainers: await User.countDocuments({ role: 'trainer' }), students: await User.countDocuments({ role: 'student' }),
    active: await User.countDocuments({ role: { $in: ['trainer', 'student'] }, status: 'active' }), inactive: await User.countDocuments({ role: { $in: ['trainer', 'student'] }, status: 'inactive' }),
  } });
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const { password, ...rest } = req.body;
  const plain = password || generatePassword();
  const user = await User.create({ ...rest, passwordHash: await User.hash(plain), createdBy: req.user._id });
  await logActivity(req.user, 'account_create', { entity: 'user', entityId: user._id, detail: `${user.role}: ${user.name} <${user.email}>` });
  res.status(201).json({ user: user.toJSON(), credentials: { email: user.email, password: plain, generated: !password } });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id));
  if (!user || user.role === 'admin') throw new ApiError(404, 'Account not found');
  res.json({ user: (await withTeam([user]))[0] });
}));

router.patch('/:id', validate(updateSchema), asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id)).select('+passwordHash');
  if (!user || user.role === 'admin') throw new ApiError(404, 'Account not found');
  const { password, ...rest } = req.body;
  Object.assign(user, rest);
  if (password) user.passwordHash = await User.hash(password);
  await user.save();
  await logActivity(req.user, 'account_update', { entity: 'user', entityId: user._id, detail: `${user.name}${password ? ' (password reset)' : ''}` });
  res.json({ user: user.toJSON() });
}));

router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id)).select('+passwordHash');
  if (!user || user.role === 'admin') throw new ApiError(404, 'Account not found');
  const plain = generatePassword();
  user.passwordHash = await User.hash(plain);
  await user.save();
  await logActivity(req.user, 'password_reset', { entity: 'user', entityId: user._id, detail: user.email });
  res.json({ credentials: { email: user.email, password: plain } });
}));

router.patch('/:id/status', validate(z.object({ status: z.enum(['active', 'inactive']) })), asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id));
  if (!user || user.role === 'admin') throw new ApiError(404, 'Account not found');
  user.status = req.body.status;
  await user.save();
  if (user.status === 'inactive') {
    emitToUser(user._id, 'account:deactivated', { message: 'Your account has been deactivated by the administrator.' });
    setTimeout(() => disconnectUser(String(user._id)), 150);
  }
  await logActivity(req.user, user.status === 'active' ? 'account_activate' : 'account_deactivate', { entity: 'user', entityId: user._id, detail: user.name });
  res.json({ user: user.toJSON() });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id));
  if (!user || user.role === 'admin') throw new ApiError(404, 'Account not found');
  if (user.role === 'trainer') {
    if (await Video.exists({ trainer: user._id })) throw new ApiError(409, 'This trainer has uploaded course content. Deactivate the account instead of deleting it.');
    const teams = await Team.find({ trainer: user._id });
    const affected = teams.flatMap((t) => t.students);
    await Team.deleteMany({ trainer: user._id });
    await Course.updateMany({ trainer: user._id }, { $set: { trainer: null } });
    await Quiz.deleteMany({ trainer: user._id });
    const mats = await StudyMaterial.find({ trainer: user._id }).select('file');
    await Promise.all(mats.map((m) => deleteStored(m.file)));
    await StudyMaterial.deleteMany({ trainer: user._id });
    const assignments = await Assignment.find({ trainer: user._id }).select('_id referenceFiles');
    const aIds = assignments.map((a) => a._id);
    const aSubs = aIds.length ? await AssignmentSubmission.find({ assignment: { $in: aIds } }).select('files history') : [];
    for (const a of assignments) await Promise.all((a.referenceFiles || []).map((f) => deleteStored(f)));
    for (const s of aSubs) {
      await Promise.all((s.files || []).map((f) => deleteStored(f)));
      for (const h of s.history || []) await Promise.all((h.files || []).map((f) => deleteStored(f)));
    }
    if (aIds.length) await AssignmentSubmission.deleteMany({ assignment: { $in: aIds } });
    await Assignment.deleteMany({ trainer: user._id });
    const classes = await LiveClass.find({ trainer: user._id }).select('_id');
    if (classes.length) await Attendance.deleteMany({ liveClass: { $in: classes.map((c) => c._id) } });
    await LiveClass.deleteMany({ trainer: user._id });
    const convs = await Conversation.find({ trainer: user._id }).select('_id');
    const convIds = convs.map((c) => c._id);
    const attMsgs = convIds.length ? await Message.find({ conversation: { $in: convIds }, 'attachment.key': { $exists: true } }).select('attachment') : [];
    await Promise.all(attMsgs.map((m) => deleteStored({ ...m.attachment.toObject(), provider: m.attachment.provider || 'local' })));
    await Message.deleteMany({ conversation: { $in: convIds } });
    await Conversation.deleteMany({ trainer: user._id });
    emitToUsers(affected, 'assignment:changed', { type: 'trainer_removed' });
  } else {
    await Team.updateMany({ students: user._id }, { $pull: { students: user._id } });
    await Assignment.updateMany({ assignedStudents: user._id }, { $pull: { assignedStudents: user._id } });
    await Quiz.updateMany({ assignedStudents: user._id }, { $pull: { assignedStudents: user._id } });
    const subs = await AssignmentSubmission.find({ student: user._id }).select('files history');
    for (const s of subs) {
      await Promise.all((s.files || []).map((f) => deleteStored(f)));
      for (const h of s.history || []) await Promise.all((h.files || []).map((f) => deleteStored(f)));
    }
    await Promise.all([
      VideoProgress.deleteMany({ student: user._id }),
      QuizAttempt.deleteMany({ student: user._id }),
      Attendance.deleteMany({ student: user._id }),
      Certificate.deleteMany({ student: user._id }),
      AssignmentSubmission.deleteMany({ student: user._id }),
    ]);
    const convs = await Conversation.find({ student: user._id }).select('_id trainer');
    const convIds = convs.map((c) => c._id);
    const attMsgs = convIds.length ? await Message.find({ conversation: { $in: convIds }, 'attachment.key': { $exists: true } }).select('attachment') : [];
    await Promise.all(attMsgs.map((m) => deleteStored({ ...m.attachment.toObject(), provider: m.attachment.provider || 'local' })));
    await Message.deleteMany({ conversation: { $in: convIds } });
    await Conversation.deleteMany({ student: user._id });
    emitToUsers(convs.map((c) => c.trainer), 'assignment:changed', { type: 'student_removed', studentId: String(user._id) });
  }
  await Notification.deleteMany({ recipient: user._id });
  await user.deleteOne();
  disconnectUser(String(user._id));
  await logActivity(req.user, 'account_delete', { entity: 'user', entityId: user._id, detail: `${user.role}: ${user.name}` });
  res.json({ ok: true });
}));

export default router;
