import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { User } from '../models/User.js';
import { signAccess, signMedia, authenticate } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError } from '../utils/http.js';
import { logActivity } from '../services/activity.js';
import { trainerOfStudent } from '../services/access.js';
import { config } from '../config/env.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in a few minutes.' },
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password').max(200, 'Password is too long'),
  portal: z.enum(['admin', 'trainer', 'student', 'SPECIAL_UPLOAD_TRAINER']).optional(),
});

export async function publicUser(user) {
  const u = user.toJSON();
  if (user.role === 'student') {
    const t = await trainerOfStudent(user._id);
    if (t) u.teamName = t.team.name;
  }
  return u;
}

// Only accounts created by the Super Admin exist; there is no registration route anywhere in the API.
router.post('/login', loginLimiter, validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password, portal } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = user && (await user.verifyPassword(password));
  const origin = req.get('origin') || 'same-origin';
  if (!user || !ok || (portal && user.role !== portal)) {
    const reason = user && ok && portal && user.role !== portal ? `wrong portal (${portal})` : 'invalid credentials';
    if (!config.isTest) console.warn('[auth/login] failed', { origin, reason, status: 401 });
    await logActivity(null, 'login_failed', { detail: `login failed (${reason}): ${email}`, ip: req.ip });
    throw new ApiError(401, 'Invalid email or password');
  }
  if (user.status !== 'active') {
    if (!config.isTest) console.warn('[auth/login] blocked', { origin, role: user.role, status: 403 });
    await logActivity(user, 'login_blocked', { detail: 'inactive account', ip: req.ip });
    throw new ApiError(403, 'Your account is inactive. Please contact the administrator.', 'ACCOUNT_INACTIVE');
  }
  const now = new Date();
  // Capture firstLoginAt atomically once and never overwrite on subsequent logins
  if (!user.firstLoginAt) {
    await User.updateOne(
      { _id: user._id, firstLoginAt: null },
      { $set: { firstLoginAt: now, firstLoginCaptured: true } }
    );
    user.firstLoginAt = now;
    user.firstLoginCaptured = true;
  }
  user.lastLoginAt = now;
  user.lastActivityAt = now;
  await user.save();
  await logActivity(user, 'login', { detail: `Signed in as ${user.role}`, ip: req.ip });
  if (!config.isTest) console.info('[auth/login] success', { origin, role: user.role, status: 200 });
  res.json({ token: signAccess(user), mediaToken: signMedia(user), user: await publicUser(user) });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  res.json({ user: await publicUser(req.user), mediaToken: signMedia(req.user) });
}));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await logActivity(req.user, 'logout', { detail: 'Signed out', ip: req.ip });
  res.json({ ok: true });
}));

export default router;
