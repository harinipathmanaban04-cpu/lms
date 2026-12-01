import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { uploadImage, cleanup } from '../middleware/upload.js';
import { asyncHandler, validate, ApiError } from '../utils/http.js';
import { persistPublicImage, deletePublicImage } from '../services/storage.js';
import { logActivity } from '../services/activity.js';
import { publicUser } from './auth.js';
import { Team, Course } from '../models/Course.js';

const router = Router();
router.use(authenticate);

export const passwordRule = z.string().min(8, 'Password must be at least 8 characters').regex(/[a-z]/, 'Password needs a lowercase letter').regex(/[A-Z]/, 'Password needs an uppercase letter').regex(/\d/, 'Password needs a number');

router.get('/', asyncHandler(async (req, res) => {
  const out = { user: await publicUser(req.user) };
  if (req.user.role === 'trainer') {
    out.courses = await Course.find({ trainer: req.user._id }).select('title code image');
    const teams = await Team.find({ trainer: req.user._id }).populate('students', 'name email avatar');
    out.teams = teams.map((t) => ({ _id: t._id, name: t.name, studentCount: t.students.length }));
    out.studentCount = teams.reduce((s, t) => s + t.students.length, 0);
  }
  if (req.user.role === 'student') {
    const team = await Team.findOne({ students: req.user._id }).populate('trainer', 'name email phone avatar');
    out.trainer = team?.trainer || null;
    out.team = team ? { _id: team._id, name: team.name } : null;
    out.courses = team?.trainer ? await Course.find({ trainer: team.trainer._id, status: 'active' }).select('title code image') : [];
  }
  res.json(out);
}));

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(120),
  phone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, 'Phone may only contain digits, spaces, + - ( )').optional().default(''),
});
router.patch('/', validate(profileSchema), asyncHandler(async (req, res) => {
  req.user.name = req.body.name;
  req.user.phone = req.body.phone;
  await req.user.save();
  await logActivity(req.user, 'profile_update', { entity: 'user', entityId: req.user._id });
  res.json({ user: await publicUser(req.user) });
}));

router.post('/avatar', (req, res, next) => uploadImage(req, res, next), asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Choose an image to upload');
  const prevAvatar = req.user.avatar;
  try {
    req.user.avatar = await persistPublicImage(req.file, { userId: req.user._id, kind: 'avatar' });
  } catch (e) {
    await cleanup(req.file);
    throw e;
  }
  await req.user.save();
  if (prevAvatar && prevAvatar !== req.user.avatar) await deletePublicImage(prevAvatar);
  res.json({ user: await publicUser(req.user) });
}));

// The brief places "Change Password" only in the Super Admin profile.
const pwSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: passwordRule, confirmPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });
router.post('/password', requireRole('admin'), validate(pwSchema), asyncHandler(async (req, res) => {
  const u = await User.findById(req.user._id).select('+passwordHash');
  if (!(await u.verifyPassword(req.body.currentPassword))) throw new ApiError(400, 'Current password is incorrect');
  if (req.body.currentPassword === req.body.newPassword) throw new ApiError(400, 'Choose a password different from the current one');
  u.passwordHash = await User.hash(req.body.newPassword);
  await u.save();
  await logActivity(req.user, 'password_change', { entity: 'user', entityId: u._id });
  res.json({ ok: true });
}));

export default router;
