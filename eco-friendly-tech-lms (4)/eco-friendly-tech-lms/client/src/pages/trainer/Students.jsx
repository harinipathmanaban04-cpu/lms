import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, SearchInput, Avatar, PageLoader, ErrorState, EmptyState, ProgressBar, Badge, SectionCard, DataTable } from '../../components/ui.jsx';
import { timeAgo } from '../../utils/format.js';

export default function MyStudents() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const { data, error, reload } = useApi(() => api.get('/trainer/students'), [], { events: ['progress:update', 'quiz:submitted', 'assignment:changed', 'presence:update'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const rows = (data?.items || []).filter((s) => !q || `${s.name} ${s.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="My students" subtitle="Only students assigned to you by the administrator. Select a student for detailed progress." actions={<SearchInput className="w-64" value={q} onChange={setQ} placeholder="Search students" />} />
      <SectionCard className="card-accent-blue" accent="blue" bodyClass=""><DataTable onRowClick={(s) => nav(`/trainer/students/${s._id}`)} rows={rows} columns={[
        { key: 'n', label: 'Student', render: (s) => <div className="flex items-center gap-3 min-w-[210px]"><div className="relative"><Avatar user={s} size={40} />{s.online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" />}</div><div className="min-w-0"><p className="font-semibold text-[#142C3A] truncate">{s.name}</p><p className="text-xs text-[#647681] truncate">{s.email}</p></div></div> },
        { key: 'c', label: 'Course', render: (s) => <div className="flex flex-wrap gap-1 max-w-[200px]">{s.courses?.length ? s.courses.map((c) => <Badge key={c.courseId} tone="brand">{c.title}</Badge>) : '—'}</div> },
        { key: 'p', label: 'Completion', render: (s) => <div className="w-36"><ProgressBar value={s.overall?.progressPct || 0} showLabel /></div> },
        { key: 'v', label: 'Videos', render: (s) => <span className="font-medium text-[#142C3A]"><b className="text-[#142C3A]">{s.overall?.completedVideos || 0}</b> done · <span className="text-[#647681]">{s.overall?.remainingVideos || 0} left</span></span> },
        { key: 'vq', label: 'Video quiz', render: (s) => <span className="font-medium text-[#142C3A]">{s.overall?.videoQuizObtained || 0}/{s.overall?.videoQuizMax || 0}</span> }, { key: 'wq', label: 'Weekly quiz', render: (s) => <span className="font-medium text-[#142C3A]">{s.overall?.weeklyObtained || 0}/{s.overall?.weeklyMax || 0}</span> },
        { key: 'l', label: 'Last activity', render: (s) => <span className="text-xs text-[#526B78] font-medium">{timeAgo(s.overall?.lastActivity || s.lastActivityAt)}</span> },
        { key: 'o', label: 'Performance', render: (s) => <Badge tone={(s.overall?.avgPct || 0) >= 70 ? 'green' : (s.overall?.avgPct || 0) >= 40 ? 'amber' : 'slate'}>{s.overall?.avgPct || 0}%</Badge> },
      ]} empty={<EmptyState title="No students found" text="Students appear here once the administrator adds them to your team." />} /></SectionCard>
    </>
  );
}
