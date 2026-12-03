import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Pencil, XCircle, Trash2, Info, StopCircle, Users, Video, ExternalLink, Clock, CalendarDays, PlayCircle, LogOut, CheckCircle2, Search, CheckSquare, Square, Sliders, Repeat, UserCheck } from 'lucide-react';
import { api, API_BASE, session } from '../../services/api.js';
import { emitAck, getSocket } from '../../socket/socket.js';
import { useApi, useSocketEvent } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, Modal, Field, Select, StatusBadge, Badge, EmptyState, PageLoader, ErrorState, Tabs, Avatar, AvatarStack, DataTable, useConfirm, useAction, Spinner, cx } from '../../components/ui.jsx';
import CommonStudentSelector from '../../components/CommonStudentSelector.jsx';
import { fmtDate, fmtTime, humanSeconds } from '../../utils/format.js';
import { MEETING_PHASE } from '../../utils/jitsiLifecycle.js';

/* ---------------------------------------------------------------- JaaS (8x8.vc) Meet embed */
const jitsiScriptPromises = new Map();

function loadJitsi(scriptUrl, domain, timeoutMs = 15000) {
  const src = scriptUrl || `https://${domain}/external_api.js`;
  if (typeof window.JitsiMeetExternalAPI === 'function' && window.__jitsiScriptUrl === src) {
    return Promise.resolve();
  }
  if (jitsiScriptPromises.has(src)) {
    return jitsiScriptPromises.get(src);
  }
  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (typeof window.JitsiMeetExternalAPI === 'function') {
        window.__jitsiScriptUrl = src;
        resolve();
        return;
      }
      if (existing.dataset.loaded === '1') {
        jitsiScriptPromises.delete(src);
        reject(new Error(`Jitsi External API script loaded from ${domain} but window.JitsiMeetExternalAPI is missing.`));
        return;
      }
    }
    const s = existing || document.createElement('script');
    if (!existing) {
      s.src = src;
      s.async = true;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      jitsiScriptPromises.delete(src);
      if (!existing && s.parentNode) s.parentNode.removeChild(s);
      reject(new Error(`Timed out loading JaaS meeting script from ${domain}. Use Retry or “New tab”.`));
    }, timeoutMs);
    const onLoad = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      s.dataset.loaded = '1';
      if (typeof window.JitsiMeetExternalAPI !== 'function') {
        jitsiScriptPromises.delete(src);
        reject(new Error(`Jitsi External API did not initialize from ${domain}.`));
        return;
      }
      window.__jitsiScriptUrl = src;
      resolve();
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      jitsiScriptPromises.delete(src);
      if (!existing && s.parentNode) s.parentNode.removeChild(s);
      reject(new Error(`Could not load the JaaS meeting service (${domain}). Use “New tab” instead.`));
    };
    s.addEventListener('load', onLoad, { once: true });
    s.addEventListener('error', onError, { once: true });
    if (!existing) {
      document.body.appendChild(s);
    }
  });
  jitsiScriptPromises.set(src, promise);
  return promise;
}

export function JitsiRoom({ cls, domain, student, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const jitsiContainerRef = useRef(null);
  const sessionRef = useRef(null);
  const phaseRef = useRef(MEETING_PHASE.IDLE);
  const generationRef = useRef(0);
  const disposePromiseRef = useRef(null);
  const [phase, setPhase] = useState(MEETING_PHASE.IDLE);
  const [errorMsg, setErrorMsg] = useState('');
  const [tabUrl, setTabUrl] = useState(cls.meetingLink || '');
  const [attempt, setAttempt] = useState(0);
  const joined = useRef(false);

  const setLifecycle = (nextPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  };

  const markJoin = async () => {
    if (!student) return true;
    const r = await emitAck('attendance:join', { liveClassId: cls._id });
    if (r.ok) {
      joined.current = true;
      return true;
    }
    if (r.notConnected || r.timedOut) {
      try {
        await api.post(`/live/${cls._id}/join`, {}, { silent: true });
        joined.current = true;
        return true;
      } catch (e) {
        toast.error(e.message || 'Could not record attendance');
        return false;
      }
    }
    toast.error(r.message);
    return false;
  };
  const markLeave = () => {
    if (student && joined.current) {
      joined.current = false;
      emitAck('attendance:leave', { liveClassId: cls._id });
      try {
        const token = session.token;
        if (token) {
          fetch(`${API_BASE}/api/live/${cls._id}/leave`, {
            method: 'POST',
            keepalive: true,
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          }).catch(() => {});
        }
      } catch { /* ignore */ }
    }
  };

  const disposeSession = (targetSession = sessionRef.current) => {
    if (!targetSession || targetSession.disposed) {
      if (sessionRef.current === targetSession) sessionRef.current = null;
      return Promise.resolve();
    }
    if (disposePromiseRef.current) {
      return disposePromiseRef.current;
    }

    targetSession.disposed = true;
    const { api: jitsiApi, listeners } = targetSession;

    const run = () => {
      try {
        if (jitsiApi && Array.isArray(listeners) && typeof jitsiApi.removeEventListener === 'function') {
          for (const [eventName, handler] of listeners) {
            try {
              jitsiApi.removeEventListener(eventName, handler);
            } catch (err) {
              console.warn(`[JitsiRoom] Failed to remove ${eventName} listener:`, err);
            }
          }
          targetSession.listeners = [];
        }
        if (jitsiApi && typeof jitsiApi.dispose === 'function') {
          try {
            jitsiApi.dispose();
          } catch (err) {
            console.error('[JitsiRoom] Failed to dispose Jitsi instance:', err);
          }
        }
      } finally {
        if (sessionRef.current === targetSession) {
          sessionRef.current = null;
        }
        disposePromiseRef.current = null;
      }
    };

    const task = Promise.resolve();
    disposePromiseRef.current = task;
    run();
    return task;
  };

  const leaveMeeting = async ({ sendHangup = false } = {}) => {
    if (
      phaseRef.current === MEETING_PHASE.LEAVING ||
      phaseRef.current === MEETING_PHASE.DISPOSING ||
      phaseRef.current === MEETING_PHASE.DISPOSED
    ) {
      return;
    }
    generationRef.current += 1;
    setLifecycle(MEETING_PHASE.LEAVING);

    const active = sessionRef.current;
    if (sendHangup && active && !active.disposed && typeof active.api?.executeCommand === 'function') {
      try {
        if (typeof active.api.removeEventListener === 'function') {
          for (const [eventName, handler] of active.listeners || []) {
            active.api.removeEventListener(eventName, handler);
          }
          active.listeners = [];
        }
        active.api.executeCommand('hangup');
      } catch (err) {
        console.warn('[JitsiRoom] Hangup command failed during leave:', err);
      }
    }

    markLeave();
    setLifecycle(MEETING_PHASE.DISPOSING);
    await disposeSession(active);
    setLifecycle(MEETING_PHASE.DISPOSED);
    onClose();
  };

  const handleRetry = async () => {
    if (
      phaseRef.current === MEETING_PHASE.INITIALIZING ||
      phaseRef.current === MEETING_PHASE.REINITIALIZING ||
      phaseRef.current === MEETING_PHASE.LEAVING ||
      phaseRef.current === MEETING_PHASE.DISPOSING
    ) {
      return;
    }
    setErrorMsg('');
    setLifecycle(MEETING_PHASE.REINITIALIZING);
    await disposeSession();
    setAttempt((a) => a + 1);
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (!student) return;
    const hb = setInterval(async () => {
      if (joined.current) {
        const r = await emitAck('attendance:heartbeat', { liveClassId: cls._id });
        if (!r.ok && (r.notConnected || r.timedOut)) {
          api.post(`/live/${cls._id}/heartbeat`, {}, { silent: true }).catch(() => {});
        }
      }
    }, 15000);
    return () => clearInterval(hb);
  }, [cls._id, student]);

  useEffect(() => {
    if (!student) return;
    const handleUnload = () => {
      if (joined.current) {
        markLeave();
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [cls._id, student]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const gen = ++generationRef.current;
    let localSession = null;
    const isStale = () => gen !== generationRef.current || Boolean(localSession?.disposed);

    const handleJoined = async () => {
      if (isStale()) return;
      setLifecycle(MEETING_PHASE.JOINED);
      const ok = await markJoin();
      if (!ok && !isStale()) {
        await leaveMeeting({ sendHangup: true });
      }
    };

    const handleLeft = () => {
      if (isStale()) return;
      void leaveMeeting({ sendHangup: false });
    };

    const handleError = (err) => {
      if (isStale()) return;
      console.error('[JitsiRoom] Jitsi runtime error:', err);
    };

    (async () => {
      try {
        setErrorMsg('');
        setLifecycle(attempt > 0 ? MEETING_PHASE.REINITIALIZING : MEETING_PHASE.INITIALIZING);

        if (disposePromiseRef.current) {
          await disposePromiseRef.current;
        }
        if (sessionRef.current && !sessionRef.current.disposed) {
          await disposeSession(sessionRef.current);
        }
        if (gen !== generationRef.current) return;

        const tok = await api.post(`/live/${cls._id}/token`);
        if (gen !== generationRef.current) return;

        const activeDomain = tok.domain || domain || '8x8.vc';
        const activeRoom = tok.roomName || cls.roomName;
        if (!activeDomain || !activeRoom) {
          throw new Error('Meeting room configuration is incomplete.');
        }
        const activeTabUrl = tok.meetingUrl
          ? `${tok.meetingUrl}${tok.jwt ? `?jwt=${encodeURIComponent(tok.jwt)}` : ''}`
          : cls.meetingLink;
        setTabUrl(activeTabUrl);

        await loadJitsi(tok.scriptUrl, activeDomain);
        if (gen !== generationRef.current) return;

        const container = jitsiContainerRef.current;
        if (!container || !document.body.contains(container)) return;

        if (typeof window.JitsiMeetExternalAPI !== 'function') {
          throw new Error('Jitsi Meet API is unavailable in this browser.');
        }

        // Only Jitsi owns children inside jitsiContainerRef; clear any leftover orphan iframe safely before creating a fresh one.
        if (container.children.length > 0) {
          container.replaceChildren();
        }

        const instance = new window.JitsiMeetExternalAPI(activeDomain, {
          roomName: activeRoom,
          ...(tok.jwt ? { jwt: tok.jwt } : {}),
          parentNode: container,
          width: '100%',
          height: '100%',
          userInfo: { displayName: user?.name || 'Participant', email: user?.email || '' },
          configOverwrite: {
            prejoinPageEnabled: Boolean(cls.meetingSettings?.prejoinPageEnabled),
            disableDeepLinking: true,
            subject: cls.title,
            enableWelcomePage: false,
            enableClosePage: false,
            startWithAudioMuted: Boolean(cls.meetingSettings?.startWithAudioMuted),
            startWithVideoMuted: Boolean(cls.meetingSettings?.startWithVideoMuted),
          },
          interfaceConfigOverwrite: {
            SHOW_JITSI_WATERMARK: false,
          },
        });

        localSession = {
          api: instance,
          generation: gen,
          listeners: [],
          disposed: false,
        };
        sessionRef.current = localSession;

        if (gen !== generationRef.current) {
          await disposeSession(localSession);
          return;
        }

        const iframe = container.querySelector('iframe');
        if (iframe) {
          iframe.setAttribute('allow', 'camera; microphone; display-capture; autoplay; clipboard-write; encrypted-media; fullscreen');
        }

        if (typeof instance?.addEventListener !== 'function') {
          throw new Error('Jitsi meeting instance did not expose addEventListener.');
        }

        const events = [
          ['videoConferenceJoined', handleJoined],
          ['videoConferenceLeft', handleLeft],
          ['readyToClose', handleLeft],
          ['errorOccurred', handleError],
        ];
        for (const [eventName, handler] of events) {
          instance.addEventListener(eventName, handler);
          localSession.listeners.push([eventName, handler]);
        }

        setLifecycle(MEETING_PHASE.READY);
      } catch (e) {
        if (gen !== generationRef.current) return;
        console.error('[JitsiRoom] Initialization error:', e);
        setLifecycle(MEETING_PHASE.DISPOSING);
        await disposeSession(localSession || sessionRef.current);
        if (gen !== generationRef.current) return;
        setLifecycle(MEETING_PHASE.DISPOSED);
        setErrorMsg(e?.message || 'Unable to connect to the JaaS live classroom.');
        toast.error(e?.message || 'Unable to join live class');
      }
    })();

    // after a dropped connection, the socket reconnects and we re-announce presence (server de-duplicates sessions)
    const s = getSocket();
    const re = () => { if (student && joined.current) emitAck('attendance:join', { liveClassId: cls._id }); };
    const onClassChanged = (p) => {
      if (String(p?.liveClassId) !== String(cls._id)) return;
      if (['completed', 'cancelled', 'deleted'].includes(p?.type)) {
        toast.info(
          p.type === 'cancelled'
            ? 'This live class was cancelled.'
            : p.type === 'deleted'
              ? 'This live class was removed.'
              : 'This live class has ended.'
        );
        void leaveMeeting({ sendHangup: true });
      }
    };
    s?.on('connect', re);
    s?.on('liveclass:changed', onClassChanged);

    let endTimer;
    if (cls.endsAt) {
      const msLeft = new Date(cls.endsAt).getTime() - Date.now();
      if (msLeft > 0) {
        endTimer = setTimeout(() => {
          toast.info('Scheduled class end time reached. Closing classroom.');
          void leaveMeeting({ sendHangup: true });
        }, msLeft + 500);
      }
    }

    return () => {
      generationRef.current += 1;
      clearTimeout(endTimer);
      s?.off('connect', re);
      s?.off('liveclass:changed', onClassChanged);
      void disposeSession(localSession || sessionRef.current);
      markLeave();
    };
  }, [cls._id, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const isBusyOverlay =
    phase === MEETING_PHASE.IDLE ||
    phase === MEETING_PHASE.INITIALIZING ||
    phase === MEETING_PHASE.REINITIALIZING ||
    phase === MEETING_PHASE.LEAVING ||
    phase === MEETING_PHASE.DISPOSING;
  const isErrorOverlay = phase === MEETING_PHASE.DISPOSED && Boolean(errorMsg);

  return createPortal(
    <div className="fixed inset-0 z-[9999] w-full h-[100dvh] bg-ink-950 flex flex-col overflow-hidden animate-fadeIn">
      <header className="h-14 px-4 sm:px-6 flex items-center gap-3 text-white bg-ink-900 border-b border-white/10 shrink-0 z-10">
        <span
          className={cx(
            'h-2.5 w-2.5 rounded-full shrink-0',
            phase === MEETING_PHASE.JOINED ? 'bg-emerald-400 animate-pulse' : 'bg-coral-500 animate-pulse'
          )}
        />
        <p className="font-semibold text-sm sm:text-base truncate">{cls.title}</p>
        <span className="text-xs text-white/50 hidden sm:block truncate max-w-[200px]">{cls.course?.title}</span>
        {student && <Badge tone="green" className="ml-2 shrink-0">Attendance recording</Badge>}
        {!student && (
          <Badge tone="teal" className="ml-2 shrink-0 hidden sm:inline-flex">
            Moderator (JaaS)
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <a className="btn-ghost btn-sm !bg-white/10 !text-white !border-white/20 hover:!bg-white/20" href={tabUrl} target="_blank" rel="noreferrer" title="Open meeting in a new tab">
            <ExternalLink className="h-3.5 w-3.5" />New tab
          </a>
          <button
            type="button"
            className="btn-accent btn-sm"
            disabled={
              phase === MEETING_PHASE.LEAVING ||
              phase === MEETING_PHASE.DISPOSING ||
              phase === MEETING_PHASE.DISPOSED
            }
            onClick={() => { void leaveMeeting({ sendHangup: true }); }}
          >
            <LogOut className="h-3.5 w-3.5" />
            {phase === MEETING_PHASE.LEAVING || phase === MEETING_PHASE.DISPOSING ? 'Leaving…' : 'Leave class'}
          </button>
        </div>
      </header>
      <div className="flex-1 w-full h-[calc(100vh-3.5rem)] min-h-0 relative bg-black overflow-hidden">
        {/* Dedicated empty container owned exclusively by Jitsi External API */}
        <div
          ref={jitsiContainerRef}
          className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0 [&>iframe]:block"
        />
        {/* Sibling React-owned overlays so React never shares a parentNode with Jitsi's iframe */}
        {isBusyOverlay && (
          <div className="absolute inset-0 grid place-items-center text-white/80 gap-2 bg-black/80 z-10">
            <div className="flex flex-col items-center gap-2">
              <Spinner className="h-8 w-8 !text-white" />
              <p className="text-xs font-medium text-white/70">
                {phase === MEETING_PHASE.LEAVING
                  ? 'Leaving classroom and saving attendance…'
                  : phase === MEETING_PHASE.REINITIALIZING
                    ? 'Reconnecting to JaaS live classroom…'
                    : 'Connecting to JaaS live classroom…'}
              </p>
            </div>
          </div>
        )}
        {isErrorOverlay && (
          <div className="absolute inset-0 grid place-items-center text-center text-white/80 p-6 bg-black/90 z-10">
            <div>
              <p className="font-semibold text-lg">The embedded meeting could not be loaded.</p>
              {errorMsg && <p className="text-xs text-rose-300 mt-1.5 max-w-md mx-auto">{errorMsg}</p>}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  className="btn-soft"
                  disabled={isBusyOverlay}
                  onClick={() => { void handleRetry(); }}
                >
                  Retry
                </button>
                {tabUrl && (
                  <a className="btn-primary" href={tabUrl} target="_blank" rel="noreferrer">
                    Open the meeting in a new tab
                  </a>
                )}
              </div>
              <p className="text-xs mt-3 text-white/50">Use Retry to reload the embedded classroom or open it in a new tab.</p>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ---------------------------------------------------------------- attendance */
function AttendanceModal({ cls, onClose }) {
  const { data, setData, refresh } = useApi(() => api.get(`/live/${cls._id}/attendance`), [cls._id], { events: ['attendance:update', 'attendance:finalized'] });
  useSocketEvent('attendance:update', (p) => {
    if (String(p?.liveClassId) !== String(cls._id)) return;
    setData((prev) => {
      if (!prev?.rows) return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) =>
          String(r.student?._id) === String(p.studentId)
            ? {
                ...r,
                status: p.status ?? r.status,
                totalSeconds: p.totalSeconds ?? r.totalSeconds,
                attendancePercentage: p.attendancePercentage ?? r.attendancePercentage,
                joinAttempts: p.joinAttempts ?? r.joinAttempts,
                joinedAt: p.joinedAt ?? r.joinedAt,
                leftAt: p.inClass ? null : (p.leftAt ?? r.leftAt),
                inClass: Boolean(p.inClass),
              }
            : r
        ),
      };
    });
  });
  useEffect(() => { const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = data?.rows || [];
  const c = (s) => rows.filter((r) => r.status === s).length;
  const scheduledMin = Math.max(1, Math.round((new Date(cls.endsAt) - new Date(cls.startsAt)) / 60000));
  return (
    <Modal open onClose={onClose} size="xl" title="Live attendance" subtitle={`${cls.title} · ${fmtDate(cls.startsAt)} · ${fmtTime(cls.startsAt)} – ${fmtTime(cls.endsAt)} IST (${scheduledMin} min)`} footer={<button className="btn-primary" onClick={onClose}>Close</button>}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Badge tone="teal">{rows.length} assigned</Badge>
        <Badge tone="green">{c('present')} present</Badge>
        <Badge tone="amber">{c('partial')} partial</Badge>
        <Badge tone="red">{c('absent')} absent</Badge>
        <Badge tone="blue">{rows.filter((r) => r.inClass).length} in class now</Badge>
        {data?.liveClass?.finalizedAt && <Badge tone="green">Finalized</Badge>}
      </div>
      {!data ? <PageLoader /> : <div className="border border-ink-200 rounded-xl overflow-x-auto"><DataTable rows={rows.map((r) => ({ ...r, _id: r.student._id }))} columns={[
        { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2 min-w-[130px]"><Avatar user={r.student} size={26} /><span className="font-medium text-xs truncate">{r.student.name}</span>{r.inClass && <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title="In class" />}</div> },
        { key: 'j', label: 'First Join (IST)', render: (r) => <span className="text-xs whitespace-nowrap">{r.joinedAt ? fmtTime(r.joinedAt) : 'Not Joined'}</span> },
        { key: 'l', label: 'Last Leave (IST)', render: (r) => (r.inClass ? <Badge tone="green">In class</Badge> : <span className="text-xs whitespace-nowrap">{r.leftAt ? fmtTime(r.leftAt) : 'Not Joined'}</span>) },
        { key: 'd', label: 'Attended / Sched.', render: (r) => <span className="text-xs whitespace-nowrap">{humanSeconds(r.totalSeconds)} / {scheduledMin}m</span> },
        { key: 'a', label: 'Attempts', render: (r) => <span className="text-xs font-medium">{r.joinAttempts ?? 0}</span> },
        { key: 'p', label: '%', render: (r) => <span className="text-xs font-semibold">{r.attendancePercentage ?? 0}%</span> },
        { key: 'st', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      ]} empty={<EmptyState compact title="No students assigned to this class" />} /></div>}
    </Modal>
  );
}

/* ---------------------------------------------------------------- selected students modal (Admin / Trainer) */
function SelectedStudentsModal({ cls, onClose }) {
  const list = Array.isArray(cls.selectedStudents) ? cls.selectedStudents : [];
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Selected students"
      subtitle={`${cls.title} · ${cls.course?.title || ''} · Trainer: ${cls.trainer?.name || 'Trainer'}`}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#DCEBEA]">
        <div className="flex items-center gap-2">
          <Badge tone="teal">{Array.isArray(cls.selectedStudents) ? `${list.length} selected` : 'All enrolled (legacy)'}</Badge>
          <StatusBadge status={cls.status} />
        </div>
        <span className="text-xs text-[#647681]">
          {fmtDate(cls.startsAt)} · {fmtTime(cls.startsAt)} – {fmtTime(cls.endsAt)}
        </span>
      </div>
      {!Array.isArray(cls.selectedStudents) ? (
        <EmptyState compact title="Legacy open class" text="This class was scheduled before student selection and is visible to all enrolled students in the course." />
      ) : list.length === 0 ? (
        <EmptyState compact title="No students selected" text="No students are currently assigned to this live class." />
      ) : (
        <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
          {list.map((s) => (
            <div key={s._id || s} className="flex items-center gap-3 p-2.5 rounded-xl border border-[#DCEBEA] bg-[#F8FCFC]">
              <Avatar user={s} size={34} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#142C3A] truncate">{s.name || 'Student'}</p>
                {s.email && <p className="text-xs text-[#647681] truncate">{s.email}</p>}
              </div>
              <Badge tone="blue">Assigned</Badge>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- schedule / edit form */
const istDatePartFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const istTimePartFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

function toDatePart(val) {
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '' : istDatePartFmt.format(d);
}
function toTimePart(val) {
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '' : istTimePartFmt.format(d);
}

function ClassForm({ initial, courses, onClose, onSaved, isAdmin }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const defaultStart = initial ? new Date(initial.startsAt) : new Date(Date.now() + 3600000);
  const defaultEnd = initial ? new Date(initial.endsAt) : new Date(defaultStart.getTime() + 60 * 60000);

  const [f, setF] = useState({
    courseId: initial?.course?._id || courses[0]?._id || '',
    title: initial?.title || '',
    description: initial?.description || '',
    date: toDatePart(defaultStart),
    endDate: toDatePart(defaultEnd),
    startTime: toTimePart(defaultStart),
    endTime: toTimePart(defaultEnd),
    meetingLink: initial?.meetingLink || '',
    startWithAudioMuted: Boolean(initial?.meetingSettings?.startWithAudioMuted),
    startWithVideoMuted: Boolean(initial?.meetingSettings?.startWithVideoMuted),
    prejoinPageEnabled: Boolean(initial?.meetingSettings?.prejoinPageEnabled),
    recurrenceEnabled: Boolean(initial?.recurrence?.enabled),
    recurrenceFreq: initial?.recurrence?.frequency && initial.recurrence.frequency !== 'none' ? initial.recurrence.frequency : 'weekly',
    recurrenceCount: initial?.recurrence?.count || 4,
    editScope: 'single',
  });

  const [selectedIds, setSelectedIds] = useState(() =>
    Array.isArray(initial?.selectedStudents) ? initial.selectedStudents.map((s) => String(s._id || s)) : []
  );

  const set = (k) => (e) => {
    const val = e.target.value;
    setF((s) => {
      if (k === 'date') {
        const keepSynced = !s.endDate || s.endDate === s.date || s.endDate < val;
        return { ...s, date: val, ...(keepSynced ? { endDate: val } : {}) };
      }
      return { ...s, [k]: val };
    });
  };
  const setCheck = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.checked }));

  const parsedTiming = useMemo(() => {
    if (!f.date || !f.endDate || !f.startTime || !f.endTime) return { valid: false, durationMin: 0, error: 'Choose date, start time, and end time.' };
    const start = new Date(`${f.date}T${f.startTime}:00+05:30`);
    const end = new Date(`${f.endDate}T${f.endTime}:00+05:30`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { valid: false, durationMin: 0, error: 'Enter a valid date and time.' };
    }
    const durationMin = Math.round((end.getTime() - start.getTime()) / 60000);
    if (durationMin < 1) return { valid: false, durationMin, error: 'End time must be at least 1 minute after start time.' };
    if (durationMin > 480) return { valid: false, durationMin, error: 'Class duration cannot exceed 8 hours (480 minutes).' };
    return { valid: true, start, end, durationMin, error: '' };
  }, [f.date, f.endDate, f.startTime, f.endTime]);

  const validationError = useMemo(() => {
    if (!f.courseId) return 'Select a course.';
    if (f.title.trim().length < 2) return 'Enter a class title (at least 2 characters).';
    if (!parsedTiming.valid) return parsedTiming.error;
    if (!isAdmin && selectedIds.length === 0) return 'Select at least one student for this live class.';
    return '';
  }, [f.courseId, f.title, parsedTiming, isAdmin, selectedIds.length]);

  const save = async () => {
    if (validationError) return toast.error(validationError);
    const body = {
      title: f.title.trim(),
      description: f.description,
      startsAt: parsedTiming.start.toISOString(),
      durationMin: parsedTiming.durationMin,
      ...(f.meetingLink.trim() && { meetingLink: f.meetingLink.trim() }),
      ...(!isAdmin && { selectedStudents: selectedIds }),
      meetingSettings: {
        startWithAudioMuted: f.startWithAudioMuted,
        startWithVideoMuted: f.startWithVideoMuted,
        prejoinPageEnabled: f.prejoinPageEnabled,
      },
      ...(!initial && f.recurrenceEnabled && {
        recurrence: {
          enabled: true,
          frequency: f.recurrenceFreq,
          count: Number(f.recurrenceCount) || 2,
        },
      }),
      ...(initial && initial.recurrence?.seriesId && { editScope: f.editScope }),
    };
    const r = await run(
      () => (initial ? api.patch(`/live/${initial._id}`, body) : api.post('/live', { ...body, courseId: f.courseId })),
      initial ? 'Class updated' : 'Live class scheduled'
    );
    if (r) { onSaved(); onClose(); }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={initial ? 'Edit live class' : 'Schedule new live class'}
      subtitle="Only selected students will see this class, receive notifications, and be able to join."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <span className="text-xs text-[#647681]">
            {validationError ? (
              <span className="text-rose-600 font-medium">{validationError}</span>
            ) : (
              <span className="text-emerald-700 font-medium">
                Ready to schedule · {selectedIds.length} student{selectedIds.length === 1 ? '' : 's'} selected · {parsedTiming.durationMin} min
              </span>
            )}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-primary" disabled={busy || Boolean(validationError)} onClick={save}>
              {initial ? 'Save changes' : 'Schedule class'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Class Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Class title" className="sm:col-span-1">
            <input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Inverter troubleshooting lab" />
          </Field>
          <Field label="Course" className="sm:col-span-1">
            <Select value={f.courseId} onChange={set('courseId')} disabled={Boolean(initial)}>
              {(initial ? [initial.course] : courses).map((c) => (
                <option key={c._id} value={c._id}>{c.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <textarea className="input min-h-[72px]" value={f.description} onChange={set('description')} placeholder="Agenda, prerequisites, or topics covered…" />
          </Field>
          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Start date">
              <input type="date" className="input" value={f.date} onChange={set('date')} />
            </Field>
            <Field label="Start time">
              <input type="time" className="input" value={f.startTime} onChange={set('startTime')} />
            </Field>
            <Field label="End date">
              <input type="date" className="input" min={f.date} value={f.endDate} onChange={set('endDate')} />
            </Field>
            <Field label={`End time ${parsedTiming.valid ? `(${parsedTiming.durationMin} min)` : ''}`}>
              <input type="time" className="input" value={f.endTime} onChange={set('endTime')} />
            </Field>
          </div>
        </div>

        {/* Dedicated Student Selection Section */}
        {!isAdmin && (
          <CommonStudentSelector
            courseId={f.courseId}
            selectedIds={selectedIds}
            onChange={setSelectedIds}
            disabled={busy}
            title="Select Students for This Live Class"
            subtitle="Only selected students will see this class, receive notifications, and join the meeting."
          />
        )}

        {/* Meeting Settings & Recurrence */}
        <section className="rounded-2xl border border-[#DCEBEA] bg-white p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#526B78] flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-[#078F91]" />
            Meeting Settings
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[#DCEBEA] bg-[#F8FCFC] cursor-pointer">
              <input type="checkbox" checked={f.startWithAudioMuted} onChange={setCheck('startWithAudioMuted')} className="h-4 w-4 rounded text-[#078F91]" />
              <span className="font-medium text-[#142C3A]">Mute audio on join</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[#DCEBEA] bg-[#F8FCFC] cursor-pointer">
              <input type="checkbox" checked={f.startWithVideoMuted} onChange={setCheck('startWithVideoMuted')} className="h-4 w-4 rounded text-[#078F91]" />
              <span className="font-medium text-[#142C3A]">Mute video on join</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[#DCEBEA] bg-[#F8FCFC] cursor-pointer">
              <input type="checkbox" checked={f.prejoinPageEnabled} onChange={setCheck('prejoinPageEnabled')} className="h-4 w-4 rounded text-[#078F91]" />
              <span className="font-medium text-[#142C3A]">Show pre-join screen</span>
            </label>
          </div>

          <Field label="Custom meeting link (optional)" hint="Leave blank to create a secure JaaS (8x8.vc) room automatically.">
            <input className="input" value={f.meetingLink} onChange={set('meetingLink')} placeholder="https://8x8.vc/... (optional)" />
          </Field>

          {!initial && (
            <div className="pt-2 border-t border-[#EDF5F5] flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#142C3A] cursor-pointer">
                <input type="checkbox" checked={f.recurrenceEnabled} onChange={setCheck('recurrenceEnabled')} className="h-4 w-4 rounded text-[#078F91]" />
                <Repeat className="h-3.5 w-3.5 text-[#078F91]" />
                Repeat class
              </label>
              {f.recurrenceEnabled && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Select className="!w-32 !py-1.5" value={f.recurrenceFreq} onChange={set('recurrenceFreq')}>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </Select>
                  <span className="text-[#647681]">for</span>
                  <input type="number" min="2" max="12" className="input !w-20 !py-1.5" value={f.recurrenceCount} onChange={set('recurrenceCount')} />
                  <span className="text-[#647681]">sessions</span>
                </div>
              )}
            </div>
          )}

          {initial?.recurrence?.seriesId && (
            <div className="pt-2 border-t border-[#EDF5F5] flex flex-wrap items-center gap-4 text-xs">
              <span className="font-semibold text-[#142C3A]">Recurring edit scope:</span>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="radio" name="editScope" value="single" checked={f.editScope === 'single'} onChange={set('editScope')} />
                This occurrence only
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="radio" name="editScope" value="series" checked={f.editScope === 'series'} onChange={set('editScope')} />
                This and future occurrences
              </label>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- cancel & details modals */
function CancelClassModal({ cls, onClose, onCancelled }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/live/${cls._id}/cancel`, { reason: reason.trim() });
      toast.success('Class cancelled');
      onCancelled();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Could not cancel class');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={`Cancel "${cls.title}"?`}
      subtitle={`${fmtDate(cls.startsAt)} · ${fmtTime(cls.startsAt)} – ${fmtTime(cls.endsAt)} IST`}
      footer={
        <>
          <button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>Keep Class</button>
          <button type="button" className="btn-danger" disabled={busy} onClick={submit}>
            {busy && <Spinner className="h-4 w-4 !text-white" />}Confirm Cancel
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-[#647681]">
          All assigned students will be notified and prevented from joining. Historical attendance records will be preserved.
        </p>
        <Field label="Cancellation reason (optional)">
          <textarea
            className="input min-h-[80px]"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Rescheduled to tomorrow due to trainer unavailability"
            disabled={busy}
            maxLength={500}
          />
        </Field>
      </div>
    </Modal>
  );
}

function ClassDetailsModal({ cls, role, onClose, onOpenAttendance }) {
  const durationMin = Math.max(1, Math.round((new Date(cls.endsAt) - new Date(cls.startsAt)) / 60000));
  const summary = cls.attendanceSummary;
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={cls.title}
      subtitle={`${cls.course?.title || 'Course'} · ${fmtDate(cls.startsAt)}`}
      footer={
        <>
          {role !== 'student' && cls.status !== 'cancelled' && (
            <button type="button" className="btn-soft" onClick={() => { onClose(); onOpenAttendance(cls); }}>
              <Users className="h-4 w-4" /> View Attendance
            </button>
          )}
          <button type="button" className="btn-primary" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-[#647681]">Status</span>
          <StatusBadge status={cls.status} label={cls.status === 'scheduled' ? 'Upcoming' : undefined} />
        </div>
        <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F7FCFC] border border-[#DCEBEA] text-xs">
          <div>
            <p className="text-[#647681]">Date (IST)</p>
            <p className="font-semibold text-[#142C3A] mt-0.5">{fmtDate(cls.startsAt)}</p>
          </div>
          <div>
            <p className="text-[#647681]">Time (IST)</p>
            <p className="font-semibold text-[#142C3A] mt-0.5">{fmtTime(cls.startsAt)} – {fmtTime(cls.endsAt)}</p>
          </div>
          <div>
            <p className="text-[#647681]">Duration</p>
            <p className="font-semibold text-[#142C3A] mt-0.5">{durationMin} min</p>
          </div>
          <div>
            <p className="text-[#647681]">Trainer</p>
            <p className="font-semibold text-[#142C3A] mt-0.5">{cls.trainer?.name || 'Trainer'}</p>
          </div>
        </div>
        {cls.description && (
          <div>
            <p className="text-xs font-semibold text-[#647681] mb-1">Description</p>
            <p className="text-xs text-[#142C3A] leading-relaxed">{cls.description}</p>
          </div>
        )}
        {cls.status === 'cancelled' && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <p className="font-bold">Class Cancelled</p>
            {cls.cancelledReason && <p className="mt-1">Reason: {cls.cancelledReason}</p>}
          </div>
        )}
        {role !== 'student' && summary && cls.status === 'completed' && (
          <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-[#142C3A]">
            <p className="font-bold mb-1">Attendance Summary</p>
            <p>Present: <b>{summary.present}</b> | Partial: <b>{summary.partial}</b> | Absent: <b>{summary.absent}</b> (Total: {summary.total})</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- page */
export default function LiveClasses({ role }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('upcoming');
  const [form, setForm] = useState(null);
  const [att, setAtt] = useState(null);
  const [viewStudents, setViewStudents] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [detailsTarget, setDetailsTarget] = useState(null);
  const [room, setRoom] = useState(null);
  const [joiningId, setJoiningId] = useState(null);
  const [filters, setFilters] = useState({ course: '', trainer: '' });
  const { data, loading, error, reload } = useApi(() => api.get('/live', { course: filters.course, trainer: filters.trainer, order: tab === 'past' ? 'desc' : 'asc' }), [filters.course, filters.trainer, tab], { events: ['liveclass:changed', 'attendance:update', 'attendance:finalized'] });
  const courses = useApi(() => (role === 'trainer' ? api.get('/trainer/courses') : role === 'admin' ? api.get('/admin/courses') : Promise.resolve({ items: [] })), []);
  const trainers = useApi(() => (role === 'admin' ? api.get('/admin/trainers') : Promise.resolve({ items: [] })), []);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  useSocketEvent('liveclass:changed', (p) => { if (role === 'student' && p.type === 'started') toast.info('A live class has started — join now from Live Classes.'); });

  const items = useMemo(() => (data?.items || []), [data, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = items.filter((c) => ['scheduled', 'live'].includes(c.status));
  const past = items.filter((c) => ['completed', 'cancelled'].includes(c.status));
  const shown = tab === 'upcoming' ? upcoming : past;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const cancel = (c) => setCancelTarget(c);
  const deleteClass = async (c) => {
    if (!(await confirm({
      title: `Delete "${c.title}"?`,
      message: `Scheduled for ${fmtDate(c.startsAt)} · ${fmtTime(c.startsAt)} – ${fmtTime(c.endsAt)} IST.\n\nThis will remove the class from all active portals and clean up scheduling jobs.`,
      confirmLabel: 'Delete class',
      tone: 'danger',
    }))) return;
    try {
      await api.del(`/live/${c._id}`);
      toast.success('Class deleted');
      reload();
    } catch (e) {
      toast.error(e.message || 'Could not delete class');
    }
  };
  const endClass = async (c) => {
    if (!(await confirm({
      title: `End "${c.title}" now?`,
      message: 'Active participants will be disconnected and attendance will be finalized immediately.',
      confirmLabel: 'End class',
      tone: 'danger',
    }))) return;
    try {
      await api.post(`/live/${c._id}/end`);
      toast.success('Class ended and attendance finalized');
      reload();
    } catch (e) {
      toast.error(e.message || 'Could not end class');
    }
  };
  const start = async (c) => {
    if (joiningId || room) return;
    setJoiningId(c._id);
    try {
      const r = await api.post(`/live/${c._id}/start`);
      setRoom({ cls: c, domain: r.jitsiDomain });
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setJoiningId(null);
    }
  };
  const title = role === 'admin' ? 'Timetable' : 'Live classes';

  return (
    <>
      <PageHeader
        title={title}
        subtitle={
          role === 'admin'
            ? 'Every live class scheduled by trainers appears here automatically.'
            : role === 'trainer'
            ? 'Schedule live JaaS (8x8.vc) classes and track attendance live.'
            : 'Join your trainer’s classes. Attendance is recorded automatically.'
        }
        actions={
          <>
            {role === 'admin' && (
              <>
                <Select
                  className="w-44"
                  value={filters.course}
                  onChange={(e) => setFilters((s) => ({ ...s, course: e.target.value }))}
                >
                  <option value="">All courses</option>
                  {(courses.data?.items || []).map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
                <Select
                  className="w-44"
                  value={filters.trainer}
                  onChange={(e) => setFilters((s) => ({ ...s, trainer: e.target.value }))}
                >
                  <option value="">All trainers</option>
                  {(trainers.data?.items || []).map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </>
            )}
            {role === 'trainer' && (
              <button
                className="btn-primary"
                onClick={() => setForm({})}
                disabled={!courses.data?.items.length}
              >
                <Plus className="h-4 w-4" />Schedule class
              </button>
            )}
          </>
        }
      />
      <Tabs
        variant="capsule"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
          { id: 'past', label: 'Completed & cancelled', count: past.length },
        ]}
      />
      {loading && !data ? (
        <PageLoader />
      ) : shown.length === 0 ? (
        <div className="card">
          <EmptyState
            title={tab === 'upcoming' ? 'No upcoming classes' : 'No past classes'}
            text={
              role === 'trainer'
                ? 'Schedule a class and your students will be notified.'
                : 'Classes will appear here once scheduled.'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {shown.map((c, idx) => {
            const accentColor =
              c.status === 'live'
                ? 'card-accent-coral'
                : c.status === 'cancelled'
                ? 'card-accent-red'
                : ['card-accent-teal', 'card-accent-purple', 'card-accent-navy', 'card-accent-coral'][idx % 4];

            return (
              <article
                key={c._id}
                className={cx(
                  'card card-hover p-5 flex flex-col justify-between min-h-[220px] bg-white border border-[#DCEBEA] rounded-2xl shadow-xs transition-all duration-150',
                  accentColor,
                  c.status === 'cancelled' && 'opacity-75'
                )}
              >
                <div>
                  {/* Top line: Course category + Date badge on left, StatusBadge on right */}
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      <span className="text-[11px] font-bold text-[#078F91] uppercase tracking-wider truncate">
                        {c.course?.title || 'GENERAL'}
                      </span>
                      <Badge tone="amber">
                        <CalendarDays className="h-3 w-3" />
                        {fmtDate(c.startsAt, { day: 'numeric', month: 'short' })}
                      </Badge>
                      {c.status === 'live' && (
                        <Badge tone="red" className="animate-pulse">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500 mr-1" />
                          Live now
                        </Badge>
                      )}
                    </div>
                    <div className="shrink-0">
                      <StatusBadge status={c.status} label={c.status === 'scheduled' ? 'Upcoming' : undefined} />
                    </div>
                  </div>

                  {/* Heading */}
                  <h3 className="font-bold text-[#142C3A] text-base leading-snug line-clamp-2 mb-1.5" title={c.title}>
                    {c.title}
                  </h3>

                  {/* Subtitle: Trainer & Course info */}
                  <p className="text-xs text-[#647681] flex items-center gap-1.5 mb-3.5">
                    <span>
                      Trainer: <b className="text-[#142C3A] font-semibold">{c.trainer?.name || 'Trainer'}</b>
                    </span>
                    {c.course?.title && <span className="text-[#526B78]">· {c.course.title}</span>}
                  </p>

                  {/* Description if present */}
                  {c.description && (
                    <p className="text-xs text-[#647681] line-clamp-2 mb-3 leading-relaxed">
                      {c.description}
                    </p>
                  )}

                  {/* Selected students summary for Trainer & Admin */}
                  {role !== 'student' && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCEBEA] bg-[#F7FCFC] px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {Array.isArray(c.selectedStudents) && c.selectedStudents.length > 0 ? (
                          <>
                            <AvatarStack users={c.selectedStudents} size={24} max={3} />
                            <span className="text-xs font-semibold text-[#142C3A] truncate">
                              {c.selectedStudents.length} selected student{c.selectedStudents.length === 1 ? '' : 's'}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs font-medium text-[#526B78]">
                            {Array.isArray(c.selectedStudents) ? '0 selected students' : 'All enrolled (legacy)'}
                          </span>
                        )}
                        {c.recurrence?.enabled && (
                          <Badge tone="purple">
                            <Repeat className="h-3 w-3" /> {c.recurrence.frequency}
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewStudents(c)}
                        className="text-xs font-semibold text-[#078F91] hover:underline shrink-0"
                      >
                        View students
                      </button>
                    </div>
                  )}

                  {/* 2x2 Specs Grid with Divider */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#647681] pt-3 border-t border-[#DCEBEA]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526B78]">Time:</span>
                      <b className="text-[#142C3A] font-semibold truncate">{fmtTime(c.startsAt)} – {fmtTime(c.endsAt)}</b>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526B78]">Duration:</span>
                      <b className="text-[#142C3A] font-semibold">{Math.max(1, Math.round((new Date(c.endsAt) - new Date(c.startsAt)) / 60000))} min</b>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526B78]">Date:</span>
                      <b className="text-[#142C3A] font-semibold truncate max-w-[130px]" title={fmtDate(c.startsAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}>
                        {fmtDate(c.startsAt, { day: 'numeric', month: 'short', year: 'numeric' })}
                      </b>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526B78]">Platform:</span>
                      <b className="text-[#142C3A] font-semibold truncate max-w-[130px]">
                        {c.meetingLink && !c.meetingLink.includes('8x8.vc') && !c.meetingLink.includes('meet.jit.si') ? 'External Link' : 'JaaS (8x8.vc)'}
                      </b>
                    </div>
                  </div>

                  {role !== 'student' && c.status === 'completed' && c.attendanceSummary && (
                    <div className="mt-3 px-3 py-2 rounded-xl bg-[#F1FAF9] border border-[#DCEBEA] text-xs font-medium text-[#142C3A] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Present: <b className="text-emerald-700">{c.attendanceSummary.present}</b>
                        {' | '}Partial: <b className="text-amber-700">{c.attendanceSummary.partial}</b>
                        {' | '}Absent: <b className="text-rose-700">{c.attendanceSummary.absent}</b>
                      </span>
                    </div>
                  )}
                </div>

                {/* Bottom Footer Row with Divider */}
                <div className="mt-4 pt-3.5 border-t border-[#DCEBEA] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#647681] font-medium">
                    {role === 'student' && c.myAttendance ? (
                      <span className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>Attendance: <b className="capitalize">{c.myAttendance.status}</b> ({c.myAttendance.attendancePercentage ?? 0}%) · {humanSeconds(c.myAttendance.totalSeconds)}</span>
                        {c.myAttendance.inClass && <Badge tone="blue" className="ml-1.5">In class</Badge>}
                      </span>
                    ) : c.status === 'live' ? (
                      <span className="flex items-center gap-1.5 text-xs text-rose-600 font-bold">
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                        Class in progress
                      </span>
                    ) : c.status === 'completed' ? (
                      <span className="flex items-center gap-1.5 text-xs text-[#526B78]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Completed on {fmtDate(c.startsAt)}
                      </span>
                    ) : c.status === 'cancelled' ? (
                      <span className="text-xs text-rose-600 font-medium">
                        Class cancelled{c.cancelledReason ? `: ${c.cancelledReason}` : ''}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-xs text-[#526B78]">
                        <Clock className="h-3.5 w-3.5 text-[#078F91]" />
                        Starts {fmtTime(c.startsAt)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {role === 'student' && c.status !== 'cancelled' && c.status !== 'completed' && (
                      c.canJoin || c.status === 'live' ? (
                        <button
                          className="btn-primary btn-sm flex items-center gap-1.5 font-bold bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-xs disabled:opacity-60"
                          disabled={Boolean(room || joiningId)}
                          onClick={() => {
                            if (!room && !joiningId) setRoom({ cls: c, domain: data.jitsiDomain, student: true });
                          }}
                        >
                          <PlayCircle className="h-4 w-4" />
                          {c.status === 'live' ? 'Join now' : 'Join class'}
                        </button>
                      ) : (
                        <span className="text-xs text-[#647681] font-medium px-3 py-1.5 bg-[#F1FAF9] rounded-lg border border-[#DFECEB]">
                          Opens 15 min before
                        </span>
                      )
                    )}

                    {role === 'trainer' && ['scheduled', 'live'].includes(c.status) && (
                      <button
                        className="btn-primary btn-sm flex items-center gap-1.5 font-bold bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-xs disabled:opacity-60"
                        disabled={Boolean(room || joiningId)}
                        onClick={() => start(c)}
                      >
                        <Video className="h-4 w-4" />
                        {joiningId === c._id ? 'Opening…' : c.status === 'live' ? 'Rejoin class' : 'Start class'}
                      </button>
                    )}

                    {role !== 'student' && ['live', 'completed'].includes(c.status) && (
                      <button className="btn-quick btn-sm flex items-center gap-1.5" onClick={() => setAtt(c)}>
                        <Users className="h-3.5 w-3.5" /> Attendance
                      </button>
                    )}

                    {role !== 'student' && c.status === 'scheduled' && (
                      <>
                        <button className="btn-ghost btn-sm flex items-center gap-1" onClick={() => setForm(c)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button className="btn-ghost btn-sm text-amber-700 hover:!bg-amber-50 flex items-center gap-1" onClick={() => cancel(c)}>
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                        <button className="btn-danger btn-sm flex items-center gap-1" onClick={() => deleteClass(c)}>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </>
                    )}

                    {role !== 'student' && c.status === 'live' && (
                      <>
                        <button className="btn-danger btn-sm flex items-center gap-1" onClick={() => endClass(c)}>
                          <StopCircle className="h-3.5 w-3.5" /> End Class
                        </button>
                        <button className="btn-ghost btn-sm text-amber-700 hover:!bg-amber-50 flex items-center gap-1" onClick={() => cancel(c)}>
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </>
                    )}

                    {role !== 'student' && ['completed', 'cancelled'].includes(c.status) && (
                      <>
                        <button className="btn-ghost btn-sm flex items-center gap-1" onClick={() => setDetailsTarget(c)}>
                          <Info className="h-3.5 w-3.5" /> View Details
                        </button>
                        <button className="btn-danger btn-sm flex items-center gap-1" onClick={() => deleteClass(c)}>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </>
                    )}

                    {role === 'admin' && ['scheduled', 'live'].includes(c.status) && (
                      <a className="btn-ghost btn-sm flex items-center gap-1" href={c.meetingLink} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> Link
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {form && <ClassForm initial={form._id ? form : null} courses={courses.data?.items || []} isAdmin={role === 'admin'} onClose={() => setForm(null)} onSaved={reload} />}
      {att && <AttendanceModal cls={att} onClose={() => setAtt(null)} />}
      {viewStudents && <SelectedStudentsModal cls={viewStudents} onClose={() => setViewStudents(null)} />}
      {cancelTarget && <CancelClassModal cls={cancelTarget} onClose={() => setCancelTarget(null)} onCancelled={reload} />}
      {detailsTarget && <ClassDetailsModal cls={detailsTarget} role={role} onClose={() => setDetailsTarget(null)} onOpenAttendance={(c) => setAtt(c)} />}
      {room && <JitsiRoom key={room.cls._id} cls={room.cls} domain={room.domain} student={room.student} onClose={() => { setRoom(null); reload(); }} />}
    </>
  );
}
