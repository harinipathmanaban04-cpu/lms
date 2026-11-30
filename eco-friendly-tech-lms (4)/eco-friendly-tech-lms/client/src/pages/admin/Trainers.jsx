import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, BookOpen, Users, Video, Eye, Trophy, CheckCircle2, ListChecks } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SearchInput, Select, Avatar, Badge, EmptyState, PageLoader, ErrorState, Toggle, StatusBadge, Tabs, SectionCard, StatCard, DataTable, ProgressBar, useConfirm, Modal } from '../../components/ui.jsx';
import { fmtDate, fmtDateTime, duration, timeAgo } from '../../utils/format.js';

export function TrainerList() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useApi(() => api.get('/admin/trainers', { q: dq, status }), [dq, status], { events: ['presence:update', 'assignment:changed'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title="Trainers" subtitle="Select a trainer to view their courses, students, videos and student results." actions={<><SearchInput className="w-56" value={q} onChange={setQ} placeholder="Search trainers" /><Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select></>} />
      {loading && !data ? <PageLoader /> : !(data?.items?.length) ? <div className="card"><EmptyState title="No trainers found" text="Create trainer accounts from Account management." /></div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 w-full min-w-0">
          {(data?.items || []).map((t) => (
            <article key={t._id} onClick={() => nav(`/admin/trainers/${t._id}`)} className="card card-hover card-accent-blue p-5 cursor-pointer h-[250px] flex flex-col min-w-0 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs">
              <div className="flex items-start gap-3.5"><div className="relative"><Avatar user={t} size={52} />{t.online && <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" />}</div><div className="min-w-0 flex-1"><h3 className="font-bold text-[#142B38] truncate">{t.name}</h3><p className="text-xs text-[#667984] truncate flex items-center gap-1.5"><Mail className="h-3 w-3 text-[#078F91]" />{t.email}</p><p className="text-xs text-[#667984]/80 mt-0.5">Last login {timeAgo(t.lastLoginAt)}</p></div><StatusBadge status={t.status} /></div>
              <div className="grid grid-cols-3 gap-2 mt-4">{[[BookOpen, t.courses.length, 'Courses'], [Users, t.studentCount, 'Students'], [Video, t.videoCount, 'Videos']].map(([I, n, l]) => <div key={l} className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] py-2.5 text-center"><I className="h-4 w-4 mx-auto text-[#078F91]" /><p className="font-extrabold text-lg leading-tight text-[#142B38]">{n}</p><p className="text-[10px] text-[#667984] uppercase tracking-wide">{l}</p></div>)}</div>
              <div className="flex flex-wrap gap-1.5 mt-4 overflow-hidden max-h-[26px]">{t.courses.length ? t.courses.map((c) => <Badge key={c._id} tone="purple">{c.title}</Badge>) : <span className="text-xs text-[#667984]">No courses assigned</span>}</div>
              <span className="mt-auto text-xs font-semibold text-[#078F91] flex items-center gap-1.5"><Eye className="h-3.5 w-3.5" />View profile</span>
            </article>))}
        </div>)}
    </>
  );
}

export function TrainerDetail() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('overview');
  const [assign, setAssign] = useState(false);
  const { data, error, reload } = useApi(() => api.get(`/admin/trainers/${id}`), [id], { events: ['assignment:changed', 'quiz:submitted', 'progress:update', 'video:published'] });
  const allCourses = useApi(() => api.get('/admin/courses'), [assign]);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { trainer: t, courses, students, videos, quizPerformance: qp } = data;
  const setStatus = async (v) => {
    if (!v && !(await confirm({ title: `Deactivate ${t.name}?`, message: 'The trainer will be signed out immediately.', confirmLabel: 'Deactivate' }))) return;
    try { await api.patch(`/admin/users/${t._id}/status`, { status: v ? 'active' : 'inactive' }); toast.success(v ? 'Trainer activated' : 'Trainer deactivated'); reload(); } catch (e) { toast.error(e.message); }
  };
  const assignCourse = async (cid, on) => { try { await api.patch(`/admin/courses/${cid}`, { trainerId: on ? t._id : null }); toast.success(on ? 'Course assigned' : 'Course unassigned'); reload(); allCourses.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <>
      <Link to="/admin/trainers" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#078F91] hover:underline mb-4"><ArrowLeft className="h-4 w-4" />All trainers</Link>
      <div className="card p-5 flex flex-wrap items-center gap-5 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs">
        <div className="relative"><Avatar user={t} size={76} />{t.online && <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" />}</div>
        <div className="flex-1 min-w-[220px]"><h1 className="text-2xl font-extrabold text-[#142B38]">{t.name}</h1><div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#667984] mt-1"><span className="flex items-center gap-1.5"><Mail className="h-4 w-4 text-[#078F91]" />{t.email}</span>{t.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-[#078F91]" />{t.phone}</span>}<span>Last login {fmtDateTime(t.lastLoginAt)}</span></div></div>
        <div className="flex items-center gap-3"><StatusBadge status={t.status} /><Toggle checked={t.status === 'active'} onChange={setStatus} label="Active" /></div>
      </div>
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
        <ul className="divide-y divide-[#DFECEB]">{(allCourses.data?.items || []).map((c) => { const mine = c.trainer?._id === t._id; const other = c.trainer && !mine; return <li key={c._id} className="flex items-center gap-4 px-5 py-3"><div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate text-[#142B38]">{c.title}</p><p className="text-xs text-[#667984]">{other ? `Currently with ${c.trainer.name}` : `${c.publishedVideos}/${c.videoCount} videos published`}</p></div><Toggle checked={mine} onChange={(v) => assignCourse(c._id, v)} label={`Assign ${c.title}`} /></li>; })}</ul>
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
