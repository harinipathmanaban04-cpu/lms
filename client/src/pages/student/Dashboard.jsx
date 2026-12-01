import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Film,
  ClipboardList,
  Trophy,
  Award,
  Mail,
  Phone,
  PlayCircle,
  MessageSquare,
  Clock,
  Calendar,
} from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  PageHeader,
  SolidStatCard,
  StatCard,
  SectionCard,
  PageLoader,
  ErrorState,
  EmptyState,
  ProgressBar,
  Avatar,
  Badge,
  StatusBadge,
  Select,
  cx,
} from '../../components/ui.jsx';
import { CourseCover } from '../admin/Courses.jsx';
import { MaterialIcon } from '../trainer/Materials.jsx';
import { fmtDateTime, timeAgo, istDayStart, istDayEnd } from '../../utils/format.js';
import studentIllustration from '../../assets/student-study.png';

export default function StudentDashboard() {
  const { user } = useAuth();
  const { data, error, reload } = useApi(
    () => api.get('/student/dashboard'),
    [],
    {
      events: [
        'progress:update',
        'assignment:changed',
        'video:published',
        'liveclass:changed',
        'notification:new',
        'material:new',
        'certificate:issued',
      ],
    }
  );

  const [f, setF] = useState({ from: '', to: '', course: '', status: '' });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const dirty = Object.values(f).some(Boolean);

  const visibleCourses = useMemo(() => {
    if (!data?.courses) return [];
    return data.courses.filter((c) => {
      if (f.course && String(c.courseId) !== String(f.course)) return false;
      if (f.status === 'in_progress' && !(c.progressPct > 0 && c.progressPct < 100)) return false;
      if (f.status === 'completed' && c.progressPct !== 100) return false;
      if (f.status === 'not_started' && c.progressPct !== 0) return false;
      return true;
    });
  }, [data?.courses, f.course, f.status]);

  const visibleUpcoming = useMemo(() => {
    if (!data?.upcoming) return [];
    const fromD = istDayStart(f.from);
    const toD = istDayEnd(f.to);
    return data.upcoming.filter((c) => {
      if (f.course && String(c.course?._id) !== String(f.course)) return false;
      if (fromD && new Date(c.startsAt) < fromD) return false;
      if (toD && new Date(c.startsAt) > toD) return false;
      return true;
    });
  }, [data?.upcoming, f.course, f.from, f.to]);

  const visibleWeekly = useMemo(() => {
    if (!data?.weekly) return [];
    const fromD = istDayStart(f.from);
    const toD = istDayEnd(f.to);
    return data.weekly.filter((w) => {
      if (fromD && w.submittedAt && new Date(w.submittedAt) < fromD) return false;
      if (toD && w.submittedAt && new Date(w.submittedAt) > toD) return false;
      return true;
    });
  }, [data?.weekly, f.from, f.to]);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;

  const s = data.stats;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header with Themed Student Illustration */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#142B38] tracking-tight">
            Hello, {user.name.split(' ')[0]} 👋
          </h1>
          <p className="text-xs sm:text-sm text-[#667984] mt-1">Pick up where you left off and keep your momentum going.</p>
        </div>

        {/* Themed Icon Badge & Action Button Row */}
        <div className="flex items-center gap-3 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end">
          {/* Framed Girl Sitting with Laptop Themed Icon Badge */}
          <div className="flex items-center gap-2.5 sm:gap-3 bg-white border border-[#DFECEB] rounded-2xl p-1.5 sm:p-2 sm:pr-4 shadow-xs shrink-0">
            <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-gradient-to-br from-[#E6F5F4] via-[#F1FAF9] to-white border border-[#078F91]/25 p-1 flex items-center justify-center shrink-0">
              <img
                src={studentIllustration}
                alt="Student learning illustration"
                className="w-full h-full object-contain select-none pointer-events-none drop-shadow-xs"
              />
            </div>
            <div className="hidden sm:block text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#078F91] block">Student Hub</span>
              <span className="text-xs font-bold text-[#142B38] block leading-tight">Keep Learning</span>
            </div>
          </div>

          {/* Resume Learning Button */}
          <Link
            to="/student/courses"
            className="btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold shadow-md shrink-0 flex-1 sm:flex-initial min-h-[46px]"
          >
            <PlayCircle className="h-4 w-4 sm:h-5 sm:w-5 text-white shrink-0" />
            <span>Resume Learning</span>
          </Link>
        </div>
      </div>

      {/* Student Portal Filter Bar */}
      <div className="card p-3.5 sm:p-4 flex flex-wrap items-end gap-3 bg-white border border-[#DFECEB] rounded-2xl shadow-xs">
        <div>
          <label className="label">From</label>
          <div className="relative">
            <input
              type="date"
              className="input !py-1.5 w-[140px] text-xs text-[#142B38] bg-white border-[#DFECEB]"
              value={f.from}
              onChange={set('from')}
              placeholder="dd-mm-yyyy"
            />
          </div>
        </div>
        <div>
          <label className="label">To</label>
          <div className="relative">
            <input
              type="date"
              className="input !py-1.5 w-[140px] text-xs text-[#142B38] bg-white border-[#DFECEB]"
              value={f.to}
              onChange={set('to')}
              placeholder="dd-mm-yyyy"
            />
          </div>
        </div>
        <div>
          <label className="label">Course</label>
          <Select className="!py-1.5 w-[165px] text-xs text-[#142B38] bg-white border-[#DFECEB]" value={f.course} onChange={set('course')}>
            <option value="">All enrolled courses</option>
            {(data.courses || []).map((c) => (
              <option key={c.courseId} value={c.courseId}>
                {c.title}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="label">Learning Status</label>
          <Select className="!py-1.5 w-[150px] text-xs text-[#142B38] bg-white border-[#DFECEB]" value={f.status} onChange={set('status')}>
            <option value="">All statuses</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="not_started">Not started</option>
          </Select>
        </div>
        {dirty && (
          <button
            type="button"
            onClick={() => setF({ from: '', to: '', course: '', status: '' })}
            className="btn-ghost btn-sm mb-0.5 text-xs text-[#667984] hover:text-[#142B38]"
          >
            Reset
          </button>
        )}
      </div>

      {!s.assignedCourses && (
        <div className="card p-6 flex items-center gap-4 bg-amber-50/70 border border-amber-200 text-[#142B38] rounded-2xl">
          <div>
            <p className="font-bold text-[#142B38]">Waiting for your course assignment</p>
            <p className="text-sm text-[#667984] mt-0.5">
              You will see your trainer and assigned courses here as soon as the administrator sets up your team.
            </p>
          </div>
        </div>
      )}

      {/* Row 1: Primary Solid Stat Cards (2 cols on mobile, 4 cols on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SolidStatCard
          color="purple"
          value={s.assignedCourses}
          label="Assigned courses"
          icon={BookOpen}
        />
        <SolidStatCard
          color="teal"
          value={s.completedVideos}
          label="Completed lessons"
          hint={`of ${s.totalVideos} total videos`}
          icon={CheckCircle2}
        />
        <SolidStatCard
          color="coral"
          value={s.pendingQuizzes}
          label="Pending quizzes"
          hint={`${s.passedQuizzes || 0} quizzes passed`}
          icon={Clock}
        />
        <SolidStatCard
          color="steel"
          value={s.certificates}
          label="Earned certificates"
          icon={Award}
        />
      </div>

      {/* Row 2: Secondary Slate Stat Cards (2 cols on mobile, 4 cols on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={Film}
          tone="navy"
          indicatorColor="navy"
          value={s.remainingVideos}
          label="Remaining videos"
        />
        <StatCard
          icon={CheckCircle2}
          tone="teal"
          indicatorColor="teal"
          value={s.completedVideos}
          label="Passed milestones"
        />
        <StatCard
          icon={Trophy}
          tone="coral"
          indicatorColor="coral"
          value={`${s.avgPct}%`}
          label="Average score"
          extra={<ProgressBar value={s.avgPct} tone="coral" height="h-1.5" />}
        />
        <StatCard
          icon={Award}
          tone="purple"
          indicatorColor="purple"
          value={s.certificates}
          label="Verified credentials"
        />
      </div>

      {/* Main Grid: My Courses & Trainer */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard
          title="My courses"
          accent="purple"
          className="lg:col-span-2 min-w-0"
          actions={
            <Link to="/student/courses" className="text-xs font-semibold text-[#078F91] hover:underline">
              View all
            </Link>
          }
          bodyClass="p-4 sm:p-5"
        >
          {visibleCourses.length ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {visibleCourses.map((c) => (
                <Link
                  key={c.courseId}
                  to={`/student/learn/${c.courseId}`}
                  className="card-hover overflow-hidden h-[230px] flex flex-col min-w-0 bg-white rounded-xl border border-[#DFECEB] text-[#142B38] shadow-xs"
                >
                  <CourseCover course={{ title: c.title, code: c.code, image: c.image }} className="h-20 shrink-0" />
                  <div className="p-3.5 flex-1 flex flex-col min-w-0 justify-between">
                    <div>
                      <p className="font-bold text-sm text-[#142B38] line-clamp-1">{c.title}</p>
                      <p className="text-xs text-[#667984] mt-0.5">
                        {c.completedVideos}/{c.totalVideos} videos · {c.completedChapters}/{c.totalChapters} chapters
                      </p>
                    </div>
                    <div className="mt-3">
                      <ProgressBar value={c.progressPct} tone="purple" showLabel />
                      <p className="text-xs font-semibold text-[#078F91] mt-2 flex items-center gap-1">
                        <PlayCircle className="h-3.5 w-3.5" />
                        {c.progressPct ? 'Continue learning' : 'Start learning'}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState compact title="No courses assigned yet" />
          )}
        </SectionCard>

        <SectionCard title="Your trainer" accent="blue" className="min-w-0" bodyClass="p-5">
          {data.trainer ? (
            <div>
              <div className="flex items-center gap-3.5 pt-1">
                <Avatar user={data.trainer} tone="teal" size={50} className="ring-2 ring-[#DFECEB] shrink-0 shadow-xs" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[15px] text-[#142B38] leading-snug truncate">{data.trainer.name}</p>
                  {data.team && (
                    <div className="mt-1.5 flex">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25">
                        {data.team}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-5 pt-4 border-t border-[#DFECEB] space-y-2.5 text-sm text-[#667984]">
                <p className="flex items-center gap-2.5 break-all">
                  <Mail className="h-4 w-4 text-[#078F91] shrink-0" />
                  <span className="text-[#142B38]">{data.trainer.email}</span>
                </p>
                {data.trainer.phone && (
                  <p className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-[#078F91] shrink-0" />
                    <span className="text-[#142B38]">{data.trainer.phone}</span>
                  </p>
                )}
              </div>
              <Link to="/student/chat" className="btn-primary w-full mt-5 justify-center font-semibold">
                <MessageSquare className="h-4 w-4" />
                Message trainer
              </Link>
            </div>
          ) : (
            <EmptyState compact title="No trainer assigned yet" />
          )}
        </SectionCard>
      </div>

      {/* Grid: Upcoming Classes, Weekly Quizzes, Notifications */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard
          title="Upcoming live classes"
          accent="teal"
          className="min-w-0"
          actions={
            <Link to="/student/live" className="text-xs font-semibold text-[#078F91] hover:underline">
              All classes
            </Link>
          }
          bodyClass="px-5 pb-4"
        >
          {visibleUpcoming.length ? (
            <ul className="space-y-2.5">
              {visibleUpcoming.map((c) => (
                <li key={c._id} className="rounded-xl border border-[#DFECEB] bg-white p-3.5 hover:bg-[#F1FAF9] transition shadow-xs border-l-4 border-l-[#078F91]">
                  <div className="flex justify-between items-start gap-2">
                    <p className="text-sm font-bold truncate text-[#142C3A]">{c.title}</p>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-xs text-[#647681] truncate mt-1">
                    {c.course?.title} · {c.trainer?.name}
                  </p>
                  <p className="text-xs text-[#078F91] font-semibold mt-1.5 flex items-center gap-1.5">
                    <Calendar className="h-3 w-3" /> {fmtDateTime(c.startsAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="No upcoming classes" />
          )}
        </SectionCard>

        <SectionCard
          title="Weekly quiz performance"
          accent="orange"
          className="min-w-0"
          actions={
            <Link to="/student/quizzes" className="text-xs font-semibold text-[#078F91] hover:underline">
              Quizzes
            </Link>
          }
          bodyClass="px-5 pb-4"
        >
          {visibleWeekly.length ? (
            <ul className="space-y-3">
              {visibleWeekly.map((w, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-[#142B38] truncate">{w.title}</span>
                    <b className="text-[#142B38]">
                      {w.marks}/{w.maxMarks}
                    </b>
                  </div>
                  <ProgressBar value={w.percentage} tone={w.passed ? 'purple' : 'coral'} height="h-1.5" />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="No weekly quizzes taken yet" />
          )}
        </SectionCard>

        <SectionCard
          title="Recent notifications"
          accent="teal"
          className="min-w-0"
          actions={
            <Link to="/student/notifications" className="text-xs font-semibold text-[#078F91] hover:underline">
              View all
            </Link>
          }
          bodyClass="px-5 pb-4 max-h-[280px] overflow-y-auto scroll-thin"
        >
          {data.notifications.length ? (
            <ul className="divide-y divide-[#DFECEB]">
              {data.notifications.map((n) => (
                <li key={n._id} className="py-2.5">
                  <p className="text-sm font-semibold text-[#142B38] truncate">{n.title}</p>
                  <p className="text-xs text-[#667984] truncate mt-0.5">{n.body}</p>
                  <p className="text-[11px] text-[#667984]/70 mt-1">{timeAgo(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="You are all caught up" />
          )}
        </SectionCard>
      </div>

      {/* Study Materials */}
      <SectionCard
        title="Latest study materials"
        accent="purple"
        className="w-full min-w-0"
        actions={
          <Link to="/student/materials" className="text-xs font-semibold text-[#078F91] hover:underline">
            All materials
          </Link>
        }
        bodyClass="p-4 sm:p-5"
      >
        {data.materials.length ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.materials.map((m) => (
              <Link
                key={m._id}
                to="/student/materials"
                className="rounded-xl border border-[#DFECEB] bg-[#F1FAF9] p-3 flex items-center gap-3 hover:border-[#078F91] hover:bg-white transition"
              >
                <span className="h-10 w-10 rounded-lg bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 grid place-items-center shrink-0">
                  <MaterialIcon type={m.type} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#142B38] truncate">{m.title}</span>
                  <span className="block text-xs text-[#667984] truncate">{m.course?.title}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState compact title="No materials uploaded yet" />
        )}
      </SectionCard>
    </div>
  );
}
