import { useMemo, useState } from 'react';
import {
  Award, BookOpen, CheckCircle2, ClipboardList, Eye, FileBarChart,
  FileDown, FileSpreadsheet, Film, GraduationCap, History, Layers,
  MessageSquare, Radio, RefreshCw, Shield, UserCheck, Users, X,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, download } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { EmptyState, PageHeader, PageLoader, SectionCard, Select, Spinner, StatCard, cx } from '../../components/ui.jsx';
import ReportPreviewModal from '../../components/ReportPreviewModal.jsx';
import { istDateKey } from '../../utils/format.js';

const CATEGORIES = [
  { id: 'overview', label: 'Overview Report', icon: FileBarChart, filters: ['from', 'role'] },
  { id: 'userActivity', label: 'User Activity', icon: UserCheck, filters: ['from', 'role', 'status', 'q'] },
  { id: 'courses', label: 'Course & Enrollment', icon: BookOpen, filters: ['course', 'trainer', 'status'] },
  { id: 'videos', label: 'Video Activity', icon: Film, filters: ['from', 'course', 'trainer', 'status'] },
  { id: 'attendance', label: 'Attendance', icon: Radio, filters: ['from', 'course', 'trainer', 'student', 'status'] },
  { id: 'quizzesAssignments', label: 'Quiz & Assignment', icon: ClipboardList, filters: ['from', 'course', 'trainer', 'student', 'status'] },
  { id: 'trainers', label: 'Trainer Performance', icon: GraduationCap, filters: ['trainer'] },
  { id: 'students', label: 'Student Performance', icon: Users, filters: ['from', 'course', 'trainer', 'student'] },
  { id: 'liveClasses', label: 'Live Classes', icon: Layers, filters: ['from', 'course', 'trainer', 'status'] },
  { id: 'certificates', label: 'Certificates', icon: Award, filters: ['from', 'course', 'trainer', 'student', 'status'] },
  { id: 'communications', label: 'Comms & Notifications', icon: MessageSquare, filters: ['from', 'course'] },
  { id: 'activity', label: 'System Audit Log', icon: History, filters: ['from', 'role', 'action', 'status', 'q'] },
];

const isoDay = (d) => istDateKey(d);

function presetRange(preset) {
  const now = new Date();
  const today = isoDay(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const yd = isoDay(y);
    return { from: yd, to: yd };
  }
  if (preset === '7d') {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { from: isoDay(s), to: today };
  }
  if (preset === '30d') {
    const s = new Date(now);
    s.setDate(s.getDate() - 29);
    return { from: isoDay(s), to: today };
  }
  if (preset === 'month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: isoDay(s), to: today };
  }
  return { from: '', to: '' };
}

const EMPTY_FILTERS = {
  preset: 'all',
  from: '',
  to: '',
  role: '',
  trainer: '',
  student: '',
  course: '',
  action: '',
  status: '',
  q: '',
};

export default function Reports() {
  const toast = useToast();
  const [type, setType] = useState('overview');
  const [f, setF] = useState(EMPTY_FILTERS);
  const [busy, setBusy] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const cat = CATEGORIES.find((x) => x.id === type) || CATEGORIES[0];

  const params = useMemo(() => {
    const out = {};
    if (cat.filters.includes('from')) {
      if (f.from) out.from = f.from;
      if (f.to) out.to = f.to;
    }
    for (const k of ['role', 'trainer', 'student', 'course', 'action', 'status', 'q']) {
      if (cat.filters.includes(k) && f[k]) out[k] = f[k];
    }
    return out;
  }, [cat, f]);

  const summaryParams = useMemo(() => ({
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
    ...(f.role ? { role: f.role } : {}),
  }), [f.from, f.to, f.role]);

  const LIVE_EVENTS = [
    'reports:update', 'activity:new', 'video:new', 'video:published', 'video:deleted',
    'quiz:submitted', 'assignment:changed', 'attendance:update', 'liveclass:changed',
    'progress:update', 'chat:monitor',
  ];

  const summary = useApi(() => api.get('/admin/reports/summary', summaryParams), [JSON.stringify(summaryParams)], {
    events: LIVE_EVENTS,
  });
  const { data, loading, error, reload } = useApi(() => api.get(`/admin/reports/${type}`, params), [type, JSON.stringify(params)], {
    events: LIVE_EVENTS,
  });
  const meta = useApi(() => Promise.all([
    api.get('/admin/courses'),
    api.get('/admin/trainers'),
    api.get('/admin/users', { role: 'student', limit: 200 }),
  ]), []);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const onPreset = (e) => {
    const preset = e.target.value;
    if (preset === 'custom') return setF((s) => ({ ...s, preset }));
    const r = presetRange(preset);
    setF((s) => ({ ...s, preset, from: r.from, to: r.to }));
  };

  const clearFilters = () => setF(EMPTY_FILTERS);

  const exp = async (format) => {
    setBusy(format);
    try {
      await download(`/admin/reports/${type}`, { ...params, format }, `${type}-report.${format}`);
      toast.success(`Downloaded ${cat.label} (${format.toUpperCase()})`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const expAll = async (format) => {
    const key = `all-${format}`;
    setBusy(key);
    try {
      await download('/admin/reports/export/all', { ...params, format }, `lms-all-reports.${format}`);
      toast.success(`Downloaded all LMS reports (${format.toUpperCase()})`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const cards = summary.data?.cards;

  return (
    <>
      <PageHeader
        title="Reports & analytics"
        subtitle="Continuous LMS activity tracking, analytics, report previews and multi-format exports."
        actions={(
          <>
            <button type="button" className="btn-soft" onClick={() => setPreviewOpen(true)} disabled={!data}>
              <Eye className="h-4 w-4" />Preview
            </button>
            <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => exp('csv')}>
              {busy === 'csv' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}CSV
            </button>
            <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => exp('xlsx')}>
              {busy === 'xlsx' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4 text-emerald-600" />}Excel
            </button>
            <button type="button" className="btn-primary" disabled={!!busy} onClick={() => exp('pdf')}>
              {busy === 'pdf' ? <Spinner className="h-4 w-4 !text-white" /> : <FileDown className="h-4 w-4" />}PDF
            </button>
            <button type="button" className="btn-soft" disabled={!!busy} onClick={() => expAll('xlsx')} title="Download all 12 LMS reports in one Excel workbook">
              {busy === 'all-xlsx' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}Download All (XLSX)
            </button>
            <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => expAll('pdf')} title="Download all 12 LMS reports in one PDF">
              {busy === 'all-pdf' ? <Spinner className="h-4 w-4" /> : <FileDown className="h-4 w-4" />}All PDF
            </button>
          </>
        )}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard icon={Users} label="Total Users" value={cards?.totalUsers ?? '…'} indicatorColor="navy" />
        <StatCard icon={Shield} label="Total Admins" value={cards?.totalAdmins ?? '…'} indicatorColor="purple" />
        <StatCard icon={GraduationCap} label="Total Trainers" value={cards?.totalTrainers ?? '…'} indicatorColor="teal" />
        <StatCard icon={UserCheck} label="Total Students" value={cards?.totalStudents ?? '…'} indicatorColor="coral" tone="coral" />
        <StatCard icon={BookOpen} label="Total Courses" value={cards?.totalCourses ?? '…'} indicatorColor="teal" />
        <StatCard icon={Film} label="Uploaded Videos" value={cards?.totalVideos ?? '…'} indicatorColor="purple" />
        <StatCard icon={ClipboardList} label="Quizzes & Assignments" value={cards?.totalQuizzesAndAssignments ?? '…'} indicatorColor="coral" />
        <StatCard icon={Radio} label="Live Classes" value={cards?.totalLiveClasses ?? '…'} indicatorColor="navy" />
        <StatCard icon={CheckCircle2} label="Completed Courses" value={cards?.totalCompletedCourses ?? '…'} indicatorColor="teal" />
        <StatCard icon={Award} label="Certificates Issued" value={cards?.totalCertificatesIssued ?? '…'} indicatorColor="coral" tone="coral" />
      </div>

      {summary.data?.charts && (
        <div className="mb-6 grid gap-4 lg:grid-cols-12">
          <SectionCard title={f.from || f.to ? 'Activity trend (selected range)' : 'Activity trend (last 14 days)'} className="lg:col-span-7" bodyClass="p-4">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={summary.data.charts.activityTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2ECEB" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#526B78' }} minTickGap={24} tickFormatter={(d) => String(d).slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#526B78' }} allowDecimals={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" name="Events" stroke="#078F91" fill="#16B5AA" fillOpacity={0.22} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
          <SectionCard title="Recorded activity by role" className="lg:col-span-5" bodyClass="p-4">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.data.charts.activityByRole || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2ECEB" />
                  <XAxis dataKey="role" tick={{ fontSize: 11, fill: '#526B78' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#526B78' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Events" fill="#FF704B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {CATEGORIES.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setType(x.id)}
            className={cx(
              'card flex h-[82px] cursor-pointer flex-col justify-between border p-3 text-left transition',
              type === x.id
                ? '!border-[#078F91] bg-[#E9F7F6] text-[#078F91] ring-1 ring-[#078F91] shadow-xs'
                : 'border-[#DFECEB] bg-white text-[#667984] hover:border-[#078F91]'
            )}
          >
            <x.icon className={cx('h-4 w-4', type === x.id ? 'text-[#078F91]' : 'text-[#667984]')} />
            <span className="text-xs font-semibold leading-tight text-[#142B38]">{x.label}</span>
          </button>
        ))}
      </div>

      <div className="card mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#DFECEB] bg-white p-4 shadow-xs">
        {cat.filters.includes('from') && (
          <>
            <div>
              <label className="label">Date range</label>
              <Select className="!py-2 w-40" value={f.preset} onChange={onPreset}>
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="month">This month</option>
                <option value="custom">Custom range</option>
              </Select>
            </div>
            <div>
              <label className="label">From</label>
              <input type="date" className="input !py-2 w-40" value={f.from} onChange={(e) => setF((s) => ({ ...s, preset: 'custom', from: e.target.value }))} />
            </div>
            <div>
              <label className="label">To</label>
              <input type="date" className="input !py-2 w-40" value={f.to} onChange={(e) => setF((s) => ({ ...s, preset: 'custom', to: e.target.value }))} />
            </div>
          </>
        )}
        {cat.filters.includes('role') && (
          <div>
            <label className="label">User role</label>
            <Select className="!py-2 w-36" value={f.role} onChange={set('role')}>
              <option value="">All roles</option>
              <option value="admin">Admin</option>
              <option value="trainer">Trainer</option>
              <option value="student">Student</option>
              <option value="system">System</option>
            </Select>
          </div>
        )}
        {cat.filters.includes('course') && (
          <div>
            <label className="label">Course</label>
            <Select className="!py-2 w-44" value={f.course} onChange={set('course')}>
              <option value="">All courses</option>
              {(meta.data?.[0]?.items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
          </div>
        )}
        {cat.filters.includes('trainer') && (
          <div>
            <label className="label">Trainer</label>
            <Select className="!py-2 w-44" value={f.trainer} onChange={set('trainer')}>
              <option value="">All trainers</option>
              {(meta.data?.[1]?.items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </Select>
          </div>
        )}
        {cat.filters.includes('student') && (
          <div>
            <label className="label">Student</label>
            <Select className="!py-2 w-44" value={f.student} onChange={set('student')}>
              <option value="">All students</option>
              {(meta.data?.[2]?.items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </Select>
          </div>
        )}
        {cat.filters.includes('action') && (
          <div>
            <label className="label">Activity type</label>
            <Select className="!py-2 w-44" value={f.action} onChange={set('action')}>
              <option value="">All actions</option>
              {(summary.data?.actions || []).map((a) => <option key={a} value={a}>{a}</option>)}
            </Select>
          </div>
        )}
        {cat.filters.includes('status') && (
          <div>
            <label className="label">Status</label>
            <Select className="!py-2 w-36" value={f.status} onChange={set('status')}>
              <option value="">All status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="present">Present</option>
              <option value="partial">Partial</option>
              <option value="absent">Absent</option>
              <option value="issued">Issued</option>
              <option value="revoked">Revoked</option>
              <option value="Passed">Passed</option>
              <option value="Failed">Failed</option>
            </Select>
          </div>
        )}
        {cat.filters.includes('q') && (
          <div>
            <label className="label">Search</label>
            <input className="input !py-2 w-48" value={f.q} onChange={set('q')} placeholder="User, action, detail…" />
          </div>
        )}
        <div className="flex items-center gap-2 pb-0.5">
          <button type="button" className="btn-ghost btn-sm" onClick={clearFilters}><X className="h-3.5 w-3.5" />Clear filters</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => { reload(); summary.reload(); }}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
        </div>
      </div>

      <SectionCard
        title={data?.title || cat.label}
        subtitle={data ? `${data.total} record${data.total === 1 ? '' : 's'}${data.total > data.rows.length ? ` (showing first ${data.rows.length}; exports include all)` : ''}` : ''}
        bodyClass="overflow-hidden"
      >
        {loading && !data ? (
          <PageLoader />
        ) : error ? (
          <p className="p-6 text-sm text-rose-500">{error}</p>
        ) : !data?.rows?.length ? (
          <EmptyState title="No data for these filters" text="Adjust or clear filters to view matching LMS records." />
        ) : (
          <div className="max-h-[560px] overflow-auto scroll-thin">
            <table className="w-full min-w-[800px]">
              <thead className="sticky top-0 bg-[#E6F5F4]">
                <tr>{data.columns.map((c) => <th key={c.key} className="th">{c.label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#DFECEB]">
                {data.rows.map((r, i) => (
                  <tr key={i} className="transition hover:bg-[#F1FAF9]">
                    {data.columns.map((c) => (
                      <td key={c.key} className="td whitespace-nowrap text-[#142B38]">
                        {r[c.key] === '' || r[c.key] == null ? '—' : String(r[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <ReportPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        report={data}
        summaryCards={cards}
        chartData={summary.data?.charts?.activityByRole}
        filters={params}
        onExport={exp}
        busy={busy}
      />
    </>
  );
}
