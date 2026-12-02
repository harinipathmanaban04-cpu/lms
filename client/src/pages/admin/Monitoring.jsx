import { useState } from 'react';
import { Eye, Film, Play, Trash2, Trophy, ListChecks, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, DataTable, Pagination, SearchInput, Select, Modal, StatusBadge, Avatar, ProgressBar, Badge, StatCard, EmptyState, ErrorState, useConfirm } from '../../components/ui.jsx';
import AdminVideoPreviewModal from '../../components/AdminVideoPreviewModal.jsx';
import { fmtDate, fmtDateTime, duration, bytes, timeAgo, cap } from '../../utils/format.js';

export function AdminVideos() {
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState({ course: '', trainer: '', status: '', q: '' });
  const dq = useDebounce(f.q);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const { data, setData, loading, error, reload } = useApi(() => api.get('/admin/videos', { ...f, q: dq }), [f.course, f.trainer, f.status, dq], { events: ['video:published', 'video:new', 'video:deleted', 'progress:update', 'quiz:submitted'] });
  const meta = useApi(() => Promise.all([api.get('/admin/courses'), api.get('/admin/trainers')]), []);
  const [sel, setSel] = useState(null);
  const [previewVideo, setPreviewVideo] = useState(null);
  const prog = useApi(() => (sel ? api.get(`/admin/videos/${sel._id}/progress`) : Promise.resolve(null)), [sel?._id], { events: ['progress:update'] });

  const delVideo = async (v) => {
    const sizeText = v.file?.size ? ` · Size: ${bytes(v.file.size)}` : '';
    const dateText = v.createdAt ? ` · Uploaded: ${fmtDate(v.createdAt)}` : '';
    const courseText = v.course?.title ? `Course: ${v.course.title}` : 'No course';
    const trainerText = v.trainer?.name ? ` · Trainer: ${v.trainer.name}` : '';
    const durText = v.durationSec ? ` · Duration: ${duration(v.durationSec)}` : '';

    if (!(await confirm({
      title: `Delete “${v.title}”?`,
      message: `This will permanently delete the video file from storage, its quiz, student progress and attempts.\n\n${courseText}${trainerText}${durText}${sizeText}${dateText}`,
      confirmLabel: 'Delete video',
    }))) return;

    try {
      setData((prev) => prev ? { ...prev, items: (prev.items || []).filter((item) => item._id !== v._id) } : prev);
      await api.del(`/admin/videos/${v._id}`);
      toast.success('Video and associated quiz deleted');
      reload();
    } catch (e) {
      toast.error(e.message);
      reload();
    }
  };

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title="Course videos" subtitle="Every video uploaded by trainers, with student completion." actions={<>
        <SearchInput className="w-52" value={f.q} onChange={(v) => setF((s) => ({ ...s, q: v }))} placeholder="Search videos" />
        <Select className="w-44" value={f.course} onChange={set('course')}><option value="">All courses</option>{(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select>
        <Select className="w-44" value={f.trainer} onChange={set('trainer')}><option value="">All trainers</option>{(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select className="w-36" value={f.status} onChange={set('status')}><option value="">All status</option><option value="published">Published</option><option value="draft">Draft</option></Select></>} />
      <SectionCard className="card-accent-purple" bodyClass=""><DataTable loading={loading} rows={data?.items} columns={[
        { key: 't', label: 'Video', render: (v) => (
          <button
            type="button"
            onClick={() => setPreviewVideo(v)}
            className="group flex items-center gap-3 min-w-[220px] max-w-[320px] text-left focus:outline-none"
            title="Preview video"
          >
            <span className="relative h-10 w-10 rounded-xl bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 grid place-items-center shrink-0 transition-colors group-hover:bg-[#078F91] group-hover:text-white">
              <Film className="h-5 w-5 transition-opacity group-hover:opacity-0" />
              <Play className="h-4 w-4 absolute opacity-0 transition-opacity group-hover:opacity-100" fill="currentColor" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-[#142B38] truncate group-hover:text-[#078F91] transition-colors">{v.title}</span>
              <span className="block text-xs text-[#667984] truncate">{v.chapterTitle}</span>
            </span>
          </button>
        ) },
        { key: 'c', label: 'Course', render: (v) => v.course?.title }, { key: 'tr', label: 'Trainer', render: (v) => v.trainer?.name },
        { key: 'u', label: 'Uploaded', render: (v) => fmtDate(v.createdAt) }, { key: 'd', label: 'Duration', render: (v) => duration(v.durationSec) },
        { key: 's', label: 'Status', render: (v) => (
          <div className="flex flex-col gap-1 items-start">
            <StatusBadge status={v.status} />
            {v.isSpecialUpload && <StatusBadge status={v.specialStatus || 'DRAFT'} />}
          </div>
        ) }, { key: 'a', label: 'Assigned', render: (v) => v.assignedStudents },
        { key: 'cp', label: 'Completed', render: (v) => <div className="w-28"><p className="text-xs mb-1 font-semibold">{v.completedStudents}/{v.assignedStudents}</p><ProgressBar value={v.assignedStudents ? (v.completedStudents / v.assignedStudents) * 100 : 0} height="h-1.5" /></div> },
        { key: 'x', label: '', render: (v) => (
          <div className="flex items-center gap-1.5 justify-end">
            <button type="button" className="btn-primary btn-sm" onClick={() => setPreviewVideo(v)} title="Preview video"><Play className="h-3.5 w-3.5" />Preview</button>
            <button type="button" className="btn-soft btn-sm" onClick={() => setSel(v)}><Eye className="h-3.5 w-3.5" />Students</button>
            <button type="button" className="btn-ghost btn-sm !px-2 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300" title="Delete video" onClick={() => delVideo(v)} aria-label="Delete video"><Trash2 className="h-4 w-4" /></button>
          </div>
        ) },
      ]} empty={<EmptyState title="No videos found" text="Videos uploaded by trainers appear here." />} /></SectionCard>
      <AdminVideoPreviewModal video={previewVideo} onClose={() => setPreviewVideo(null)} />
      <Modal open={Boolean(sel)} onClose={() => setSel(null)} size="lg" title={sel?.title} subtitle={`${sel?.course?.title} · ${sel?.trainer?.name}`} footer={<button className="btn-primary" onClick={() => setSel(null)}>Close</button>}>
        {!prog.data ? <p className="py-10 text-center text-sm text-[#667984]">Loading…</p> : <div className="border border-[#DFECEB] rounded-xl overflow-hidden"><DataTable rows={prog.data.students.map((s) => ({ ...s, _id: s.student._id }))} columns={[
          { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2.5"><Avatar user={r.student} size={30} /><span className="font-medium text-[#142B38]">{r.student.name}</span></div> },
          { key: 'w', label: 'Watched', render: (r) => <div className="w-28"><ProgressBar value={r.watchedPct} showLabel /></div> }, { key: 'a', label: 'Attempts', render: (r) => r.attempts }, { key: 'b', label: 'Best score', render: (r) => (r.bestScore == null ? '—' : `${r.bestScore}/5`) },
          { key: 'st', label: 'Status', render: (r) => (r.passed ? <StatusBadge status="completed" /> : r.watchCompleted ? <Badge tone="amber">Quiz pending</Badge> : <StatusBadge status={r.watchedPct ? 'in_progress' : 'not_started'} />) }, { key: 'l', label: 'Last activity', render: (r) => timeAgo(r.lastActivity) },
        ]} empty={<EmptyState compact title="No assigned students" />} /></div>}
      </Modal>
    </>
  );
}

export function AdminQuizzes() {
  const [f, setF] = useState({ kind: '', course: '', trainer: '', student: '', status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const set = (k) => (e) => { setF((s) => ({ ...s, [k]: e.target.value })); setPage(1); };
  const { data, loading, error, reload } = useApi(() => api.get('/admin/quizzes', { ...f, page, limit: 15 }), [JSON.stringify(f), page], { events: ['quiz:submitted'] });
  const meta = useApi(() => Promise.all([api.get('/admin/courses'), api.get('/admin/trainers')]), []);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title="Quiz monitoring" subtitle="Video quiz and weekly quiz attempts across all courses." />
      <div className="grid sm:grid-cols-3 gap-4 mb-5"><StatCard icon={ListChecks} label="Submitted attempts" value={data?.summary.attempts ?? '…'} indicatorColor="purple" /><StatCard icon={Trophy} label="Average score" value={`${data?.summary.avgPct ?? 0}%`} tone="coral" indicatorColor="coral" /><StatCard icon={CheckCircle2} label="Pass rate" value={`${data?.summary.passRate ?? 0}%`} tone="blue" indicatorColor="teal" /></div>
      <div className="card p-3.5 mb-5 grid sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <Select value={f.kind} onChange={set('kind')}><option value="">All quiz types</option><option value="video">Video quiz</option><option value="weekly">Weekly quiz</option></Select>
        <Select value={f.course} onChange={set('course')}><option value="">All courses</option>{(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select>
        <Select value={f.trainer} onChange={set('trainer')}><option value="">All trainers</option>{(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select value={f.student} onChange={set('student')}><option value="">All students</option>{(data?.students || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>
        <Select value={f.status} onChange={set('status')}><option value="">Any status</option><option value="completed">Completed</option><option value="in_progress">In progress</option></Select>
        <input type="date" className="input" value={f.from} onChange={set('from')} aria-label="From date" /><input type="date" className="input" value={f.to} onChange={set('to')} aria-label="To date" />
      </div>
      <SectionCard className="card-accent-coral" bodyClass=""><DataTable loading={loading} rows={data?.items} columns={[
        { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2.5 min-w-[150px]"><Avatar user={r.student} size={30} /><span className="font-semibold text-[#142C3A]">{r.student?.name}</span></div> },
        { key: 'c', label: 'Course', render: (r) => <div><p className="font-semibold text-[#142C3A]">{r.course}</p><p className="text-xs text-[#647681]">Trainer: {r.trainer}</p></div> },
        { key: 'q', label: 'Quiz', render: (r) => <div><p className="font-semibold text-[#142C3A]">{r.quizTitle}</p><Badge tone={r.quizType === 'video' ? 'blue' : 'amber'}>{r.quizType} · attempt {r.attemptNo}</Badge></div> },
        { key: 't', label: 'Questions', render: (r) => <span className="font-medium text-[#142C3A]">{r.totalQuestions}</span> }, { key: 'a', label: 'Attempted', render: (r) => <span className="font-medium text-[#142C3A]">{r.attempted}</span> }, { key: 'ok', label: 'Correct', render: (r) => <span className="text-emerald-600 font-bold">{r.correct}</span> }, { key: 'no', label: 'Incorrect', render: (r) => <span className="text-rose-500 font-bold">{r.incorrect}</span> },
        { key: 'm', label: 'Marks', render: (r) => <b className="text-[#142C3A] font-bold">{r.marks}/{r.maxMarks}</b> }, { key: 'p', label: 'Result', render: (r) => (r.status === 'Completed' ? <StatusBadge status={r.passed ? 'passed' : 'failed'} /> : <Badge tone="blue">In progress</Badge>) }, { key: 'd', label: 'Attempt date', render: (r) => <span className="text-xs text-[#526B78] font-medium">{fmtDateTime(r.date)}</span> },
      ]} empty={<EmptyState title="No quiz attempts" text="Attempts appear when students take quizzes." />} />
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} label="attempts" />}</SectionCard>
    </>
  );
}

export function Activity() {
  const [f, setF] = useState({ q: '', role: '', action: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const dq = useDebounce(f.q);
  const set = (k) => (e) => { setF((s) => ({ ...s, [k]: e.target.value })); setPage(1); };
  const { data, loading, error, reload } = useApi(() => api.get('/admin/activity', { ...f, q: dq, page, limit: 25 }), [dq, f.role, f.action, f.from, f.to, page], { events: ['activity:new'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const tone = (a) => (a.includes('delete') || a.includes('revoke') || a.includes('failed') || a.includes('deactivate') || a === 'login_blocked' ? 'red' : a.includes('login') || a.includes('logout') ? 'blue' : a.includes('create') || a.includes('upload') || a.includes('publish') || a.includes('issue') ? 'green' : 'slate');
  return (
    <>
      <PageHeader title="Activity history" subtitle="Sign-ins, course activity, uploads, quiz submissions, attendance and administrative actions." />
      <div className="card p-3.5 mb-5 flex flex-wrap gap-3"><SearchInput className="flex-1 min-w-0 w-full sm:min-w-[220px] sm:w-auto" value={f.q} onChange={(v) => { setF((s) => ({ ...s, q: v })); setPage(1); }} placeholder="Search user, action or detail" />
        <Select className="w-full sm:w-40" value={f.role} onChange={set('role')}><option value="">All roles</option><option value="admin">Admin</option><option value="trainer">Trainer</option><option value="student">Student</option></Select>
        <Select className="w-full sm:w-52" value={f.action} onChange={set('action')}><option value="">All actions</option>{(data?.actions || []).map((a) => <option key={a} value={a}>{cap(a)}</option>)}</Select>
        <input type="date" className="input w-full sm:w-40" value={f.from} onChange={set('from')} aria-label="From date" /><input type="date" className="input w-full sm:w-40" value={f.to} onChange={set('to')} aria-label="To date" /></div>
      <SectionCard className="card-accent-navy" bodyClass=""><DataTable loading={loading} rows={data?.items} columns={[
        { key: 'at', label: 'Date & time', render: (r) => <span className="whitespace-nowrap text-xs text-[#526B78] font-medium">{fmtDateTime(r.at)}</span> }, { key: 'u', label: 'Account', render: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.userName} size={28} /><span className="font-semibold text-[#142C3A]">{r.userName}</span></div> },
        { key: 'r', label: 'Role', render: (r) => <span className="capitalize font-medium text-[#142C3A]">{r.role}</span> }, { key: 'a', label: 'Action', render: (r) => <Badge tone={tone(r.action)}>{cap(r.action)}</Badge> }, { key: 'd', label: 'Details', render: (r) => <span className="text-xs text-[#647681]">{r.detail || '—'}</span> },
      ]} empty={<EmptyState title="No matching activity" />} />
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} label="events" />}</SectionCard>
    </>
  );
}
