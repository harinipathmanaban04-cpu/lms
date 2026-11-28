import { ActivityLog } from '../models/Comms.js';
import { emitToAdmins } from './realtime.js';

const SENSITIVE_KEYS = new Set(['password', 'passwordhash', 'token', 'mediatoken', 'secret', 'text', 'body', 'message']);

function inferModule(action = '', entity = '') {
  const s = `${action} ${entity}`.toLowerCase();
  if (s.includes('login') || s.includes('logout') || s.includes('password') || s.includes('auth')) return 'auth';
  if (s.includes('user') || s.includes('trainer') || s.includes('student') || s.includes('profile')) return 'users';
  if (s.includes('team')) return 'teams';
  if (s.includes('course')) return 'courses';
  if (s.includes('video')) return 'videos';
  if (s.includes('quiz') || s.includes('attempt')) return 'quizzes';
  if (s.includes('assignment') || s.includes('submission')) return 'assignments';
  if (s.includes('live') || s.includes('attendance')) return 'live';
  if (s.includes('certificate')) return 'certificates';
  if (s.includes('chat')) return 'chat';
  if (s.includes('notif')) return 'notifications';
  if (s.includes('material')) return 'materials';
  if (s.includes('report')) return 'reports';
  return 'system';
}

function sanitizeMetadata(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const clean = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) continue;
    if (v !== undefined && typeof v !== 'function') clean[k] = v;
  }
  return clean;
}

export async function logActivity(user, action, { entity = '', entityId = '', detail = '', ip = '', module = '', metadata = {}, status = 'success' } = {}) {
  try {
    const resolvedModule = module || inferModule(action, entity);
    const doc = await ActivityLog.create({
      user: user?._id || null,
      userName: user?.name || 'System',
      role: user?.role || 'system',
      action,
      module: resolvedModule,
      entity,
      entityId: entityId ? String(entityId) : '',
      detail,
      metadata: sanitizeMetadata(metadata),
      status: ['success', 'failed', 'info'].includes(status) ? status : 'success',
      ip,
    });
    const json = doc.toJSON();
    emitToAdmins('activity:new', json);
    emitToAdmins('reports:update', { action, module: resolvedModule, at: doc.at });
    return doc;
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.warn('activity log failed', e.message);
  }
}
