import { useState } from 'react';
import { Trophy, CheckCircle2, XCircle, Clock, GraduationCap, Film } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, StatCard, SectionCard, DataTable, Select, Avatar, ProgressBar, StatusBadge, PageLoader, ErrorState, EmptyState, Badge } from '../../components/ui.jsx';
import { fmtDateTime } from '../../utils/format.js';

export default function Results() {
  const [course, setCourse] = useState('');
  const [student, setStudent] = useState('');
  const { data, error, reload } = useApi(() => api.get('/trainer/results', { course, student }), [course, student], { events: ['quiz:submitted', 'progress:update'] });
  const courses = useApi(() => api.get('/trainer/courses'), []);
  const studs = useApi(() => api.get('/trainer/students'), []);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const s = data.summary;
  return (
    <>
      <PageHeader title="Results & performance" subtitle="Video completion, quiz marks and course progress for your students." actions={<><Select className="w-48" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All courses</option>{(courses.data?.items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select><Select className="w-48" value={student} onChange={(e) => setStudent(e.target.value)}><option value="">All students</option>{(studs.data?.items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></>} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard icon={Trophy} label="Average score" value={`${s.avgPct}%`} tone="coral" indicatorColor="coral" /><StatCard icon={Film} label="Lessons completed" value={`${s.completedLessons}/${s.totalLessons}`} indicatorColor="purple" /><StatCard icon={CheckCircle2} label="Passed quizzes" value={s.passedQuizzes} tone="brand" indicatorColor="teal" /><StatCard icon={XCircle} label="Failed quizzes" value={s.failedQuizzes} tone="slate" indicatorColor="coral" /><StatCard icon={Clock} label="Pending quizzes" value={s.pendingQuizzes} tone="amber" indicatorColor="navy" />
      </div>
      <SectionCard className="mt-6 card-accent-green" accent="green" title="Student results" bodyClass=""><DataTable rows={data.rows.map((r) => ({ ...r, _id: `${r.student._id}-${r.courseId}` }))} columns={[
        { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2.5 min-w-[170px]"><Avatar user={r.student} size={32} /><span className="font-semibold text-[#142C3A]">{r.student.name}</span></div> }, { key: 'c', label: 'Course', render: (r) => <span className="font-medium text-[#142C3A]">{r.title}</span> },
        { key: 'cp', label: 'Completion', render: (r) => <div className="w-32"><ProgressBar value={r.progressPct} showLabel /></div> }, { key: 'v', label: 'Videos', render: (r) => <span className="font-medium text-[#142C3A]">{r.completedVideos}/{r.totalVideos}</span> },
        { key: 'vq', label: 'Video quiz', render: (r) => <span className="font-medium text-[#142C3A]">{r.videoQuizObtained}/${r.videoQuizMax}</span> }, { key: 'wq', label: 'Weekly quiz', render: (r) => <span className="font-medium text-[#142C3A]">{r.weeklyObtained}/${r.weeklyMax}</span> }, { key: 'tm', label: 'Total marks', render: (r) => <b className="text-[#142C3A] font-bold">{r.totalMarks}/{r.totalMax}</b> },
        { key: 'a', label: 'Avg %', render: (r) => <Badge tone={r.avgPct >= 70 ? 'green' : r.avgPct >= 40 ? 'amber' : 'slate'}>{r.avgPct}%</Badge> }, { key: 'pf', label: 'Pass / Fail / Pending', render: (r) => <span className="whitespace-nowrap"><b className="text-emerald-600">{r.passedQuizzes}</b> / <b className="text-rose-500">{r.failedQuizzes}</b> / <b className="text-amber-500">{r.pendingQuizzes}</b></span> },
      ]} empty={<EmptyState title="No results yet" />} /></SectionCard>
      <SectionCard className="mt-5 card-accent-green" accent="green" title="Recent quiz attempts" bodyClass=""><DataTable rows={data.attempts.slice(0, 50)} columns={[
        { key: 's', label: 'Student', render: (a) => <span className="font-semibold text-[#142C3A]">{a.student?.name}</span> }, { key: 'q', label: 'Quiz', render: (a) => <div><p className="font-semibold text-[#142C3A]">{a.quiz?.title}</p><Badge tone={a.kind === 'video' ? 'blue' : 'amber'}>{a.kind}</Badge></div> }, { key: 'n', label: 'Attempt', render: (a) => <span className="text-[#647681] font-mono">#{a.attemptNo}</span> },
        { key: 'ok', label: 'Correct', render: (a) => <span className="font-medium text-[#142C3A]">{a.correct}/{a.totalQuestions}</span> }, { key: 'm', label: 'Marks', render: (a) => <b className="text-[#142C3A] font-bold">{a.marks}/{a.maxMarks}</b> }, { key: 'r', label: 'Result', render: (a) => <StatusBadge status={a.passed ? 'passed' : 'failed'} /> }, { key: 'd', label: 'Submitted', render: (a) => <span className="text-xs text-[#526B78] font-medium">{fmtDateTime(a.submittedAt)}</span> },
      ]} empty={<EmptyState compact title="No attempts yet" />} /></SectionCard>
    </>
  );
}
