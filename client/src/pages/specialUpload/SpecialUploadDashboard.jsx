import { Link, useOutletContext } from 'react-router-dom';
import { BookOpen, UploadCloud, Clock, CheckCircle2, Rocket, AlertTriangle, ArrowRight, Film } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, SolidStatCard, SectionCard, DataTable, StatusBadge, EmptyState, ErrorState } from '../../components/ui.jsx';
import { duration, fmtDateTime } from '../../utils/format.js';

export default function SpecialUploadDashboard() {
  const { courses = [] } = useOutletContext() || {};
  const { data, loading, error, reload } = useApi(
    () => api.get('/special-upload/dashboard'),
    [],
    { events: ['special-video:updated', 'video:published'] }
  );

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const stats = data?.stats || {};
  const val = (n) => (loading && !data ? '…' : (n ?? 0));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Special Course Upload Dashboard"
        subtitle="Upload course videos to Cloudflare R2 and deliver them automatically to the assigned course trainers."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <SolidStatCard color="purple" icon={BookOpen} value={loading && !data ? '…' : (stats.totalCourses ?? 13)} label="Available Courses" />
        <SolidStatCard color="teal" icon={UploadCloud} value={val(stats.totalUploaded)} label="Total Uploaded" />
        <SolidStatCard color="coral" icon={Clock} value={val(stats.awaitingTrainerReview)} label="Awaiting Review" />
        <SolidStatCard color="steel" icon={CheckCircle2} value={val(stats.receivedByTrainers)} label="Received by Trainers" />
        <SolidStatCard color="teal" icon={Rocket} value={val(stats.publishedToStudents)} label="Published to Students" />
        <SolidStatCard color="coral" icon={AlertTriangle} value={val(stats.failedUploads)} label="Failed Uploads" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <SectionCard accent="none" title="Recent Uploads" subtitle="Latest videos uploaded by you across all 13 courses" className="lg:col-span-2" bodyClass="p-0">
          {(!data?.recentVideos?.length && !loading) ? (
            <div className="px-6 py-10">
              <EmptyState compact title="No videos uploaded yet" text="Select any of the 13 courses from the sidebar to upload your first video." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <DataTable
                loading={loading && !data}
                rows={data?.recentVideos}
                columns={[
                  {
                    key: 'v',
                    label: 'Video',
                    render: (v) => (
                      <div className="flex items-center gap-2.5 min-w-[180px] max-w-[240px]">
                        <span className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 grid place-items-center shrink-0">
                          <Film className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <Link to={`/special-upload/courses/${v.course?._id || ''}`} className="font-semibold text-[#142B38] dark:text-white hover:text-blue-600 truncate block">
                            {v.title}
                          </Link>
                          <span className="text-xs text-[#667984] dark:text-slate-400 truncate block">{v.chapterTitle}</span>
                        </div>
                      </div>
                    ),
                  },
                  { key: 'c', label: 'Course', render: (v) => <span className="font-medium whitespace-nowrap">{v.course?.title || '—'}</span> },
                  { key: 't', label: 'Assigned Trainer', render: (v) => <span className="whitespace-nowrap">{v.trainer?.name || <span className="text-amber-600 text-xs font-semibold">Unassigned</span>}</span> },
                  { key: 'd', label: 'Duration', render: (v) => <span className="whitespace-nowrap">{duration(v.durationSec)}</span> },
                  { key: 's', label: 'Status', render: (v) => <StatusBadge status={v.specialStatus} /> },
                  { key: 'dt', label: 'Uploaded', render: (v) => <span className="text-xs text-[#667984] dark:text-slate-400 whitespace-nowrap">{fmtDateTime(v.createdAt)}</span> },
                ]}
              />
            </div>
          )}
        </SectionCard>

        <SectionCard accent="none" title="Permitted Courses (13)" subtitle="Click a course to manage and upload videos">
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {courses.map((c) => (
              <Link
                key={c._id}
                to={`/special-upload/courses/${c._id}`}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#DFECEB] hover:border-blue-300 hover:bg-blue-50/40 transition-colors group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#142B38] group-hover:text-blue-700 truncate">{c.title}</p>
                  <p className="text-xs text-[#667984] truncate">
                    {c.assignedTrainers?.length
                      ? `Trainer: ${c.assignedTrainers.map((t) => t.name).join(', ')}`
                      : 'No trainer assigned yet'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#E6F5F4] text-[#078F91]">
                    {c.stats?.total || 0}
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#667984] group-hover:text-blue-600" />
                </div>
              </Link>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
