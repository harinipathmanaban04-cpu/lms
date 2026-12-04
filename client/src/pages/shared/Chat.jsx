import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send, Paperclip, Smile, Search, ArrowLeft, Check, CheckCheck, FileText, Archive, Download, MessageSquare, X, Image as ImageIcon, Clock, AlertCircle, BookOpen } from 'lucide-react';
import { api, mediaUrl } from '../../services/api.js';
import { emitAck, getSocket, isSocketConnected } from '../../socket/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useSocketEvent } from '../../hooks/useApi.js';
import { Avatar, EmptyState, PageLoader, cx } from '../../components/ui.jsx';
import { bytes, fmtDate, fmtTime } from '../../utils/format.js';

const EMOJI = ['😀', '😁', '😂', '🙂', '😊', '😍', '🤔', '😅', '😭', '😎', '🙏', '👍', '👏', '🙌', '💡', '✅', '❌', '❓', '❗', '🔥', '⭐', '🎉', '📚', '📝', '💻', '🌱', '☀️', '⚡', '🔋', '🛠️', '👋', '💬'];
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const convKey = (c) => (c ? `${c.peer._id}_${c.course?._id || 'general'}` : '');

function Ticks({ m, onRetry }) {
  if (m.failed) {
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onRetry?.(m); }}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-200 hover:text-white bg-rose-600/90 px-1.5 py-0.5 rounded transition cursor-pointer"
        title="Failed to send. Click to retry."
      >
        <AlertCircle className="h-3 w-3" />
        <span>Retry</span>
      </button>
    );
  }
  if (m.sending) return <Clock className="h-3 w-3 opacity-70 animate-spin" title="Sending…" />;
  if (m.readAt) return <CheckCheck className="h-3.5 w-3.5 text-sky-300" title={`Read ${fmtTime(m.readAt)}`} />;
  if (m.deliveredAt) return <CheckCheck className="h-3.5 w-3.5 opacity-80" title={`Delivered ${fmtTime(m.deliveredAt)}`} />;
  return <Check className="h-3.5 w-3.5 opacity-70" title="Sent" />;
}

function Bubble({ m, mine, onRetry }) {
  const a = m.attachment;
  const isZip = a?.name && /\.(zip|rar|7z|tar|gz)$/i.test(a.name);

  return (
    <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={cx('max-w-[78%] rounded-2xl px-3.5 py-2 shadow-xs', mine ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white rounded-br-md' : 'bg-white text-[#142B38] rounded-bl-md border border-[#DFECEB]')}>
        {a?.kind === 'image' && (
          <a href={mediaUrl(a.url)} target="_blank" rel="noreferrer">
            <img src={mediaUrl(a.url)} alt={a.name} className="rounded-xl mb-1.5 max-h-60 w-auto object-cover" loading="lazy" />
          </a>
        )}
        {a?.kind === 'file' && (
          <a href={mediaUrl(a.url, '&download=1')} target="_blank" rel="noreferrer" className={cx('flex items-center gap-3 rounded-xl p-2.5 mb-1.5 transition', mine ? 'bg-white/15 hover:bg-white/25' : 'bg-[#F1FAF9] hover:bg-[#E6F5F4]')}>
            {isZip ? <Archive className="h-8 w-8 shrink-0 text-amber-500" /> : <FileText className="h-8 w-8 shrink-0 text-[#078F91]" />}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold truncate max-w-[200px]">{a.name}</span>
              <span className="block text-[11px] opacity-70">{bytes(a.size)}</span>
            </span>
            <Download className="h-4 w-4 shrink-0 opacity-80" />
          </a>
        )}
        {m.text && <p className="text-sm whitespace-pre-wrap break-words">{m.text}</p>}
        <div className={cx('text-[10px] mt-0.5 flex items-center justify-end gap-1.5', mine ? 'text-white/70' : 'text-[#667984]')}>
          <span>{fmtTime(m.createdAt)}</span>
          {mine && <Ticks m={m} onRetry={onRetry} />}
        </div>
      </div>
    </div>
  );
}

export default function Chat({ role }) {
  const { user } = useAuth();
  const toast = useToast();
  const [convs, setConvs] = useState(null);
  const [activeKey, setActiveKey] = useState(null);
  const [thread, setThread] = useState({ messages: [], peer: null, course: null, conversationId: null, hasMore: false, loading: false });
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);
  const [typing, setTyping] = useState(false);
  const [online, setOnline] = useState(new Set());
  const [file, setFile] = useState(null);
  const endRef = useRef(null);
  const curRef = useRef(null);
  const threadRef = useRef(null);
  const typingTimer = useRef(null);

  const cur = useMemo(() => (convs || []).find((c) => convKey(c) === activeKey), [convs, activeKey]);
  curRef.current = cur;
  threadRef.current = thread;

  const loadConvs = useCallback(() => api.get('/chat/conversations').then((r) => {
    setConvs(r.items || []);
    return r.items || [];
  }).catch((e) => toast.error(e.message)), [toast]);

  useEffect(() => {
    loadConvs().then((l) => {
      if (l?.length && window.innerWidth >= 1024) {
        setActiveKey(convKey(l[0]));
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = getSocket();
    if (!s) return undefined;
    const snap = (p) => setOnline(new Set(p.online || []));
    s.on('presence:snapshot', snap);
    return () => s.off('presence:snapshot', snap);
  }, []);

  useSocketEvent('presence:update', (p) => setOnline((o) => {
    const n = new Set(o);
    p.online ? n.add(p.userId) : n.delete(p.userId);
    return n;
  }));

  const openThread = useCallback(async (conversationItem) => {
    if (!conversationItem) return;
    setThread((t) => ({ ...t, loading: true, messages: [] }));
    try {
      const peerId = conversationItem.peer._id;
      const courseId = conversationItem.course?._id;
      const r = await api.get(`/chat/with/${peerId}`, { courseId });
      setThread({
        messages: r.messages || [],
        peer: r.peer,
        course: r.course,
        conversationId: r.conversationId,
        hasMore: r.hasMore,
        loading: false,
      });
      await emitAck('chat:read', { peerId, courseId, conversationId: r.conversationId });
      setConvs((l) => l?.map((c) => (convKey(c) === convKey(conversationItem) ? { ...c, unread: 0 } : c)));
    } catch (e) {
      toast.error(e.message);
      setThread((t) => ({ ...t, loading: false }));
    }
  }, [toast]);

  useEffect(() => {
    if (cur) openThread(cur);
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [thread.messages.length, activeKey]);

  useEffect(() => {
    const s = getSocket();
    const h = () => {
      loadConvs();
      if (curRef.current) openThread(curRef.current);
    };
    s?.on('connect', h);
    return () => s?.off('connect', h);
  }, [loadConvs, openThread]);

  useSocketEvent('chat:message', ({ message, trainerId, studentId, courseId, conversationId }) => {
    const current = curRef.current;
    const peer = role === 'trainer' ? studentId : trainerId;
    const mine = String(message.sender) === String(user._id);

    const matchesThread = current && (
      (conversationId && threadRef.current?.conversationId && String(conversationId) === String(threadRef.current.conversationId)) ||
      (String(current.peer._id) === String(peer) && (!current.course?._id || !courseId || String(current.course._id) === String(courseId)))
    );

    if (matchesThread) {
      setThread((t) => {
        const exists = t.messages.some((m) => m._id === message._id || (message.clientId && m.clientId === message.clientId));
        const updatedMessages = exists
          ? t.messages.map((m) => (m.clientId && m.clientId === message.clientId ? message : m))
          : [...t.messages, message];

        return {
          ...t,
          conversationId: conversationId || t.conversationId,
          messages: updatedMessages,
        };
      });
      if (!mine) {
        emitAck('chat:read', { peerId: peer, courseId, conversationId });
      }
    }
    loadConvs();
  });

  useSocketEvent('chat:read', ({ conversationId, readerId, readAt }) => {
    if (readerId !== user._id) {
      setThread((t) => ({
        ...t,
        messages: t.messages.map((m) => (String(m.sender) === String(user._id) && !m.readAt ? { ...m, readAt, deliveredAt: m.deliveredAt || readAt } : m)),
      }));
    }
  });

  useSocketEvent('chat:delivered', () => {
    setThread((t) => ({
      ...t,
      messages: t.messages.map((m) => (String(m.sender) === String(user._id) && !m.deliveredAt ? { ...m, deliveredAt: new Date().toISOString() } : m)),
    }));
  });

  useSocketEvent('chat:typing', ({ fromUserId, courseId, typing: tp }) => {
    const current = curRef.current;
    if (current && fromUserId === current.peer._id && String(courseId || '') === String(current.course?._id || '')) {
      setTyping(tp);
      if (tp) {
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(false), 3500);
      }
    }
  });

  useSocketEvent('chat:deleted', () => {
    toast.info('This conversation was removed by an administrator.');
    setThread({ messages: [], peer: null, course: null, conversationId: null, hasMore: false, loading: false });
    loadConvs().then((l) => setActiveKey(l?.[0] ? convKey(l[0]) : null));
  });

  const sendPayload = async (body, fileAttachment, targetClientId) => {
    if (!cur) return;
    const clientId = targetClientId || uid();

    try {
      if (fileAttachment) {
        const fd = new FormData();
        fd.append('toUserId', cur.peer._id);
        if (cur.course?._id) fd.append('courseId', cur.course._id);
        fd.append('text', body);
        fd.append('clientId', clientId);
        fd.append('file', fileAttachment);
        const r = await api.form('/chat/messages', fd);
        return { ok: true, message: r.message, conversationId: r.conversationId };
      }

      // Try Socket.IO emitAck first if connected
      if (isSocketConnected()) {
        const r = await emitAck('chat:send', {
          toUserId: cur.peer._id,
          courseId: cur.course?._id || null,
          text: body,
          clientId,
        }, 5000);

        if (r.ok && r.message) {
          return { ok: true, message: r.message, conversationId: r.conversationId };
        }
      }

      // Seamless REST API fallback if socket is disconnected or failed
      const res = await api.post('/chat/messages', {
        toUserId: cur.peer._id,
        courseId: cur.course?._id || null,
        text: body,
        clientId,
      });

      return { ok: true, message: res.message, conversationId: res.conversationId };
    } catch (err) {
      return { ok: false, message: err.message || 'Could not complete the request' };
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body && !file) return;
    if (!cur) return;

    const clientId = uid();
    const optimistic = {
      _id: `tmp-${clientId}`,
      clientId,
      sender: user._id,
      senderRole: role,
      text: body,
      createdAt: new Date().toISOString(),
      sending: true,
      attachment: file ? { kind: file.type.startsWith('image/') ? 'image' : 'file', name: file.name, size: file.size, url: URL.createObjectURL(file), local: true } : undefined,
    };

    setThread((t) => ({ ...t, messages: [...t.messages, optimistic] }));
    setText('');
    setEmoji(false);
    const pendingFile = file;
    setFile(null);

    const r = await sendPayload(body, pendingFile, clientId);
    if (r.ok && r.message) {
      setThread((t) => ({
        ...t,
        conversationId: r.conversationId || t.conversationId,
        messages: t.messages.map((m) => (m.clientId === clientId ? r.message : m)),
      }));
    } else {
      setThread((t) => ({
        ...t,
        messages: t.messages.map((m) => (m.clientId === clientId ? { ...m, sending: false, failed: true } : m)),
      }));
      toast.error(r.message || 'Could not complete the request');
    }
    loadConvs();
  };

  const retryMessage = async (failedMsg) => {
    if (!cur || !failedMsg) return;
    setThread((t) => ({
      ...t,
      messages: t.messages.map((m) => (m.clientId === failedMsg.clientId ? { ...m, sending: true, failed: false } : m)),
    }));

    const r = await sendPayload(failedMsg.text, null, failedMsg.clientId);
    if (r.ok && r.message) {
      setThread((t) => ({
        ...t,
        conversationId: r.conversationId || t.conversationId,
        messages: t.messages.map((m) => (m.clientId === failedMsg.clientId ? r.message : m)),
      }));
    } else {
      setThread((t) => ({
        ...t,
        messages: t.messages.map((m) => (m.clientId === failedMsg.clientId ? { ...m, sending: false, failed: true } : m)),
      }));
      toast.error(r.message || 'Retry failed');
    }
    loadConvs();
  };

  const lastTypingEmit = useRef(0);
  const onType = (v) => {
    setText(v);
    if (Date.now() - lastTypingEmit.current > 2000 && cur) {
      lastTypingEmit.current = Date.now();
      emitAck('chat:typing', { toUserId: cur.peer._id, courseId: cur.course?._id || null, typing: true }, 1500);
    }
  };

  const loadMore = async () => {
    const first = thread.messages[0];
    if (!first || !cur) return;
    const r = await api.get(`/chat/with/${cur.peer._id}`, { courseId: cur.course?._id, before: first.createdAt });
    setThread((t) => ({ ...t, messages: [...(r.messages || []), ...t.messages], hasMore: r.hasMore }));
  };

  const list = useMemo(() => (convs || []).filter((c) => {
    if (!q) return true;
    const query = q.toLowerCase();
    return c.peer.name.toLowerCase().includes(query) || (c.course?.title && c.course.title.toLowerCase().includes(query));
  }), [convs, q]);

  const grouped = useMemo(() => thread.messages.reduce((acc, m) => {
    const k = fmtDate(m.createdAt, { weekday: 'long', day: 'numeric', month: 'long' });
    (acc[k] ||= []).push(m);
    return acc;
  }, {}), [thread.messages]);

  if (!convs) return <PageLoader />;

  return (
    <div className="card card-accent-purple overflow-hidden h-[calc(100dvh-146px)] lg:h-[calc(100vh-150px)] min-h-[420px] lg:min-h-[520px] grid lg:grid-cols-[360px_1fr] w-full min-w-0 bg-white border border-[#DFECEB] shadow-xs">
      <aside className={cx('border-r border-[#DFECEB] flex flex-col min-h-0 bg-[#F1FAF9] min-w-0', activeKey && 'hidden lg:flex')}>
        <div className="p-4 border-b border-[#DFECEB]">
          <h2 className="font-extrabold text-lg mb-3 text-[#142B38]">{role === 'trainer' ? 'My Students' : 'Assigned Trainer'}</h2>
          <div className="relative">
            <Search className="h-4 w-4 text-[#667984] absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input pl-9 !py-2 bg-white text-[#142B38] border-[#DFECEB]" placeholder="Search by name or course…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search conversations" />
          </div>
        </div>

        <ul className="flex-1 overflow-y-auto scroll-thin p-2.5 space-y-1">
          {list.length === 0 && (
            <EmptyState
              variant="chat"
              compact
              title={role === 'student' ? 'No assigned courses yet' : 'No assigned students found'}
              text={role === 'student' ? 'Once you are enrolled in an active course with a trainer, you can message them here.' : 'Students assigned to your courses will appear here.'}
            />
          )}
          {list.map((c) => {
            const key = convKey(c);
            const isAct = activeKey === key;
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => setActiveKey(key)}
                  className={cx(
                    'w-full flex items-start gap-3 px-3.5 py-3 rounded-xl text-left transition-all cursor-pointer border',
                    isAct ? 'bg-[#E6F5F4] border-[#078F91]/40 text-[#142B38] shadow-xs' : 'hover:bg-white text-[#667984] border-transparent'
                  )}
                >
                  <div className="relative shrink-0 mt-0.5">
                    <Avatar user={c.peer} size={42} />
                    {online.has(c.peer._id) && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={cx('font-bold text-sm truncate', isAct ? 'text-[#078F91]' : 'text-[#142B38]')}>{c.peer.name}</p>
                      {c.lastMessage?.at && (
                        <span className={cx('text-[10px] shrink-0', isAct ? 'text-[#078F91]' : 'text-[#667984]')}>{fmtTime(c.lastMessage.at)}</span>
                      )}
                    </div>
                    {c.course && (
                      <p className={cx('text-[11px] font-semibold truncate mt-0.5', isAct ? 'text-[#078F91]' : 'text-[#667984]')}>
                        {c.course.title}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className={cx('text-xs truncate', isAct ? 'text-[#142B38] font-medium' : c.unread ? 'text-[#142B38] font-bold' : 'text-[#667984]')}>
                        {c.lastMessage?.text || 'No messages yet'}
                      </p>
                      {c.unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold grid place-items-center shrink-0 bg-[#FF704B] text-white">
                          {c.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className={cx('flex flex-col min-h-0 bg-[#F1FAF9] min-w-0', !activeKey && 'hidden lg:flex')}>
        {!activeKey || !cur ? (
          <div className="flex-1 grid place-items-center">
            <EmptyState
              variant="chat"
              title={role === 'student' && list.length === 0 ? 'No trainer assigned' : 'Select a conversation'}
              text={role === 'student' && list.length === 0 ? 'Once assigned to an active course, you can message your trainer in real time.' : 'Your course messages are private, secure, and delivered in real time.'}
            />
          </div>
        ) : (
          <>
            <header className="bg-white border-b border-[#DFECEB] px-4 py-3 flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <button className="lg:hidden h-9 w-9 grid place-items-center rounded-lg hover:bg-[#F1FAF9]" onClick={() => setActiveKey(null)} aria-label="Back to conversations">
                  <ArrowLeft className="h-5 w-5 text-[#142B38]" />
                </button>
                <div className="relative shrink-0">
                  <Avatar user={cur.peer} size={42} />
                  {online.has(cur.peer._id) && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" />}
                </div>
                <div className="min-w-0">
                  <p className="font-bold truncate text-[#142B38] text-base">{cur.peer.name}</p>
                  <p className="text-xs text-[#667984] truncate">
                    {typing ? <span className="text-[#078F91] font-semibold animate-pulse">typing…</span> : online.has(cur.peer._id) ? <span className="text-emerald-500 font-medium">Online</span> : cur.peer.email}
                  </p>
                </div>
              </div>

              {cur.course && (
                <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E9F7F6] border border-[#078F91]/25 text-xs font-semibold text-[#078F91] shrink-0 max-w-[45%]">
                  <BookOpen className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
                  <span className="truncate">{cur.course.title}</span>
                </div>
              )}
            </header>

            <div className="flex-1 overflow-y-auto scroll-thin px-4 py-4 space-y-2">
              {thread.loading && <PageLoader />}
              {thread.hasMore && (
                <div className="text-center py-2">
                  <button className="btn-ghost btn-sm" onClick={loadMore}>Load earlier messages</button>
                </div>
              )}
              {!thread.loading && thread.messages.length === 0 && (
                <div className="min-h-full flex items-center justify-center">
                  <EmptyState
                    variant="chat"
                    title="No messages yet"
                    text={role === 'student' ? `Send a message or doubt regarding ${cur.course?.title || 'your course'}.` : `Say hello to ${cur.peer.name}.`}
                  />
                </div>
              )}
              {Object.entries(grouped).map(([day, ms]) => (
                <div key={day} className="space-y-2">
                  <div className="flex justify-center">
                    <span className="text-[11px] font-semibold text-[#667984] bg-white border border-[#DFECEB] rounded-full px-3 py-1 shadow-xs">
                      {day}
                    </span>
                  </div>
                  {ms.map((m) => <Bubble key={m._id} m={m} mine={String(m.sender) === String(user._id)} onRetry={retryMessage} />)}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            <footer className="bg-white border-t border-[#DFECEB] p-3 relative">
              {file && (
                <div className="mb-2 flex items-center gap-2 rounded-xl bg-[#F1FAF9] px-3 py-2 text-sm border border-[#DFECEB]">
                  {file.type.startsWith('image/') ? <ImageIcon className="h-4 w-4 text-[#078F91]" /> : <FileText className="h-4 w-4 text-[#078F91]" />}
                  <span className="truncate flex-1 font-medium text-[#142B38]">{file.name}</span>
                  <span className="text-xs text-[#667984]">{bytes(file.size)}</span>
                  <button onClick={() => setFile(null)} aria-label="Remove attachment"><X className="h-4 w-4 text-[#667984] hover:text-[#142B38] cursor-pointer" /></button>
                </div>
              )}
              {emoji && (
                <div className="absolute bottom-[68px] left-2 sm:left-3 card shadow-pop p-2 grid grid-cols-6 sm:grid-cols-8 gap-0.5 max-w-[calc(100vw-2rem)] z-10 animate-pop border border-[#DFECEB] bg-white">
                  {EMOJI.map((e) => (
                    <button key={e} className="h-9 w-9 text-xl rounded-lg hover:bg-[#F1FAF9] grid place-items-center cursor-pointer" onClick={() => setText((t) => t + e)}>
                      {e}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <button type="button" className="h-11 w-11 grid place-items-center rounded-xl text-[#667984] hover:bg-[#F1FAF9] hover:text-[#142B38] cursor-pointer" onClick={() => setEmoji((e) => !e)} aria-label="Emoji">
                  <Smile className="h-5 w-5" />
                </button>
                <label className="h-11 w-11 grid place-items-center rounded-xl text-[#667984] hover:bg-[#F1FAF9] hover:text-[#142B38] cursor-pointer" aria-label="Attach file">
                  <Paperclip className="h-5 w-5" />
                  <input
                    type="file"
                    className="sr-only"
                    accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,.rar"
                    onChange={(e) => {
                      const f = e.target.files[0];
                      if (f && f.size > 25 * 1048576) toast.error('Files must be under 25 MB');
                      else setFile(f || null);
                      e.target.value = '';
                    }}
                  />
                </label>
                <textarea
                  rows={1}
                  className="input resize-none max-h-32 !rounded-2xl"
                  placeholder={`Message regarding ${cur.course?.title || 'course'}…`}
                  value={text}
                  onChange={(e) => onType(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  aria-label="Message"
                />
                <button
                  type="button"
                  className="h-11 w-11 grid place-items-center rounded-xl bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white hover:opacity-95 shadow-sm disabled:opacity-40 transition cursor-pointer"
                  disabled={!text.trim() && !file}
                  onClick={send}
                  aria-label="Send message"
                >
                  <Send className="h-5 w-5" />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
