import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, BookOpen, Users, Video, Eye, Trophy, CheckCircle2, ListChecks, Trash2 } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SearchInput, Select, Avatar, Badge, EmptyState, PageLoader, ErrorState, Toggle, StatusBadge, Tabs, SectionCard, StatCard, DataTable, ProgressBar, useConfirm, Modal } from '../../components/ui.jsx';
import { fmtDate, fmtDateTime, duration, timeAgo } from '../../utils/format.js';
import { SafeTrainerDeleteModal } from './Accounts.jsx';

export function TrainerList() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useApi(() => api.get('/admin/trainers', { q: dq, status }), [dq, status], { events: ['presence:update', 'assignment:changed'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader
        title="Trainers"
        subtitle="Select a trainer to view their courses, students, videos and student results."
        actions={
          <div className="flex w-full sm:w-auto flex-col sm:flex-row gap-2.5">
            <SearchInput className="w-full sm:w-56" value={q} onChange={setQ} placeholder="Search trainers" />
            <Select className="w-full sm:w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
        }
      />
      {loading && !data ? <PageLoader /> : !(data?.items?.length) ? <div className="card"><EmptyState title="No trainers found" text="Create trainer accounts from Account management." /></div> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 w-full min-w-0 items-stretch">
          {(data?.items || []).map((t) => (
            <article
              key={t._id}
              onClick={() => nav(`/admin/trainers/${t._id}`)}
              className="card card-hover card-accent-teal p-5 cursor-pointer h-full min-h-[260px] flex flex-col min-w-0 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <Avatar user={t} size={52} />
                  {t.online && <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" />}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-[#142B38] truncate leading-snug">{t.name}</h3>
                  <p className="text-xs text-[#667984] flex items-center gap-1.5 mt-0.5 min-w-0">
                    <Mail className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
                    <span className="truncate">{t.email}</span>
                  </p>
                  <p className="text-xs text-[#667984]/85 mt-0.5 truncate">Last login {timeAgo(t.lastLoginAt)}</p>
                </div>
                <div className="shrink-0 self-start">
                  <StatusBadge status={t.status} />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 mt-4">
                {[[BookOpen, t.courses.length, 'Courses'], [Users, t.studentCount, 'Students'], [Video, t.videoCount, 'Videos']].map(([I, n, l]) => (
                  <div key={l} className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] px-2 py-2.5 flex flex-col items-center justify-center text-center min-w-0">
                    <I className="h-4 w-4 text-[#078F91] shrink-0 mb-1" />
                    <p className="font-extrabold text-lg leading-tight text-[#142B38] tabular-nums">{n}</p>
                    <p className="text-[9px] sm:text-[10px] text-[#667984] uppercase tracking-wide whitespace-nowrap mt-0.5">{l}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-start gap-1.5 mt-4 min-h-[28px]">
                {t.courses.length ? (
                  t.courses.map((c) => (
                    <Badge key={c._id} tone="purple" className="max-w-full truncate">
                      {c.title}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-[#667984]">No courses assigned</span>
                )}
              </div>

              <div className="mt-auto pt-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#078F91] py-1">
                  <Eye className="h-3.5 w-3.5 shrink-0" />View profile
                </span>
              </div>
            </article>
          ))}
        </div>)}
    </>
  );
}

export function TrainerDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('overview');
  const [assign, setAssign] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { data, error, reload } = useApi(() => api.get(`/admin/trainers/${id}`), [id], { events: ['assignment:changed', 'quiz:submitted', 'progress:update', 'video:published'] });
  const allCourses = useApi(() => api.get('/admin/courses'), [assign]);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { trainer: t, courses, students, videos, quizPerformance: qp } = data;
  const setStatus = async (v) => {
    if (!v && !(await confirm({ title: `Deactivate ${t.name}?`, message: 'The trainer will be signed out immediately.', confirmLabel: 'Deactivate' }))) return;
    try { await api.patch(`/admin/users/${t._id}/status`, { status: v ? 'active' : 'inactive' }); toast.success(v ? 'Trainer activated' : 'Trainer deactivated'); reload(); } catch (e) { toast.error(e.message); }
  };
  const assignCourse = async (course, on) => {
    const existing = (course.trainers?.length ? course.trainers : (course.trainer ? [course.trainer] : [])).map((x) => String(x._id || x));
    const next = on ? [...new Set([...existing, String(t._id)])] : existing.filter((x) => x !== String(t._id));
    if (next.length > 3) return toast.error('A course can have at most 3 trainers');
    try { await api.patch(`/admin/courses/${course._id}`, { trainerIds: next }); toast.success(on ? 'Course assigned' : 'Course unassigned'); reload(); allCourses.reload(); } catch (e) { toast.error(e.message); }
  };
  return (
    <>
      <Link to="/admin/trainers" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#078F91] hover:underline mb-4"><ArrowLeft className="h-4 w-4" />All trainers</Link>
      <div className="card p-5 flex flex-wrap items-center gap-5 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs">
        <div className="relative"><Avatar user={t} size={76} />{t.online && <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" />}</div>
        <div className="flex-1 min-w-[220px]"><h1 className="text-2xl font-extrabold text-[#142B38]">{t.name}</h1><div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#667984] mt-1"><span className="flex items-center gap-1.5"><Mail className="h-4 w-4 text-[#078F91]" />{t.email}</span>{t.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-[#078F91]" />{t.phone}</span>}<span>Last login {fmtDateTime(t.lastLoginAt)}</span></div></div>
        <div className="flex items-center gap-3">
          <StatusBadge status={t.status} />
          <Toggle checked={t.status === 'active'} onChange={setStatus} label="Active" />
          <button className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" />Delete
          </button>
        </div>
      </div>
      <SafeTrainerDeleteModal trainer={deleteOpen ? t : null} onClose={() => setDeleteOpen(false)} onDeleted={() => nav('/admin/trainers')} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
        <StatCard icon={BookOpen} label="Assigned courses" value={courses.length} tone="purple" /><StatCard icon={Users} label="Assigned students" value={students.length} tone="blue" />
        <StatCard icon={Video} label="Uploaded videos" value={videos.length} hint={`${videos.filter((v) => v.status === 'published').length} published`} tone="amber" /><StatCard icon={Trophy} label="Student avg score" value={`${qp.averagePct}%`} tone="coral" hint={`${qp.passRate}% pass rate`} />
      </div>
      <div className="mt-6"><Tabs variant="capsule" value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'courses', label: 'Courses', count: courses.length }, { id: 'students', label: 'Students', count: students.length }, { id: 'videos', label: 'Videos', count: videos.length }, { id: 'performance', label: 'Quiz performance' }]} /></div>

      {tab === 'overview' && <div className="grid lg:grid-cols-2 gap-5">
        <SectionCard title="Teams">{data.teams.length ? <ul className="divide-y divide-[#DFECEB]">{data.teams.map((x) => <li key={x._id} className="py-2.5 flex justify-between text-sm"><span className="font-medium text-[#142B38]">{x.name}</span><span className="text-[#667984]">{x.studentCount} students</span></li>)}</ul> : <EmptyState compact title="No teams" />}</SectionCard>
        <SectionCard title="Course summary">{courses.length ? <ul className="divide-y divide-[#DFECEB]">{courses.map((c) => <li key={c._id} className="py-2.5 text-sm font-medium text-[#142B38]">{c.title} <span className="text-[#667984] font-normal">{c.code}</span></li>)}</ul> : <EmptyState compact title="No courses assigned" />}</SectionCard>
      </div>}

      {tab === 'courses' && <SectionCard title="Assign courses" subtitle="Toggle courses on or off for this trainer. Students in their teams see changes instantly." bodyClass="">
        <ul className="divide-y divide-[#DFECEB]">{(allCourses.data?.items || []).map((c) => { const list = c.trainers?.length ? c.trainers : (c.trainer ? [c.trainer] : []); const mine = list.some((x) => String(x._id || x) === String(t._id)); const others = list.filter((x) => String(x._id || x) !== String(t._id)).map((x) => x.name).filter(Boolean); return <li key={c._id} className="flex items-center gap-4 px-5 py-3"><div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate text-[#142B38]">{c.title}</p><p className="text-xs text-[#667984]">{others.length ? `Also with ${others.join(', ')}` : `${c.publishedVideos}/${c.videoCount} videos published`}</p></div><Toggle checked={mine} onChange={(v) => assignCourse(c, v)} label={`Assign ${c.title}`} /></li>; })}</ul>
      </SectionCard>}

      {tab === 'students' && <SectionCard bodyClass=""><DataTable rows={students} columns={[
        { key: 'n', label: 'Student', render: (s) => <div className="flex items-center gap-3"><Avatar user={s} size={34} /><div><p className="font-semibold text-[#142B38]">{s.name}</p><p className="text-xs text-[#667984]">{s.team}</p></div></div> },
        { key: 'p', label: 'Progress', render: (s) => <div className="w-36"><ProgressBar value={s.progressPct || 0} showLabel /></div> },
        { key: 'v', label: 'Lessons', render: (s) => `${s.completedVideos || 0}/${s.totalVideos || 0}` },
        { key: 'q', label: 'Avg score', render: (s) => `${s.avgPct || 0}%` },
        { key: 'a', label: '', render: (s) => <Link className="btn-soft btn-sm" to={`/admin/students/${s._id}`}>View progress</Link> },
      ]} empty={<EmptyState compact title="No students assigned" />} /></SectionCard>}

      {tab === 'videos' && <SectionCard bodyClass=""><DataTable rows={videos} columns={[
        { key: 't', label: 'Video', render: (v) => <div><p className="font-semibold text-[#142B38]">{v.title}</p><p className="text-xs text-[#667984]">{v.course?.title} · {v.chapterTitle}</p></div> },
        { key: 'd', label: 'Duration', render: (v) => duration(v.durationSec) }, { key: 's', label: 'Status', render: (v) => <StatusBadge status={v.status} /> }, { key: 'u', label: 'Uploaded', render: (v) => fmtDate(v.createdAt) },
      ]} empty={<EmptyState compact title="No videos uploaded" />} /></SectionCard>}

      {tab === 'performance' && <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4"><StatCard icon={ListChecks} label="Total attempts" value={qp.attempts} /><StatCard icon={CheckCircle2} label="Pass rate" value={`${qp.passRate}%`} tone="coral" /><StatCard icon={Video} label="Video quiz attempts" value={qp.video} tone="blue" /><StatCard icon={Trophy} label="Weekly quiz attempts" value={qp.weekly} tone="amber" /></div>}
    </>
  );
}
