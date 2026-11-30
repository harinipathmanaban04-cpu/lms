import { ActivityLog } from '../models/Comms.js';
import { emitToAdmins } from './realtime.js';

export async function logActivity(user, action, { entity = '', entityId = '', detail = '', ip = '' } = {}) {
  try {
    const doc = await ActivityLog.create({
      user: user?._id || null,
      userName: user?.name || 'System',
      role: user?.role || 'system',
      action, entity, entityId: entityId ? String(entityId) : '', detail, ip,
    });
    emitToAdmins('activity:new', doc.toJSON());
    return doc;
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.warn('activity log failed', e.message);
  }
}
