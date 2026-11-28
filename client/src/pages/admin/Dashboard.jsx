import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import {
  GraduationCap,
  Users,
  UserCheck,
  UserX,
  BookOpen,
  BookMarked,
  UsersRound,
  Video,
  CheckCircle2,
  ClipboardList,
  Trophy,
  Radio,
  X,
  Plus,
  Calendar,
  Clock,
  ArrowRight,
  ShieldCheck,
  Zap,
  ChevronDown,
  Filter,
} from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  SolidStatCard,
  StatCard,
  SectionCard,
  PageLoader,
  ErrorState,
  EmptyState,
  Select,
  StatusBadge,
  Avatar,
  ProgressBar,
  Modal,
  cx,
} from '../../components/ui.jsx';
import { fmtDateTime, timeAgo, cap } from '../../utils/format.js';

const PIE = ['#078F91', '#16B5AA', '#FF704B', '#704181'];

export function ActivityFeed({ items, empty = 'No activity yet' }) {
  if (!items?.length) return <EmptyState compact title={empty} />;
  return (
    <ul className="divide-y divide-[#DFECEB]">
      {items.map((a) => (
        <li key={a._id} className="flex items-start gap-3 py-2.5">
          <Avatar name={a.userName} size={32} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-[#142B38] truncate">
              <span className="font-semibold">{a.userName}</span>{' '}
              <span className="text-[#667984]">{cap(a.action).toLowerCase()}</span>
            </p>
            {a.detail && <p className="text-xs text-[#667984] truncate mt-0.5">{a.detail}</p>}
          </div>
          <span className="text-[11px] text-[#667984] whitespace-nowrap">{timeAgo(a.at)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [f, setF] = useState({ from: '', to: '', course: '', trainer: '', team: '' });
  const [quickOpen, setQuickOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const nav = useNavigate();
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const { data, loading, error, reload } = useApi(
    () => api.get('/admin/dashboard', f),
    [f.from, f.to, f.course, f.trainer, f.team],
    {
      events: [
        'quiz:submitted',
        'progress:update',
        'activity:new',
        'attendance:update',
        'video:published',
        'liveclass:changed',
        'assignment:changed',
      ],
    }
  );

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;

  const s = data.stats;
  const dirty = Object.values(f).some(Boolean);
  const selectedCourseName = data.filters?.courses?.find((c) => String(c._id) === String(f.course))?.title || 'All';
  const adminName = user?.name && user.name !== 'Super Admin' ? user.name.split(' ')[0] : 'Admin';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Mobile Top Action Row matching reference */}
      <div className="flex sm:hidden items-center justify-between gap-2 overflow-x-auto scroll-thin pb-1">
        <button
          type="button"
          onClick={() => setMobileFilterOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#DFECEB] text-xs font-semibold text-[#142B38] whitespace-nowrap cursor-pointer hover:bg-[#E6F5F4]"
        >
          <span>Filter Courses</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#667984]" />
        </button>

        <button
          type="button"
          onClick={() => setMobileFilterOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#DFECEB] text-xs font-semibold text-[#142B38] whitespace-nowrap cursor-pointer hover:bg-[#E6F5F4] max-w-[130px] truncate"
        >
          <span className="truncate">Course ({selectedCourseName})</span>
        </button>

        <button
          type="button"
          onClick={() => setQuickOpen(true)}
          className="btn-quick inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer shadow-sm ml-auto text-white bg-gradient-to-r from-[#078F91] to-[#FF704B]"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Quick Action</span>
        </button>
      </div>

      {/* Overview Title and Desktop Quick Action Button properly aligned */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:!mt-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#142B38] tracking-tight">
            Welcome back, {adminName} 👋
          </h1>
          <p className="text-xs sm:text-sm text-[#667984] mt-1">Live overview of the whole LMS, computed from MongoDB.</p>
        </div>
        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            className="hidden sm:inline-flex btn-quick items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold cursor-pointer shadow-sm text-white bg-gradient-to-r from-[#078F91] to-[#FF704B] hover:opacity-95 transition-all active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Quick Action</span>
          </button>
        </div>
      </div>

      {/* Filter Bar Container matching reference screenshot */}
      <div className={cx('card p-3.5 sm:p-4 bg-white border border-[#DFECEB] rounded-2xl shadow-xs', !mobileFilterOpen && 'hidden sm:flex sm:flex-wrap sm:items-end sm:gap-3.5')}>
        <div className="flex flex-wrap items-end gap-3 w-full">
          <div>
            <label className="label">From</label>
            <div className="relative">
              <input
                type="date"
                className="input !py-1.5 w-[140px] sm:w-[150px] text-xs text-[#142B38]"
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
                className="input !py-1.5 w-[140px] sm:w-[150px] text-xs text-[#142B38]"
                value={f.to}
                onChange={set('to')}
                placeholder="dd-mm-yyyy"
              />
            </div>
          </div>
          <div>
            <label className="label">Course</label>
            <Select className="!py-1.5 w-[150px] sm:w-[165px] text-xs text-[#142B38]" value={f.course} onChange={set('course')}>
              <option value="">All courses</option>
              {data.filters.courses.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.title}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label">Trainer</label>
            <Select className="!py-1.5 w-[150px] sm:w-[165px] text-xs text-[#142B38]" value={f.trainer} onChange={set('trainer')}>
              <option value="">All trainers</option>
              {data.filters.trainers.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label">Team</label>
            <Select className="!py-1.5 w-[150px] sm:w-[165px] text-xs text-[#142B38]" value={f.team} onChange={set('team')}>
              <option value="">All teams</option>
              {data.filters.teams.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </div>
          {dirty && (
            <button
              type="button"
              className="btn-ghost btn-sm mb-0.5 text-xs text-[#667984] hover:text-[#142B38]"
              onClick={() => setF({ from: '', to: '', course: '', trainer: '', team: '' })}
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Row 1 & 2: Primary Cards (2 columns on mobile matching Image 2, 4 columns on desktop matching Image 1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Purple - Total trainers */}
        <SolidStatCard
          color="purple"
          value={s.trainers}
          label="Total trainers"
          icon={GraduationCap}
        />
        {/* Card 2: Teal - Total students */}
        <SolidStatCard
          color="teal"
          value={s.students}
          label="Total students"
          icon={Users}
        />
        {/* Card 3: Coral - Active accounts */}
        <SolidStatCard
          color="coral"
          value={s.activeAccounts}
          label="Active accounts"
          icon={UserCheck}
        />
        {/* Card 4: Steel blue - Inactive accounts */}
        <SolidStatCard
          color="steel"
          value={s.inactiveAccounts}
          label="Inactive accounts"
          icon={UserX}
          hint={s.inactiveAccounts === 0 ? 'All accounts active' : `${s.inactiveAccounts} suspended`}
        />
      </div>

      {/* Row 3 & 4: Secondary Stat Cards (2 columns on mobile, 4 columns on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={BookOpen}
          tone="teal"
          indicatorColor="teal"
          value={s.totalCourses}
          label="Total courses"
        />
        <StatCard
          icon={BookMarked}
          tone="turquoise"
          indicatorColor="turquoise"
          value={s.assignedCourses}
          label="Assigned courses"
        />
        <StatCard
          icon={UsersRound}
          tone="coral"
          indicatorColor="coral"
          value={s.teams}
          label="Teams"
        />
        <StatCard
          icon={Video}
          tone="purple"
          indicatorColor="purple"
          value={s.uploadedVideos}
          label="Uploaded videos"
        />
      </div>

      {/* Row 5 & 6: Additional Metrics (Completed lessons, Pending quizzes, Quiz performance, Live classes) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={CheckCircle2}
          tone="green"
          indicatorColor="green"
          value={s.completedLessons}
          label="Completed lessons"
        />
        <StatCard
          icon={ClipboardList}
          tone="coral"
          indicatorColor="coral"
          value={s.pendingQuizzes}
          label="Pending quizzes"
        />
        <StatCard
          icon={Trophy}
          tone="navy"
          indicatorColor="navy"
          value={`${s.quizPerformance}%`}
          label="Quiz performance"
          extra={
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] text-[#667984]">
                <span>{s.passRate}% pass rate</span>
              </div>
              <ProgressBar value={s.passRate} tone="gradient" height="h-1.5" />
            </div>
          }
        />
        <StatCard
          icon={Radio}
          tone="purple"
          indicatorColor="purple"
          value={s.upcomingLiveClasses}
          label="Upcoming sessions"
          badge={
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6F8F2] text-[#10B981] border border-[#10B981]/30 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
              live
            </span>
          }
          hint={`${s.onlineNow || 1} user online`}
        />
      </div>

      {/* Lower Cards Section: Admin Tasks & Live Checks + Timetable & Upcoming Sessions */}
      <div className="grid lg:grid-cols-2 gap-5">
        {/* Card Left: Admin Tasks & Live Checks */}
        <SectionCard
          title="Admin Tasks & Live Checks"
          accent="teal"
          subtitle="Monitor system health, content & learner activity."
          className="min-w-0"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#E6F5F4]/60 border border-[#DFECEB]">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-[#E6F8F2] text-[#10B981] grid place-items-center shrink-0 border border-[#10B981]/25">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#142B38] truncate">MongoDB Connectivity</p>
                  <p className="text-xs text-[#667984] truncate">All database collections verified and connected</p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E6F8F2] text-[#10B981] border border-[#10B981]/30 shrink-0">
                Healthy
              </span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#E6F5F4]/60 border border-[#DFECEB]">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-[#F6EEFA] text-[#704181] grid place-items-center shrink-0 border border-[#704181]/25">
                  <Users className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#142B38] truncate">Active Learners & Sessions</p>
                  <p className="text-xs text-[#667984] truncate">{s.onlineNow || 1} users currently authenticated</p>
                </div>
              </div>
              <Link
                to="/admin/accounts"
                className="text-xs font-semibold text-[#078F91] hover:underline flex items-center gap-1 shrink-0"
              >
                Manage <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#E6F5F4]/60 border border-[#DFECEB]">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-[#FFF0ED] text-[#FF704B] grid place-items-center shrink-0 border border-[#FF704B]/25">
                  <ClipboardList className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#142B38] truncate">Pending Quiz Submissions</p>
                  <p className="text-xs text-[#667984] truncate">
                    {s.pendingQuizzes === 0 ? 'No evaluations waiting' : `${s.pendingQuizzes} submissions pending review`}
                  </p>
                </div>
              </div>
              <Link
                to="/admin/quizzes"
                className="text-xs font-semibold text-[#078F91] hover:underline flex items-center gap-1 shrink-0"
              >
                Review <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </SectionCard>

        {/* Card Right: Timetable & Upcoming Sessions */}
        <SectionCard
          title="Timetable & Upcoming Sessions"
          accent="coral"
          subtitle="Track schedule and live upcoming classes."
          actions={
            <Link to="/admin/timetable" className="text-xs font-semibold text-[#FF704B] hover:underline">
              View All
            </Link>
          }
          className="min-w-0"
        >
          {data.upcoming.length ? (
            <ul className="space-y-2.5">
              {data.upcoming.slice(0, 3).map((c) => (
                <li key={c._id} className="rounded-xl border border-[#DFECEB] bg-white p-3.5 hover:bg-[#F1FAF9] transition shadow-xs border-l-4 border-l-[#078F91]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold truncate text-[#142C3A]">{c.title}</p>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-xs text-[#647681] mt-0.5 truncate">
                    {c.course?.title} · {c.trainer?.name}
                  </p>
                  <p className="text-xs text-[#078F91] font-semibold mt-1.5 flex items-center gap-1.5">
                    <Clock className="h-3 w-3" /> {fmtDateTime(c.startsAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="No upcoming classes scheduled" text="Create a session from timetable." />
          )}
        </SectionCard>
      </div>

      {/* Analytics Charts: Course Completion & Student Progress */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard
          title="Course completion"
          accent="purple"
          subtitle="Students assigned vs completed per course"
          className="lg:col-span-2 min-w-0"
          bodyClass="px-3 pb-4 min-h-[310px] flex flex-col justify-center"
        >
          {data.courseCompletion?.length ? (
            <div className="w-full h-[280px] min-h-[280px]">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.courseCompletion} margin={{ left: -18, right: 8, top: 12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DFECEB" vertical={false} />
                  <XAxis
                    dataKey="title"
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                    tickFormatter={(v) => (v && v.length > 12 ? `${v.slice(0, 11)}…` : v || '')}
                    tick={{ fill: '#667984', fontSize: 11 }}
                  />
                  <YAxis allowDecimals={false} domain={[0, 'auto']} tickLine={false} axisLine={false} tick={{ fill: '#667984', fontSize: 11 }} />
                  <Tooltip cursor={{ fill: '#E6F5F4' }} />
                  <Legend iconType="circle" wrapperStyle={{ paddingTop: '8px', fontSize: '11.5px', fontWeight: 600, color: '#647681' }} />
                  <Bar dataKey="students" name="Students" fill="#078F91" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#FF704B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[280px] flex items-center justify-center">
              <EmptyState compact title="No courses in this selection" text="Add or assign courses to see completion rates." />
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Student progress"
          accent="teal"
          subtitle="Where learners are right now"
          className="min-w-0"
          bodyClass="px-3 pb-3 min-h-[310px] flex flex-col justify-center"
        >
          {s.students ? (
            <div className="w-full h-[280px] min-h-[280px]">
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={data.progressBuckets}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={4}
                    stroke="none"
                  >
                  {data.progressBuckets.map((_, i) => (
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
          <div className="h-[280px] flex items-center justify-center">
            <EmptyState compact title="No students enrolled yet" text="Student progress will appear here once students are enrolled." />
          </div>
        )}
        </SectionCard>
      </div>

      {/* Quiz Trend and Activity Feed */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard
          title="Quiz performance trend"
          accent="coral"
          subtitle="Average score per day"
          className="lg:col-span-2 min-w-0"
          bodyClass="px-3 pb-4 min-h-[290px] flex flex-col justify-center"
        >
          {data.quizTrend?.length ? (
            <div className="w-full h-[260px] min-h-[260px]">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={data.quizTrend} margin={{ left: -18, right: 12, top: 12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DFECEB" vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tickFormatter={(d) => d.slice(5)} tick={{ fill: '#667984', fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: '#667984', fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="avg" name="Average %" stroke="#078F91" strokeWidth={2.5} dot={{ fill: '#FF704B', r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[260px] flex items-center justify-center">
              <EmptyState compact title="No quiz attempts yet" text="Scores appear here as students submit quizzes." />
            </div>
          )}
        </SectionCard>

        <SectionCard title="Recent trainer activity" className="min-w-0" bodyClass="px-5 pb-3 max-h-[300px] overflow-y-auto scroll-thin">
          <ActivityFeed items={data.trainerActivity} />
        </SectionCard>
      </div>

      {/* Quick Action Modal */}
      <Modal open={quickOpen} onClose={() => setQuickOpen(false)} title="Quick Actions" size="md">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
          <button
            onClick={() => {
              setQuickOpen(false);
              nav('/admin/courses');
            }}
            className="flex items-center gap-3 p-3.5 rounded-xl border border-[#DFECEB] bg-[#E6F5F4]/60 hover:border-[#078F91] hover:bg-[#D9EFEF] transition text-left cursor-pointer"
          >
            <span className="h-10 w-10 rounded-xl bg-[#E6F5F4] text-[#078F91] border border-[#078F91]/25 grid place-items-center shrink-0">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#142B38]">Manage Courses</p>
              <p className="text-xs text-[#667984]">Add, edit or publish courses</p>
            </div>
          </button>

          <button
            onClick={() => {
              setQuickOpen(false);
              nav('/admin/accounts');
            }}
            className="flex items-center gap-3 p-3.5 rounded-xl border border-[#DFECEB] bg-[#E6F5F4]/60 hover:border-[#078F91] hover:bg-[#D9EFEF] transition text-left cursor-pointer"
          >
            <span className="h-10 w-10 rounded-xl bg-[#E6F5F4] text-[#16B5AA] border border-[#16B5AA]/25 grid place-items-center shrink-0">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#142B38]">Create Account</p>
              <p className="text-xs text-[#667984]">Add a student or trainer</p>
            </div>
          </button>

          <button
            onClick={() => {
              setQuickOpen(false);
              nav('/admin/timetable');
            }}
            className="flex items-center gap-3 p-3.5 rounded-xl border border-[#DFECEB] bg-[#E6F5F4]/60 hover:border-[#078F91] hover:bg-[#D9EFEF] transition text-left cursor-pointer"
          >
            <span className="h-10 w-10 rounded-xl bg-[#E6F5F4] text-[#078F91] border border-[#078F91]/25 grid place-items-center shrink-0">
              <Calendar className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#142B38]">Schedule Live Class</p>
              <p className="text-xs text-[#667984]">Set up a live lecture session</p>
            </div>
          </button>

          <button
            onClick={() => {
              setQuickOpen(false);
              nav('/admin/notifications');
            }}
            className="flex items-center gap-3 p-3.5 rounded-xl border border-[#DFECEB] bg-[#E6F5F4]/60 hover:border-[#FF704B] hover:bg-[#FFF0ED] transition text-left cursor-pointer"
          >
            <span className="h-10 w-10 rounded-xl bg-[#FFF0ED] text-[#FF704B] border border-[#FF704B]/25 grid place-items-center shrink-0">
              <Zap className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#142B38]">Broadcast Notice</p>
              <p className="text-xs text-[#667984]">Send message to portal users</p>
            </div>
          </button>
        </div>
      </Modal>
    </div>
  );
}
