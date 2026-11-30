import { useState } from 'react';
import { FileDown, FileSpreadsheet, GraduationCap, Users, BookOpen, Film, ClipboardList, Radio, History, RefreshCw } from 'lucide-react';
import { api, download } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, Select, EmptyState, PageLoader, cx, Spinner } from '../../components/ui.jsx';

const TYPES = [
  { id: 'students', label: 'Student performance', icon: Users, filters: ['from', 'course', 'trainer', 'student'] },
  { id: 'trainers', label: 'Trainer performance', icon: GraduationCap, filters: ['trainer'] },
  { id: 'courses', label: 'Course completion', icon: BookOpen, filters: ['course', 'trainer'] },
  { id: 'videos', label: 'Video progress', icon: Film, filters: ['from', 'course', 'trainer'] },
  { id: 'weekly', label: 'Weekly quizzes', icon: ClipboardList, filters: ['from', 'course', 'trainer', 'student'] },
  { id: 'attendance', label: 'Live class attendance', icon: Radio, filters: ['from', 'course', 'trainer', 'student'] },
  { id: 'activity', label: 'Account activity', icon: History, filters: ['from', 'q'] },
];

export default function Reports() {
  const toast = useToast();
  const [type, setType] = useState('students');
  const [f, setF] = useState({ from: '', to: '', course: '', trainer: '', student: '', q: '' });
  const [busy, setBusy] = useState('');
  const t = TYPES.find((x) => x.id === type);
  const params = Object.fromEntries(Object.entries(f).filter(([k]) => t.filters.includes(k) || (k === 'to' && t.filters.includes('from'))));
  const { data, loading, error, reload } = useApi(() => api.get(`/admin/reports/${type}`, params), [type, JSON.stringify(params)]);
  const meta = useApi(() => Promise.all([api.get('/admin/courses'), api.get('/admin/trainers'), api.get('/admin/users', { role: 'student', limit: 100 })]), []);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const exp = async (format) => { setBusy(format); try { await download(`/admin/reports/${type}`, { ...params, format }, `${type}-report.${format}`); } catch (e) { toast.error(e.message); } finally { setBusy(''); } };
  return (
    <>
      <PageHeader title="Reports & analytics" subtitle="Filter any report and export it to CSV or PDF." actions={<><button className="btn-ghost" disabled={!!busy} onClick={() => exp('csv')}>{busy === 'csv' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}Export CSV</button><button className="btn-primary" disabled={!!busy} onClick={() => exp('pdf')}>{busy === 'pdf' ? <Spinner className="h-4 w-4 !text-white" /> : <FileDown className="h-4 w-4" />}Export PDF</button></>} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 mb-5">
        {TYPES.map((x) => <button key={x.id} onClick={() => setType(x.id)} className={cx('card p-3.5 text-left transition h-[92px] flex flex-col justify-between border cursor-pointer', type === x.id ? '!border-[#078F91] bg-[#E9F7F6] text-[#078F91] ring-1 ring-[#078F91] shadow-xs' : 'border-[#DFECEB] bg-white text-[#667984] hover:border-[#078F91]')}><x.icon className={cx('h-5 w-5', type === x.id ? 'text-[#078F91]' : 'text-[#667984]')} /><span className="text-sm font-semibold leading-tight">{x.label}</span></button>)}
      </div>
      <div className="card p-3.5 mb-5 flex flex-wrap items-end gap-3 bg-white border border-[#DFECEB] rounded-2xl shadow-xs">
        {t.filters.includes('from') && <><div><label className="label">From</label><input type="date" className="input !py-2 w-40" value={f.from} onChange={set('from')} /></div><div><label className="label">To</label><input type="date" className="input !py-2 w-40" value={f.to} onChange={set('to')} /></div></>}
        {t.filters.includes('course') && <div><label className="label">Course</label><Select className="!py-2 w-48" value={f.course} onChange={set('course')}><option value="">All courses</option>{(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</Select></div>}
        {t.filters.includes('trainer') && <div><label className="label">Trainer</label><Select className="!py-2 w-48" value={f.trainer} onChange={set('trainer')}><option value="">All trainers</option>{(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></div>}
        {t.filters.includes('student') && <div><label className="label">Student</label><Select className="!py-2 w-48" value={f.student} onChange={set('student')}><option value="">All students</option>{(meta.data?.[2].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></div>}
        {t.filters.includes('q') && <div><label className="label">Search</label><input className="input !py-2 w-52" value={f.q} onChange={set('q')} placeholder="User, action…" /></div>}
        <button className="btn-ghost btn-sm mb-0.5" onClick={reload}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
      </div>
      <SectionCard title={data?.title || t.label} subtitle={data ? `${data.total} row${data.total === 1 ? '' : 's'}${data.total > data.rows.length ? ` (showing first ${data.rows.length}; exports include everything)` : ''}` : ''} bodyClass="overflow-hidden">
        {loading && !data ? <PageLoader /> : error ? <p className="p-6 text-sm text-rose-500">{error}</p> : !data.rows.length ? <EmptyState title="No data for these filters" /> : (
          <div className="overflow-auto scroll-thin max-h-[560px]"><table className="w-full min-w-[800px]"><thead className="sticky top-0 bg-[#E6F5F4]"><tr>{data.columns.map((c) => <th key={c.key} className="th">{c.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#DFECEB]">{data.rows.map((r, i) => <tr key={i} className="hover:bg-[#F1FAF9] transition">{data.columns.map((c) => <td key={c.key} className="td whitespace-nowrap text-[#142B38]">{r[c.key] === '' || r[c.key] == null ? '—' : String(r[c.key])}</td>)}</tr>)}</tbody></table></div>)}
      </SectionCard>
    </>
  );
}
