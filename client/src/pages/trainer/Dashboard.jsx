import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from 'recharts';
import {
  BookOpen,
  Users,
  Video,
  FileClock,
  ListChecks,
  Radio,
  CheckCircle2,
  Trophy,
  MessageSquare,
  Plus,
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
  StatusBadge,
  Avatar,
  ProgressBar,
  Select,
} from '../../components/ui.jsx';
import { ActivityFeed } from '../admin/Dashboard.jsx';
import { fmtDateTime, timeAgo, istDayStart, istDayEnd } from '../../utils/format.js';

const PIE = ['#078F91', '#16B5AA', '#FF704B', '#704181'];

export default function TrainerDashboard() {
  const { user } = useAuth();
  const { data, error, reload } = useApi(
    () => api.get('/trainer/dashboard'),
    [],
    {
      events: [
        'quiz:submitted',
        'progress:update',
        'chat:message',
        'assignment:changed',
        'liveclass:changed',
        'quiz:generation',
        'activity:new',
      ],
    }
  );

  const [f, setF] = useState({ from: '', to: '', course: '', progress: '' });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const dirty = Object.values(f).some(Boolean);

  const filteredUpcoming = useMemo(() => {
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

  const filteredBuckets = useMemo(() => {
    if (!data?.progressBuckets) return [];
    if (!f.progress) return data.progressBuckets;
    const map = {
      not_started: 'Not started',
      in_progress: 'In progress',
      completed: 'Completed',
    };
    const targetName = map[f.progress];
    return data.progressBuckets.filter((b) => b.name === targetName);
  }, [data?.progressBuckets, f.progress]);

  const filteredActivities = useMemo(() => {
    if (!data?.recentActivities) return [];
    const fromD = istDayStart(f.from);
    const toD = istDayEnd(f.to);
    return data.recentActivities.filter((a) => {
      if (fromD && new Date(a.at) < fromD) return false;
      if (toD && new Date(a.at) > toD) return false;
      return true;
    });
  }, [data?.recentActivities, f.from, f.to]);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;

  const s = data.stats;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#142B38] tracking-tight">
            Welcome back, {user.name.split(' ')[0]} 👋
          </h1>
          <p className="text-xs sm:text-sm text-[#667984] mt-1">Here is what is happening with your courses and students.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link to="/trainer/live" className="btn-quick inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold shadow-sm text-white bg-gradient-to-r from-[#078F91] to-[#FF704B]">
            <Calendar className="h-4 w-4" />
            <span>Schedule Class</span>
          </Link>
          <Link to="/trainer/quizzes" className="btn-primary inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold">
            <Plus className="h-4 w-4" />
            <span>Create Quiz</span>
          </Link>
        </div>
      </div>

      {/* Trainer Portal Filter Bar */}
      <div className="card p-3.5 sm:p-4 flex flex-wrap items-end gap-3 bg-white border border-[#DFECEB] rounded-2xl shadow-xs">
        <div>
          <label className="label">From</label>
          <div className="relative">
            <input
              type="date"
              className="input !py-1.5 w-[140px] text-xs text-[#142B38]"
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
              className="input !py-1.5 w-[140px] text-xs text-[#142B38]"
              value={f.to}
              onChange={set('to')}
              placeholder="dd-mm-yyyy"
            />
          </div>
        </div>
        <div>
          <label className="label">Course</label>
          <Select className="!py-1.5 w-[165px] text-xs text-[#142B38]" value={f.course} onChange={set('course')}>
            <option value="">All assigned courses</option>
            {(data.courses || []).map((c) => (
              <option key={c._id} value={c._id}>
                {c.title}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="label">Student Progress</label>
          <Select className="!py-1.5 w-[150px] text-xs text-[#142B38]" value={f.progress} onChange={set('progress')}>
            <option value="">All progress</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="not_started">Not started</option>
          </Select>
        </div>
        {dirty && (
          <button
            type="button"
            onClick={() => setF({ from: '', to: '', course: '', progress: '' })}
            className="btn-ghost btn-sm mb-0.5 text-xs text-[#667984] hover:text-[#142B38]"
          >
            Reset
          </button>
        )}
      </div>

      {/* Row 1: Primary Solid Cards (2 cols mobile, 4 cols desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <SolidStatCard
          color="purple"
          value={s.assignedStudents}
          label="Assigned students"
          icon={Users}
        />
        <SolidStatCard
          color="teal"
          value={s.assignedCourses}
          label="Assigned courses"
          icon={BookOpen}
        />
        <SolidStatCard
          color="coral"
          value={s.uploadedVideos}
          label="Uploaded videos"
          hint={`${s.publishedVideos} published`}
          icon={Video}
        />
        <SolidStatCard
          color="navy"
          value={s.upcomingLiveClasses}
          label="Upcoming classes"
          icon={Radio}
        />
      </div>

      {/* Row 2: Secondary Stat Cards (2 cols mobile, 4 cols desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={CheckCircle2}
          tone="green"
          value={s.completedLessons}
          label="Completed lessons"
          indicatorColor="green"
        />
        <StatCard
          icon={ListChecks}
          tone="teal"
          value={s.publishedQuizzes}
          label="Published quizzes"
          indicatorColor="teal"
        />
        <StatCard
          icon={FileClock}
          tone="coral"
          value={s.pendingVideoQuizzes}
          label="Pending quizzes"
          hint="Awaiting publish"
          indicatorColor="coral"
        />
        <StatCard
          icon={Trophy}
          tone="navy"
          value={`${s.avgPerformance}%`}
          label="Student performance"
          indicatorColor="navy"
          extra={
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] text-[#667984]">
                <span>{s.passRate}% pass rate</span>
              </div>
              <ProgressBar value={s.passRate} tone="gradient" height="h-1.5" />
            </div>
          }
        />
      </div>

      {/* Sections: Live Classes & Student Progress */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard
          title="Upcoming live classes"
          actions={
            <Link to="/trainer/live" className="text-xs font-semibold text-[#078F91] hover:underline">
              Manage
            </Link>
          }
          className="lg:col-span-2 min-w-0"
          accent="teal"
          bodyClass="p-4 sm:p-5"
        >
          {filteredUpcoming.length ? (
            <ul className="grid sm:grid-cols-2 gap-3">
              {filteredUpcoming.map((c) => (
                <li key={c._id} className="rounded-xl border border-[#DFECEB] bg-white p-3.5 hover:bg-[#F1FAF9] transition shadow-xs border-l-4 border-l-[#078F91]">
                  <div className="flex justify-between items-start gap-2">
                    <p className="font-bold text-sm truncate text-[#142C3A]">{c.title}</p>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-xs text-[#647681] truncate mt-1">{c.course?.title}</p>
                  <p className="text-xs font-semibold text-[#078F91] mt-2 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> {fmtDateTime(c.startsAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              title="No classes scheduled"
              action={
                <Link className="btn-primary btn-sm" to="/trainer/live">
                  Schedule a class
                </Link>
              }
            />
          )}
        </SectionCard>

        <SectionCard title="Student progress" accent="teal" className="min-w-0" bodyClass="px-3 pb-3 min-h-[290px] flex flex-col justify-center">
          {s.assignedStudents ? (
            <div className="w-full h-[260px] min-h-[260px]">
              <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={filteredBuckets}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="42%"
                  innerRadius={42}
                  outerRadius={68}
                  paddingAngle={4}
                  stroke="none"
                >
                  {filteredBuckets.map((_, i) => (
                    <Cell key={i} fill={PIE[i % PIE.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DFECEB',
                    borderRadius: '12px',
                    boxShadow: '0 4px 16px rgba(16,61,75,0.08)',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#142B38',
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{
                    paddingTop: '10px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    color: '#667984',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[260px] flex items-center justify-center">
            <EmptyState compact title="No students yet" text="Student progress will appear here as students are assigned." />
          </div>
        )}
      </SectionCard>
      </div>

      {/* Messages and Activity */}
      <div className="grid lg:grid-cols-2 gap-5">
        <SectionCard
          title="Recent messages"
          actions={
            <Link to="/trainer/chat" className="text-xs font-semibold text-[#FF704B] hover:underline">
              Open chat
            </Link>
          }
          accent="coral"
          className="min-w-0"
          bodyClass="px-5 pb-3 max-h-[300px] overflow-y-auto scroll-thin"
        >
          {data.recentMessages.length ? (
            <ul className="divide-y divide-[#DFECEB]">
              {data.recentMessages.map((m) => (
                <li key={m._id} className="flex items-center gap-3 py-2.5">
                  <Avatar user={m.from} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate text-[#142B38]">{m.from?.name}</p>
                    <p className="text-xs text-[#667984] truncate mt-0.5">{m.text}</p>
                  </div>
                  <span className="text-[11px] text-[#667984] whitespace-nowrap">{timeAgo(m.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState variant="chat" compact title="No messages yet" />
          )}
        </SectionCard>

        <SectionCard title="Recent student activity" accent="purple" className="min-w-0" bodyClass="px-5 pb-3 max-h-[300px] overflow-y-auto scroll-thin">
          <ActivityFeed items={filteredActivities} />
        </SectionCard>
      </div>
    </div>
  );
}
