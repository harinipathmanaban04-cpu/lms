import { sendMessage, markRead, resolvePair, markDeliveredOnConnect } from '../services/chat.js';
import { emitToUser } from '../services/realtime.js';

export function registerChatSocket(_io, socket) {
  const me = socket.data?.user;
  if (!me) return;

  let tokens = 20;
  const refill = setInterval(() => { tokens = Math.min(20, tokens + 2); }, 1000);
  socket.on('disconnect', () => clearInterval(refill));
  if (me.role !== 'admin') markDeliveredOnConnect(me).catch(() => {});

  // Only message sends consume the send budget; typing / read receipts are cheap and throttled separately.
  const guard = (fn, { cost = 1 } = {}) => async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (cost) {
        if (tokens < cost) return reply({ ok: false, message: 'You are sending messages too quickly' });
        tokens -= cost;
      }
      const result = await fn(payload || {});
      reply({ ok: true, ...(result || {}) });
    } catch (e) {
      console.error('[Socket Chat Error]', e.message || e);
      if (e.stack && (!e.status || e.status >= 500)) {
        console.error(e.stack);
      }
      // AUDIT FIX: Mask internal 5xx error messages on socket acks like attendance.js and error.js
      const userMessage = e.status && e.status < 500 ? e.message : 'Could not complete the request';
      reply({ ok: false, message: userMessage, status: e.status || 500 });
    }
  };

  socket.on('chat:send', guard(async ({ toUserId, courseId, text, clientId }) => {
    if (!toUserId) throw new Error('Recipient ID is required');
    const r = await sendMessage(me, {
      toUserId,
      courseId: courseId ? String(courseId) : null,
      text,
      clientId: typeof clientId === 'string' ? clientId.slice(0, 64) : undefined,
    });
    return { message: r.message, duplicate: Boolean(r.duplicate), conversationId: r.conversationId };
  }));

  socket.on('chat:read', guard(async (payload) => markRead(me, payload || {}), { cost: 0 }));

  let lastTyping = 0;
  socket.on('chat:typing', guard(async ({ toUserId, courseId, typing }) => {
    if (!toUserId) return {};
    if (Date.now() - lastTyping < 700) return {}; // drop bursts silently
    lastTyping = Date.now();
    try {
      await resolvePair(me, toUserId, courseId);
      emitToUser(toUserId, 'chat:typing', { fromUserId: String(me._id), courseId, typing: Boolean(typing) });
    } catch {
      // Ignore unauthorized typing pings
    }
    return {};
  }, { cost: 0 }));
}
