import { Notification } from '../models/Comms.js';
import { emitToUser } from './realtime.js';
import { isId } from '../utils/http.js';

/** Persists one notification per recipient in MongoDB, then pushes it live over Socket.IO. */
export async function notifyUsers(recipientIds, { title, body = '', type = 'general', link = '', sender = null, batchId = '', audience = '' }) {
  // AUDIT FIX: Safely extract ObjectId strings from raw IDs or populated docs and validate ObjectIds before atomic insertMany
  const ids = [...new Set((recipientIds || []).filter(Boolean).map((r) => String(r?._id || r)).filter(isId))];
  if (!ids.length) return [];
  const docs = await Notification.insertMany(ids.map((recipient) => ({ recipient, sender, title, body, type, link, batchId, audience })), { ordered: true });
  docs.forEach((d) => emitToUser(String(d.recipient), 'notification:new', d.toJSON()));
  return docs;
}
