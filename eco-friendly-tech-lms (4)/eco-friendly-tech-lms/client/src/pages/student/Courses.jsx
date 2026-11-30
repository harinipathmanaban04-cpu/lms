import { Link } from 'react-router-dom';
import { PlayCircle, Lock, CheckCircle2, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, PageLoader, ErrorState, EmptyState, ProgressBar, Avatar, StatusBadge, SectionCard, cx } from '../../components/ui.jsx';
import { CourseCover } from '../admin/Courses.jsx';
import { duration } from '../../utils/format.js';

export function StudentCourses() {
  const { data, error, reload } = useApi(() => api.get('/student/courses'), [], { events: ['progress:update', 'assignment:changed', 'video:published'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  return (
    <>
      <PageHeader title="My courses" subtitle="Courses assigned to you through your trainer." />
      {!(data?.items?.length) ? <div className="card"><EmptyState title="No courses assigned yet" text="Your administrator will assign you to a trainer and courses." /></div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 w-full min-w-0">{(data?.items || []).map((c, idx) => (
          <Link key={c._id} to={`/student/learn/${c._id}`} className={cx('card card-hover overflow-hidden flex flex-col min-h-[420px] h-[420px] min-w-0 bg-white border border-[#DFECEB] text-[#142B38] card-accent-none shadow-xs', ['course-card-accent-navy', 'course-card-accent-teal', 'course-card-accent-coral', 'course-card-accent-purple'][idx % 4])}>
            <CourseCover course={c} className="h-32 shrink-0" />
            <div className="p-4 flex-1 flex flex-col justify-between min-h-0">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-[#142B38] text-base leading-snug line-clamp-2">{c.title}</h3>
                  <StatusBadge status={c.status || 'not_started'} />
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <Avatar user={c.trainer} size={22} />
                  <span className="text-xs text-[#667984] truncate">{c.trainer?.name || 'Assigned trainer'}</span>
                </div>
                <p className="text-xs text-[#667984] mt-1.5 line-clamp-2 min-h-[32px]">{c.description || 'No description'}</p>
                <div className="grid grid-cols-3 gap-2 mt-2.5 text-center">
                  {[[`${c.completedChapters ?? 0}/${c.totalChapters ?? 0}`, 'Chapters'], [`${c.completedVideos ?? 0}/${c.totalVideos ?? 0}`, 'Videos'], [`${c.avgPct ?? 0}%`, 'Quiz avg']].map(([v, l]) => (
                    <div key={l} className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] py-1.5 px-1">
                      <p className="font-extrabold text-sm text-[#142B38]">{v}</p>
                      <p className="text-[10px] text-[#667984] uppercase tracking-wide">{l}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-3 pt-1 border-t border-[#DFECEB]">
                <ProgressBar value={c.progressPct || 0} showLabel tone="purple" />
                <span className="mt-2.5 btn-quick w-full btn-sm flex items-center justify-center gap-1.5 cursor-pointer">
                  <PlayCircle className="h-4 w-4" />{c.progressPct ? 'Continue' : 'Start course'}
                </span>
              </div>
            </div>
          </Link>))}</div>)}
    </>
  );
}

function CourseCurriculum({ c }) {
  const [open, setOpen] = useState(true);
  const { data } = useApi(() => api.get(`/student/courses/${c._id}`), [c._id], { events: ['progress:update', 'video:published'] });
  return (
    <SectionCard bodyClass="" title={c.title} subtitle={data ? `${data.completedVideos}/${data.totalVideos} videos completed` : ''} actions={<button className="btn-ghost btn-sm !px-2" onClick={() => setOpen((o) => !o)} aria-label="Toggle"><ChevronDown className={cx('h-4 w-4 transition', open && 'rotate-180')} /></button>}>
      {open && (!data ? <PageLoader /> : !data.videos.length ? <EmptyState compact title="No videos published yet" /> : data.chapters.map((ch, i) => (
        <div key={ch.title}><p className="px-5 py-2 bg-[#E6F5F4] text-[11px] font-bold uppercase tracking-wider text-[#078F91] border-b border-[#DFECEB]">Chapter {i + 1}: {ch.title}</p>
          <ul className="divide-y divide-[#DFECEB]">{ch.videos.map((v) => (
            <li key={v._id}><Link to={v.locked ? '#' : `/student/learn/${c._id}/${v._id}`} onClick={(e) => v.locked && e.preventDefault()} className={cx('flex items-center gap-3 px-5 py-3 transition', v.locked ? 'opacity-55 cursor-not-allowed' : 'hover:bg-[#F1FAF9]')}>
              <span className={cx('h-9 w-9 rounded-full grid place-items-center', v.passed ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : v.locked ? 'bg-[#F1FAF9] text-[#667984] border border-[#DFECEB]' : 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25')}>{v.passed ? <CheckCircle2 className="h-4.5 w-4.5" /> : v.locked ? <Lock className="h-4 w-4" /> : <PlayCircle className="h-4.5 w-4.5" />}</span>
              <div className="min-w-0 flex-1"><p className="font-semibold text-sm truncate text-[#142B38]">{v.title}</p><p className="text-xs text-[#667984]">{duration(v.durationSec)}{v.passed ? ` · Quiz ${v.bestScore}/5` : v.locked ? ' · Pass the previous quiz to unlock' : v.watchCompleted ? ' · Quiz pending' : v.watchedPct ? ` · ${Math.round(v.watchedPct)}% watched` : ''}</p></div>
              <div className="w-24 hidden sm:block"><ProgressBar value={v.passed ? 100 : v.watchedPct} height="h-1.5" /></div></Link></li>))}</ul></div>)))}
    </SectionCard>
  );
}

export { default as MyVideos } from './MyVideos.jsx';
