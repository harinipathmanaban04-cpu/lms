import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Pencil, XCircle, Users, Video, ExternalLink, Clock, CalendarDays, PlayCircle, LogOut, CheckCircle2, Search, CheckSquare, Square, Sliders, Repeat, UserCheck } from 'lucide-react';
import { api, session } from '../../services/api.js';
import { emitAck, getSocket } from '../../socket/socket.js';
import { useApi, useSocketEvent } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, Modal, Field, Select, StatusBadge, Badge, EmptyState, PageLoader, ErrorState, Tabs, Avatar, AvatarStack, DataTable, useConfirm, useAction, Spinner, cx } from '../../components/ui.jsx';
import { fmtDate, fmtTime, humanSeconds } from '../../utils/format.js';

/* ---------------------------------------------------------------- JaaS (8x8.vc) Meet embed */
function loadJitsi(scriptUrl, domain) {
  const src = scriptUrl || `https://${domain}/external_api.js`;
  if (window.JitsiMeetExternalAPI && window.__jitsiScriptUrl === src) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { window.__jitsiScriptUrl = src; resolve(); };
    s.onerror = () => reject(new Error(`Could not load the JaaS meeting service (${domain}). Use “New tab” instead.`));
    document.body.appendChild(s);
  });
}

export function JitsiRoom({ cls, domain, student, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const box = useRef(null);
  const [state, setState] = useState('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [tabUrl, setTabUrl] = useState(cls.meetingLink || '');
  const joined = useRef(false);

  const markJoin = async () => {
    if (!student) return true;
    const r = await emitAck('attendance:join', { liveClassId: cls._id });
    if (!r.ok) { toast.error(r.message); return false; }
    joined.current = true;
    return true;
  };
  const markLeave = () => {
    if (student && joined.current) {
      joined.current = false;
      emitAck('attendance:leave', { liveClassId: cls._id });
      try {
        const token = session.token;
        if (token) {
          fetch(`${import.meta.env.VITE_API_URL || ''}/api/live/${cls._id}/leave`, {
            method: 'POST',
            keepalive: true,
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          }).catch(() => {});
        }
      } catch { /* ignore */ }
    }
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (!student) return;
    const hb = setInterval(() => {
      if (joined.current) {
        emitAck('attendance:heartbeat', { liveClassId: cls._id });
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
    let api_; let dead = false;
    (async () => {
      try {
        const tok = await api.post(`/live/${cls._id}/token`);
        if (dead) return;
        const activeDomain = tok.domain || domain || '8x8.vc';
        const activeRoom = tok.roomName || cls.roomName;
        const activeTabUrl = tok.meetingUrl ? `${tok.meetingUrl}?jwt=${encodeURIComponent(tok.jwt)}` : cls.meetingLink;
        setTabUrl(activeTabUrl);

        if (!(await markJoin())) { onClose(); return; }
        await loadJitsi(tok.scriptUrl, activeDomain);
        if (dead) return;
        api_ = new window.JitsiMeetExternalAPI(activeDomain, {
          roomName: activeRoom,
          jwt: tok.jwt,
          parentNode: box.current,
          width: '100%',
          height: '100%',
          userInfo: { displayName: user.name, email: user.email },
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
        const iframe = box.current?.querySelector('iframe');
        if (iframe) {
          iframe.setAttribute('allow', 'camera; microphone; display-capture; autoplay; clipboard-write; encrypted-media; fullscreen');
        }
        api_.addListener('videoConferenceJoined', () => setState('live'));
        api_.addListener('videoConferenceLeft', () => { markLeave(); onClose(); });
        api_.addListener('readyToClose', () => { markLeave(); onClose(); });
        setState('live');
      } catch (e) {
        if (dead) return;
        setState('error');
        setErrorMsg(e.message || 'Unable to connect to the JaaS live classroom.');
        toast.error(e.message || 'Unable to join live class');
      }
    })();
    // after a dropped connection, the socket reconnects and we re-announce presence (server de-duplicates sessions)
    const s = getSocket();
    const re = () => { if (student && joined.current) emitAck('attendance:join', { liveClassId: cls._id }); };
    s?.on('connect', re);
    return () => { dead = true; s?.off('connect', re); try { api_?.dispose(); } catch { /* ignore */ } markLeave(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div className="fixed inset-0 z-[9999] w-full h-[100dvh] bg-ink-950 flex flex-col overflow-hidden animate-fadeIn">
      <header className="h-14 px-4 sm:px-6 flex items-center gap-3 text-white bg-ink-900 border-b border-white/10 shrink-0 z-10">
        <span className="h-2.5 w-2.5 rounded-full bg-coral-500 animate-pulse shrink-0" />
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
          <button className="btn-accent btn-sm" onClick={() => { markLeave(); onClose(); }}>
            <LogOut className="h-3.5 w-3.5" />Leave class
          </button>
        </div>
      </header>
      <div className="flex-1 w-full h-[calc(100vh-3.5rem)] min-h-0 relative bg-black overflow-hidden [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0 [&>iframe]:block" ref={box}>
        {state === 'loading' && (
          <div className="absolute inset-0 grid place-items-center text-white/80 gap-2">
            <div className="flex flex-col items-center gap-2">
              <Spinner className="h-8 w-8 !text-white" />
              <p className="text-xs font-medium text-white/70">Connecting to JaaS live classroom…</p>
            </div>
          </div>
        )}
        {state === 'error' && (
          <div className="absolute inset-0 grid place-items-center text-center text-white/80 p-6">
            <div>
              <p className="font-semibold text-lg">The embedded meeting could not be loaded.</p>
              {errorMsg && <p className="text-xs text-rose-300 mt-1.5 max-w-md mx-auto">{errorMsg}</p>}
              {tabUrl && (
                <a className="btn-primary mt-4" href={tabUrl} target="_blank" rel="noreferrer">
                  Open the meeting in a new tab
                </a>
              )}
              <p className="text-xs mt-3 text-white/50">Your attendance stays recorded while this page is open.</p>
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
  const { data, reload, refresh } = useApi(() => api.get(`/live/${cls._id}/attendance`), [cls._id], { events: ['attendance:update'] });
  useEffect(() => { const t = setInterval(refresh, 15000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = data?.rows || [];
  const c = (s) => rows.filter((r) => r.status === s).length;
  return (
    <Modal open onClose={onClose} size="lg" title="Live attendance" subtitle={`${cls.title} · ${fmtDate(cls.startsAt)} ${fmtTime(cls.startsAt)}`} footer={<button className="btn-primary" onClick={onClose}>Close</button>}>
      <div className="flex flex-wrap gap-2 mb-4"><Badge tone="green">{c('present')} present</Badge><Badge tone="amber">{c('partial')} partial</Badge><Badge tone="red">{c('absent')} absent</Badge><Badge tone="blue">{rows.filter((r) => r.inClass).length} in class now</Badge></div>
      {!data ? <PageLoader /> : <div className="border border-ink-200 rounded-xl overflow-hidden"><DataTable rows={rows.map((r) => ({ ...r, _id: r.student._id }))} columns={[
        { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2.5"><Avatar user={r.student} size={30} /><span className="font-medium">{r.student.name}</span>{r.inClass && <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="In class" />}</div> },
        { key: 'j', label: 'Joined', render: (r) => (r.joinedAt ? fmtTime(r.joinedAt) : '—') }, { key: 'l', label: 'Left', render: (r) => (r.inClass ? <Badge tone="green">In class</Badge> : r.leftAt ? fmtTime(r.leftAt) : '—') },
        { key: 'd', label: 'Duration', render: (r) => humanSeconds(r.totalSeconds) }, { key: 'st', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      ]} empty={<EmptyState compact title="No students assigned to this course" />} /></div>}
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
function toDatePart(val) {
  const d = new Date(val);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function toTimePart(val) {
  const d = new Date(val);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(() =>
    Array.isArray(initial?.selectedStudents) ? initial.selectedStudents.map((s) => String(s._id || s)) : []
  );

  useEffect(() => {
    if (isAdmin) {
      if (Array.isArray(initial?.selectedStudents)) {
        setStudents(initial.selectedStudents);
      }
      return;
    }
    if (!f.courseId) {
      setStudents([]);
      setSelectedIds([]);
      return;
    }
    let cancelled = false;
    setStudentsLoading(true);
    setStudentsError('');
    api.get('/live/trainer-students', { courseId: f.courseId })
      .then((res) => {
        if (cancelled) return;
        const list = res?.items || [];
        setStudents(list);
        const validSet = new Set(list.map((s) => String(s._id)));
        setSelectedIds((prev) => prev.filter((id) => validSet.has(String(id))));
      })
      .catch((e) => {
        if (cancelled) return;
        setStudents([]);
        setSelectedIds([]);
        setStudentsError(e.message || 'Could not load assigned students');
      })
      .finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });
    return () => { cancelled = true; };
  }, [f.courseId, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setCheck = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.checked }));

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.teamName || '').toLowerCase().includes(q)
    );
  }, [students, search]);

  const selectedSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);
  const toggleStudent = (id) => {
    const sid = String(id);
    setSelectedIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };
  const selectAll = () => setSelectedIds(students.map((s) => String(s._id)));
  const deselectAll = () => setSelectedIds([]);

  const parsedTiming = useMemo(() => {
    if (!f.date || !f.startTime || !f.endTime) return { valid: false, durationMin: 0, error: 'Choose date, start time, and end time.' };
    const start = new Date(`${f.date}T${f.startTime}`);
    let end = new Date(`${f.date}T${f.endTime}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { valid: false, durationMin: 0, error: 'Enter a valid date and time.' };
    }
    const durationMin = Math.round((end.getTime() - start.getTime()) / 60000);
    if (durationMin < 10) return { valid: false, durationMin, error: 'End time must be at least 10 minutes after start time.' };
    if (durationMin > 480) return { valid: false, durationMin, error: 'Class duration cannot exceed 8 hours (480 minutes).' };
    return { valid: true, start, end, durationMin, error: '' };
  }, [f.date, f.startTime, f.endTime]);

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
          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Date">
              <input type="date" className="input" value={f.date} onChange={set('date')} />
            </Field>
            <Field label="Start time">
              <input type="time" className="input" value={f.startTime} onChange={set('startTime')} />
            </Field>
            <Field label={`End time ${parsedTiming.valid ? `(${parsedTiming.durationMin} min)` : ''}`}>
              <input type="time" className="input" value={f.endTime} onChange={set('endTime')} />
            </Field>
          </div>
        </div>

        {/* Dedicated Student Selection Section */}
        {!isAdmin && (
          <section className="rounded-2xl border border-[#C7E6E5] bg-[#F7FCFC] p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-[#142C3A] flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#078F91]" />
                  Select Students for This Live Class
                </h3>
                <p className="text-xs text-[#647681] mt-0.5">
                  Assigned Students ({students.length}) · <b className="text-[#078F91]">Selected: {selectedIds.length} of {students.length}</b>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAll}
                  disabled={!students.length || selectedIds.length === students.length}
                  className="btn-ghost btn-sm !text-xs !py-1 !px-2.5 disabled:opacity-40"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#078F91]" /> Select All
                </button>
                <button
                  type="button"
                  onClick={deselectAll}
                  disabled={selectedIds.length === 0}
                  className="btn-ghost btn-sm !text-xs !py-1 !px-2.5 disabled:opacity-40"
                >
                  <Square className="h-3.5 w-3.5 text-[#647681]" /> Deselect All
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={deselectAll}
                    className="btn-ghost btn-sm !text-xs !py-1 !px-2 text-rose-600 hover:!bg-rose-50"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="relative mb-3">
              <Search className="h-4 w-4 text-[#647681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                className="input !pl-9 !bg-white"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search students by name, email, or team…"
              />
            </div>

            {studentsLoading ? (
              <div className="py-6 text-center text-xs text-[#647681] flex items-center justify-center gap-2">
                <Spinner className="h-4 w-4" /> Loading assigned students…
              </div>
            ) : studentsError ? (
              <p className="text-xs text-rose-600 py-3">{studentsError}</p>
            ) : filteredStudents.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#647681] bg-white rounded-xl border border-dashed border-[#DCEBEA]">
                {students.length === 0
                  ? 'No active students are assigned to your team for this course yet.'
                  : 'No students match your search.'}
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto scroll-thin grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                {filteredStudents.map((s) => {
                  const checked = selectedSet.has(String(s._id));
                  return (
                    <label
                      key={s._id}
                      className={cx(
                        'flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all select-none',
                        checked
                          ? 'border-[#078F91] bg-white ring-1 ring-[#078F91]/30 shadow-xs'
                          : 'border-[#DCEBEA] bg-white/80 hover:bg-white hover:border-[#9AD3D4]'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(s._id)}
                        className="h-4 w-4 rounded border-[#9AD3D4] text-[#078F91] focus:ring-[#078F91] shrink-0"
                      />
                      <Avatar user={s} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#142C3A] truncate">{s.name}</p>
                        <p className="text-[11px] text-[#647681] truncate">{s.email}</p>
                      </div>
                      {s.teamName && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E6F5F4] text-[#078F91] shrink-0 max-w-[85px] truncate" title={s.teamName}>
                          {s.teamName}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </section>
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

/* ---------------------------------------------------------------- page */
export default function LiveClasses({ role }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('upcoming');
  const [form, setForm] = useState(null);
  const [att, setAtt] = useState(null);
  const [viewStudents, setViewStudents] = useState(null);
  const [room, setRoom] = useState(null);
  const [filters, setFilters] = useState({ course: '', trainer: '' });
  const { data, loading, error, reload } = useApi(() => api.get('/live', { course: filters.course, trainer: filters.trainer, order: tab === 'past' ? 'desc' : 'asc' }), [filters.course, filters.trainer, tab], { events: ['liveclass:changed', 'attendance:update'] });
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

  const cancel = async (c) => { if (!(await confirm({ title: `Cancel "${c.title}"?`, message: 'All assigned students will be notified.', confirmLabel: 'Cancel class' }))) return; try { await api.post(`/live/${c._id}/cancel`); toast.success('Class cancelled'); reload(); } catch (e) { toast.error(e.message); } };
  const start = async (c) => { try { const r = await api.post(`/live/${c._id}/start`); setRoom({ cls: c, domain: r.jitsiDomain }); reload(); } catch (e) { toast.error(e.message); } };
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
                      <StatusBadge status={c.status} />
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

                  {/* 2x2 Specs Grid with Divider (matching reference quiz cards) */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#647681] pt-3 border-t border-[#DCEBEA]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#526B78]">Time:</span>
                      <b className="text-[#142C3A] font-semibold">{fmtTime(c.startsAt)}</b>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#526B78]">Duration:</span>
                      <b className="text-[#142C3A] font-semibold">{Math.round((new Date(c.endsAt) - new Date(c.startsAt)) / 60000)} min</b>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#526B78]">Date:</span>
                      <b className="text-[#142C3A] font-semibold truncate max-w-[130px]" title={fmtDate(c.startsAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}>
                        {fmtDate(c.startsAt, { day: 'numeric', month: 'short', year: 'numeric' })}
                      </b>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#526B78]">Platform:</span>
                      <b className="text-[#142C3A] font-semibold truncate max-w-[130px]">
                        {c.meetingLink && !c.meetingLink.includes('8x8.vc') && !c.meetingLink.includes('meet.jit.si') ? 'External Link' : 'JaaS (8x8.vc)'}
                      </b>
                    </div>
                  </div>
                </div>

                {/* Bottom Footer Row with Divider (matching reference quiz cards) */}
                <div className="mt-4 pt-3.5 border-t border-[#DCEBEA] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#647681] font-medium">
                    {role === 'student' && c.myAttendance ? (
                      <span className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>Attendance: <b className="capitalize">{c.myAttendance.status}</b> · {humanSeconds(c.myAttendance.totalSeconds)}</span>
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
                      <span className="text-xs text-rose-600 font-medium">Class cancelled</span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-xs text-[#526B78]">
                        <Clock className="h-3.5 w-3.5 text-[#078F91]" />
                        Starts {fmtTime(c.startsAt)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {role === 'student' && c.status !== 'cancelled' && c.status !== 'completed' && (
                      c.canJoin || c.status === 'live' ? (
                        <button
                          className="btn-primary btn-sm flex items-center gap-1.5 font-bold bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-xs"
                          onClick={() => setRoom({ cls: c, domain: data.jitsiDomain, student: true })}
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
                        className="btn-primary btn-sm flex items-center gap-1.5 font-bold bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-xs"
                        onClick={() => start(c)}
                      >
                        <Video className="h-4 w-4" />
                        {c.status === 'live' ? 'Rejoin class' : 'Start class'}
                      </button>
                    )}

                    {role !== 'student' && c.status !== 'cancelled' && (
                      <button className="btn-quick btn-sm flex items-center gap-1.5" onClick={() => setAtt(c)}>
                        <Users className="h-3.5 w-3.5" /> Attendance
                      </button>
                    )}

                    {role !== 'student' && ['scheduled', 'live'].includes(c.status) && (
                      <>
                        <button className="btn-ghost btn-sm flex items-center gap-1" onClick={() => setForm(c)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button className="btn-danger btn-sm flex items-center gap-1" onClick={() => cancel(c)}>
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </>
                    )}

                    {role === 'admin' && c.status !== 'cancelled' && (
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
      {room && <JitsiRoom cls={room.cls} domain={room.domain} student={room.student} onClose={() => { setRoom(null); reload(); }} />}
    </>
  );
}
