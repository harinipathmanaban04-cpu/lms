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
import { deleteTrainerSafely, getTrainerDeletionImpact } from '../services/trainerDeletion.js';
import { runInTransaction } from '../utils/tx.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

const deletingUsers = new Set();

function assertManageableAccount(user, reqUser) {
  if (!user) throw new ApiError(404, 'Account not found or already deleted', 'ACCOUNT_NOT_FOUND');
  if (user.role === 'admin' || String(user._id) === String(reqUser?._id)) {
    throw new ApiError(403, 'Administrative and system accounts cannot be modified or deleted', 'PROTECTED_ACCOUNT');
  }
}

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
    if (u.role === 'trainer') o.teamCount = teams.filter((x) => x.trainer && String(x.trainer._id) === String(u._id)).length;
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
  assertManageableAccount(user, req.user);
  if (user.status === req.body.status) {
    if (user.status === 'inactive') disconnectUser(String(user._id));
    return res.json({ user: user.toJSON(), unchanged: true });
  }
  user.status = req.body.status;
  await user.save();
  if (user.status === 'inactive') {
    emitToUser(user._id, 'account:deactivated', { message: 'Your account has been deactivated by the administrator.' });
    setTimeout(() => disconnectUser(String(user._id)), 150);
  }
  await logActivity(req.user, user.status === 'active' ? 'account_activate' : 'account_deactivate', { entity: 'user', entityId: user._id, detail: user.name });
  res.json({ user: user.toJSON() });
}));

router.get('/:id/deletion-impact', asyncHandler(async (req, res) => {
  const user = await User.findById(mustId(req.params.id));
  assertManageableAccount(user, req.user);
  if (user.role !== 'trainer') return res.json({ role: user.role, counts: {}, activeTrainers: [] });
  const impact = await getTrainerDeletionImpact(user._id);
  res.json({ role: 'trainer', trainer: user.toJSON(), ...impact });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = mustId(req.params.id);
  if (deletingUsers.has(id)) {
    throw new ApiError(409, 'Account deletion is already in progress', 'DELETION_IN_PROGRESS');
  }
  deletingUsers.add(id);
  try {
    const user = await User.findById(id);
    assertManageableAccount(user, req.user);
    if (user.role === 'trainer') {
      const reassignToTrainerId = req.body?.reassignToTrainerId || req.query?.reassignToTrainerId || null;
      const result = await runInTransaction((session) =>
        deleteTrainerSafely({
          trainerUser: user,
          adminUser: req.user,
          reassignToTrainerId,
          session,
        })
      );
      return res.json(result);
    }

    const filesToDelete = [];
    let notifyTrainerIds = [];
    await runInTransaction(async (session) => {
      const sOpt = session ? { session } : undefined;
      const updArgs = (filter, update) => (sOpt ? [filter, update, sOpt] : [filter, update]);
      const delArgs = (filter) => (sOpt ? [filter, sOpt] : [filter]);
      const withSession = (q) => (session && q && typeof q.session === 'function' ? q.session(session) : q);

      await Team.updateMany(...updArgs({ students: user._id }, { $pull: { students: user._id } }));
      await Assignment.updateMany(...updArgs({ assignedStudents: user._id }, { $pull: { assignedStudents: user._id } }));
      await Quiz.updateMany(...updArgs({ assignedStudents: user._id }, { $pull: { assignedStudents: user._id } }));

      const subs = await withSession(AssignmentSubmission.find({ student: user._id })).select('files history');
      for (const s of subs) {
        for (const f of s.files || []) filesToDelete.push(f);
        for (const h of s.history || []) {
          for (const f of h.files || []) filesToDelete.push(f);
        }
      }

      await Promise.all([
        VideoProgress.deleteMany(...delArgs({ student: user._id })),
        QuizAttempt.deleteMany(...delArgs({ student: user._id })),
        Attendance.deleteMany(...delArgs({ student: user._id })),
        Certificate.deleteMany(...delArgs({ student: user._id })),
        AssignmentSubmission.deleteMany(...delArgs({ student: user._id })),
      ]);

      const convs = await withSession(Conversation.find({ student: user._id })).select('_id trainer');
      const convIds = convs.map((c) => c._id);
      notifyTrainerIds = convs.map((c) => c.trainer).filter(Boolean);
      const attMsgs = convIds.length
        ? await withSession(Message.find({ conversation: { $in: convIds }, 'attachment.key': { $exists: true } })).select('attachment')
        : [];
      for (const m of attMsgs) {
        filesToDelete.push({ ...m.attachment.toObject(), provider: m.attachment.provider || 'local' });
      }
      await Message.deleteMany(...delArgs({ conversation: { $in: convIds } }));
      await Conversation.deleteMany(...delArgs({ student: user._id }));
      await Notification.deleteMany(...delArgs({ recipient: user._id }));
      await (sOpt ? user.deleteOne(sOpt) : user.deleteOne());
    });

    if (filesToDelete.length) {
      await Promise.all(filesToDelete.map((f) => deleteStored(f).catch(() => {})));
    }
    if (notifyTrainerIds.length) {
      emitToUsers(notifyTrainerIds, 'assignment:changed', { type: 'student_removed', studentId: String(user._id) });
    }
    disconnectUser(String(user._id));
    await logActivity(req.user, 'account_delete', { entity: 'user', entityId: user._id, detail: `${user.role}: ${user.name}` });
    res.json({ ok: true, deletedId: String(user._id), role: user.role });
  } finally {
    deletingUsers.delete(id);
  }
}));

export default router;
