import { Link, useParams } from 'react-router-dom';
import { Video, Users, ArrowLeft, Film } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, PageLoader, ErrorState, EmptyState, ProgressBar, SectionCard, Avatar, DataTable, StatusBadge, cx } from '../../components/ui.jsx';
import { CourseCover } from '../admin/Courses.jsx';
import { duration } from '../../utils/format.js';

export function MyCourses() {
  const { data, error, reload } = useApi(() => api.get('/trainer/courses'), [], { events: ['assignment:changed', 'video:published', 'progress:update'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  return (
    <>
      <PageHeader title="My courses" subtitle="Courses assigned to you by the administrator. New assignments appear here instantly." />
      {!(data?.items?.length) ? <div className="card"><EmptyState title="No courses assigned yet" text="When the administrator assigns a course it will show up here automatically." /></div> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{(data?.items || []).map((c, idx) => (
          <Link key={c._id} to={`/trainer/courses/${c._id}`} className={cx('card card-hover overflow-hidden flex flex-col min-h-[350px] h-[350px] bg-white border border-[#DFECEB] text-[#142B38] card-accent-none shadow-xs', ['course-card-accent-navy', 'course-card-accent-teal', 'course-card-accent-coral', 'course-card-accent-purple'][idx % 4])}>
            <CourseCover course={c} className="h-32 shrink-0" />
            <div className="p-4 flex-1 flex flex-col justify-between min-h-0">
              <div>
                <h3 className="font-bold text-[#142B38] text-base line-clamp-2">{c.title}</h3>
                <p className="text-xs text-[#667984] mt-1.5 line-clamp-2 min-h-[32px]">{c.description || 'No description'}</p>
                <div className="flex gap-4 text-xs text-[#667984] mt-3">
                  <span className="flex items-center gap-1.5"><Film className="h-3.5 w-3.5 text-[#078F91]" />{c.publishedVideos}/{c.videoCount} videos</span>
                  <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-[#FF704B]" />{c.studentCount} students</span>
                </div>
              </div>
              <div className="mt-auto pt-3 border-t border-[#DFECEB]">
                <p className="text-[11px] font-semibold text-[#667984] mb-1.5">Average student progress</p>
                <ProgressBar value={c.avgProgress} tone="teal" showLabel />
              </div>
            </div>
          </Link>))}</div>)}
    </>
  );
}

export function CourseDetail() {
  const { id } = useParams();
  const { data, error, reload } = useApi(() => api.get(`/trainer/courses/${id}`), [id], { events: ['progress:update', 'assignment:changed', 'video:published'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { course, students, videos } = data;
  return (
    <>
      <Link to="/trainer/courses" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#078F91] hover:underline mb-4"><ArrowLeft className="h-4 w-4" />My courses</Link>
      <PageHeader title={course.title} subtitle={course.description} actions={<Link to="/trainer/videos" className="btn-primary"><Video className="h-4 w-4" />Manage videos</Link>} />
      <div className="grid lg:grid-cols-2 gap-5">
        <SectionCard className="card-accent-purple" title="Course videos" subtitle="With the number of students who completed each" bodyClass="">
          <DataTable rows={videos} columns={[{ key: 'seq', label: '#', render: (v) => v.sequence }, { key: 't', label: 'Video', render: (v) => <div><p className="font-semibold text-[#142B38]">{v.title}</p><p className="text-xs text-[#667984]">{v.chapterTitle} · {duration(v.durationSec)}</p></div> }, { key: 's', label: 'Status', render: (v) => <StatusBadge status={v.status} /> }, { key: 'c', label: 'Completed', render: (v) => `${v.completedStudents}/${v.totalStudents}` }]} empty={<EmptyState compact title="No videos uploaded" />} />
        </SectionCard>
        <SectionCard className="card-accent-teal" title="Assigned students" bodyClass="">
          <DataTable rows={students} columns={[{ key: 'n', label: 'Student', render: (s) => <div className="flex items-center gap-2.5"><Avatar user={s} size={32} /><span className="font-semibold text-[#142B38]">{s.name}</span>{s.online && <span className="h-2 w-2 rounded-full bg-emerald-500" />}</div> }, { key: 'p', label: 'Progress', render: (s) => <div className="w-32"><ProgressBar value={s.progress?.progressPct || 0} showLabel /></div> }, { key: 'a', label: '', render: (s) => <Link className="btn-soft btn-sm" to={`/trainer/students/${s._id}`}>Details</Link> }]} empty={<EmptyState compact title="No students assigned" />} />
        </SectionCard>
      </div>
    </>
  );
}
