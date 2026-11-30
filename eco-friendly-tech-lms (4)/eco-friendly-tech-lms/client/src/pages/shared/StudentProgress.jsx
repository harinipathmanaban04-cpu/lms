import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, CheckCircle2, Circle, Clock, Trophy, Film, ClipboardList, Users } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageLoader, ErrorState, Avatar, StatCard, SectionCard, ProgressBar, Badge, StatusBadge, DataTable, EmptyState } from '../../components/ui.jsx';
import { fmtDateTime, timeAgo } from '../../utils/format.js';

export default function StudentProgress({ role }) {
  const { id } = useParams();
  const base = `/${role}`;
  const { data, error, reload } = useApi(() => api.get(role === 'admin' ? `/admin/students/${id}/progress` : `/trainer/students/${id}`), [id], { events: ['progress:update', 'quiz:submitted'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { student, progress: p } = data;
  const o = p.overall;
  return (
    <>
      <Link to={role === 'admin' ? '/admin/accounts' : '/trainer/students'} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#078F91] hover:underline mb-4"><ArrowLeft className="h-4 w-4" />Back</Link>
      <div className="card card-accent-purple p-5 flex flex-wrap items-center gap-5 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs">
        <div className="relative"><Avatar user={student} size={72} />{student.online && <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" />}</div>
        <div className="min-w-0 flex-1"><h1 className="text-2xl font-bold text-[#142B38]">{student.name}</h1><div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#667984] mt-1"><span className="flex items-center gap-1.5"><Mail className="h-4 w-4 text-[#078F91]" />{student.email}</span>{student.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4 text-[#078F91]" />{student.phone}</span>}{p.teamName && <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-[#078F91]" />{p.teamName}</span>}</div></div>
        <div className="text-right"><StatusBadge status={student.status} /><p className="text-xs text-[#667984] mt-1.5">Last activity {timeAgo(o.lastActivity)}</p></div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
        <StatCard icon={CheckCircle2} label="Lessons completed" value={`${o.completedVideos}/${o.totalVideos}`} hint={`${o.progressPct}% overall`} indicatorColor="purple" />
        <StatCard icon={Film} label="Video quiz marks" value={`${o.videoQuizObtained}/${o.videoQuizMax}`} tone="blue" indicatorColor="teal" />
        <StatCard icon={ClipboardList} label="Weekly quiz marks" value={`${o.weeklyObtained}/${o.weeklyMax}`} tone="amber" indicatorColor="coral" />
        <StatCard icon={Trophy} label="Average score" value={`${o.avgPct}%`} tone="deep" hint={`${o.passedQuizzes} passed · ${o.failedQuizzes} failed`} indicatorColor="navy" />
      </div>
      {p.courses.length === 0 && <div className="card mt-5"><EmptyState title="No courses assigned" text="This student has no assigned courses yet." /></div>}
      {p.courses.map((c) => (
        <SectionCard key={c.courseId} className="card-accent-purple mt-5" title={c.title} subtitle={`${c.completedVideos}/${c.totalVideos} lessons · ${c.completedChapters}/${c.totalChapters} chapters · ${c.attempts} quiz attempts`} actions={<div className="w-40"><ProgressBar value={c.progressPct} showLabel /></div>} bodyClass="">
          <DataTable rows={c.videos} columns={[
            { key: 'title', label: 'Lesson', render: (v) => <div className="min-w-[180px]"><p className="font-semibold text-[#142C3A]">{v.title}</p><p className="text-xs text-[#647681]">{v.chapterTitle}</p></div> },
            { key: 'w', label: 'Watched', render: (v) => <div className="w-32"><ProgressBar value={v.watchedPct} showLabel tone={v.watchCompleted ? 'brand' : 'amber'} /></div> },
            { key: 'at', label: 'Quiz attempts', render: (v) => v.attempts.length ? <div className="flex flex-wrap gap-1.5">{v.attempts.map((a) => <Badge key={a.attemptNo} tone={a.passed ? 'green' : 'red'}>#{a.attemptNo}: {a.marks}/{a.maxMarks}</Badge>)}</div> : <span className="text-[#647681] text-xs">Not attempted</span> },
            { key: 's', label: 'Status', render: (v) => (v.passed ? <span className="flex items-center gap-1.5 text-emerald-700 text-sm font-semibold"><CheckCircle2 className="h-4 w-4" />Completed</span> : v.watchCompleted ? <span className="flex items-center gap-1.5 text-amber-700 text-sm font-semibold"><Clock className="h-4 w-4" />Quiz pending</span> : <span className="flex items-center gap-1.5 text-[#647681] text-sm"><Circle className="h-4 w-4" />{v.watchedPct ? 'In progress' : 'Not started'}</span>) },
            { key: 'l', label: 'Last activity', render: (v) => <span className="text-xs text-[#647681]">{timeAgo(v.lastActivity)}</span> },
          ]} empty={<EmptyState compact title="No published lessons yet" />} />
        </SectionCard>))}
      {p.weeklyAttempts.length > 0 && <SectionCard className="card-accent-teal mt-5" title="Weekly quiz attempts" bodyClass="">
        <DataTable rows={p.weeklyAttempts.map((a, i) => ({ ...a, _id: i }))} columns={[{ key: 'quiz', label: 'Quiz' }, { key: 'week', label: 'Week' }, { key: 'attemptNo', label: 'Attempt' }, { key: 'c', label: 'Correct', render: (a) => `${a.correct}/${a.total}` }, { key: 'm', label: 'Marks', render: (a) => `${a.marks}/${a.maxMarks}` }, { key: 'p', label: 'Result', render: (a) => <StatusBadge status={a.passed ? 'passed' : 'failed'} /> }, { key: 'd', label: 'Date', render: (a) => fmtDateTime(a.submittedAt) }]} />
      </SectionCard>}
    </>
  );
}
