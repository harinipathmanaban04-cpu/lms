import { useState } from 'react';
import { Plus, Pencil, Trash2, Video, Users, ImagePlus, Archive, ArchiveRestore } from 'lucide-react';
import { api, assetUrl } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, Modal, Field, Avatar, Badge, EmptyState, PageLoader, ErrorState, SearchInput, useConfirm, useAction, Select, StatusBadge, cx } from '../../components/ui.jsx';

export function CourseCover({ course, className = 'h-32' }) {
  return course.image ? (
    <img src={assetUrl(course.image)} alt={course.title} className={`w-full object-cover border-b border-[#DFECEB] ${className}`} />
  ) : (
    <div className={`w-full bg-gradient-to-br from-[#078F91] via-[#16B5AA] to-[#103D4B] relative overflow-hidden grid place-items-center border-b border-[#DFECEB] ${className}`}>
      <div className="absolute -right-6 -bottom-8 h-28 w-28 rounded-full bg-white/10" />
      <div className="absolute -left-6 -top-8 h-24 w-24 rounded-full bg-[#FF704B]/20" />
      <span className="relative text-white font-display font-extrabold text-3xl tracking-tight drop-shadow">
        {(course.code || course.title || '?').slice(0, 3).toUpperCase()}
      </span>
    </div>
  );
}

function CourseForm({ initial, trainers, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ title: initial?.title || '', code: initial?.code || '', description: initial?.description || '', trainerId: initial?.trainer?._id || '' });
  const [file, setFile] = useState(null);
  const [busy, run] = useAction(toast);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const save = async () => {
    if (f.title.trim().length < 2) return toast.error('Enter a course title');
    const body = { title: f.title.trim(), code: f.code, description: f.description, trainerId: f.trainerId || null };
    const r = await run(async () => {
      const res = initial ? await api.patch(`/admin/courses/${initial._id}`, body) : await api.post('/admin/courses', body);
      if (file) { const fd = new FormData(); fd.append('image', file); await api.form(`/admin/courses/${res.course._id}/image`, fd); }
      return res;
    }, initial ? 'Course updated' : 'Course created');
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={initial ? 'Edit course' : 'Create course'} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}>{initial ? 'Save' : 'Create course'}</button></>}>
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Course title" className="sm:col-span-2"><input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Solar PV Installation" /></Field>
        <Field label="Code"><input className="input" value={f.code} onChange={set('code')} placeholder="SOL101" maxLength={20} /></Field>
        <Field label="Description" className="sm:col-span-3"><textarea className="input min-h-[90px]" value={f.description} onChange={set('description')} placeholder="What will students learn?" /></Field>
        <Field label="Assigned trainer" className="sm:col-span-2" hint="The trainer and their students see the course immediately."><Select value={f.trainerId} onChange={set('trainerId')}><option value="">Unassigned</option>{trainers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></Field>
        <Field label="Cover image"><label className="btn-ghost w-full cursor-pointer"><ImagePlus className="h-4 w-4 text-[#078F91]" /><span className="truncate">{file ? file.name : 'Choose image'}</span><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files[0] || null)} /></label></Field>
      </div>
    </Modal>
  );
}

export default function Courses() {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');
  const [trainer, setTrainer] = useState('');
  const { data, loading, error, reload } = useApi(() => api.get('/admin/courses', { q, trainer }), [q, trainer], { events: ['assignment:changed', 'video:published'] });
  const trainers = useApi(() => api.get('/admin/trainers', { status: 'active' }), []);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const del = async (c) => { if (!(await confirm({ title: `Delete ${c.title}?`, message: 'Courses that contain videos can only be archived.', confirmLabel: 'Delete' }))) return; try { await api.del(`/admin/courses/${c._id}`); toast.success('Course deleted'); reload(); } catch (e) { toast.error(e.message); } };
  const archive = async (c) => { try { await api.patch(`/admin/courses/${c._id}`, { status: c.status === 'active' ? 'archived' : 'active' }); toast.success(c.status === 'active' ? 'Course archived' : 'Course restored'); reload(); } catch (e) { toast.error(e.message); } };
  const assign = async (c, trainerId) => { try { await api.patch(`/admin/courses/${c._id}`, { trainerId: trainerId || null }); toast.success(trainerId ? 'Trainer assigned' : 'Trainer removed'); reload(); } catch (e) { toast.error(e.message); } };
  const tl = trainers.data?.items || [];
  return (
    <>
      <PageHeader title="Courses" subtitle="Create courses and assign them to trainers. Students see the courses of their trainer." actions={<><SearchInput className="w-52" value={q} onChange={setQ} placeholder="Search courses" /><Select className="w-44" value={trainer} onChange={(e) => setTrainer(e.target.value)}><option value="">All trainers</option>{tl.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select><button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" />New course</button></>} />
      {loading && !data ? <PageLoader /> : !(data?.items?.length) ? <div className="card"><EmptyState title="No courses yet" text="Create your first course to start assigning trainers." action={<button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" />New course</button>} /></div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5 w-full min-w-0">
          {(data?.items || []).map((c, idx) => (
            <article key={c._id} className={cx('card card-hover overflow-hidden flex flex-col min-h-[400px] h-[400px] min-w-0 bg-white border border-[#DFECEB] text-[#142B38] card-accent-none shadow-xs', ['course-card-accent-navy', 'course-card-accent-teal', 'course-card-accent-coral', 'course-card-accent-purple'][idx % 4])}>
              <CourseCover course={c} className="h-32 shrink-0" />
              <div className="p-4 flex-1 flex flex-col min-h-0">
                <div className="flex items-start justify-between gap-2"><h3 className="font-bold text-[#142B38] leading-snug line-clamp-2">{c.title}</h3>{c.status === 'archived' && <Badge>Archived</Badge>}</div>
                <p className="text-xs text-[#667984] mt-1.5 line-clamp-2 min-h-[32px]">{c.description || 'No description'}</p>
                <div className="flex items-center gap-4 text-xs text-[#667984] mt-3"><span className="flex items-center gap-1.5"><Video className="h-3.5 w-3.5 text-[#078F91]" />{c.publishedVideos}/{c.videoCount} videos</span><span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-[#FF704B]" />{c.studentCount} students</span></div>
                <div className="mt-auto pt-3 border-t border-[#DFECEB]">
                  <label className="label !mb-1">Trainer</label>
                  <div className="flex items-center gap-2"><Select className="!py-2 text-xs text-[#142B38] bg-white border-[#DFECEB]" value={c.trainer?._id || ''} onChange={(e) => assign(c, e.target.value)}><option value="">Unassigned</option>{tl.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></div>
                  <div className="flex gap-1.5 mt-3"><button className="btn-ghost btn-sm flex-1 cursor-pointer" onClick={() => setForm(c)}><Pencil className="h-3.5 w-3.5 text-[#078F91]" />Edit</button><button className="btn-ghost btn-sm !px-2.5 cursor-pointer" onClick={() => archive(c)} title={c.status === 'active' ? 'Archive' : 'Restore'}>{c.status === 'active' ? <Archive className="h-3.5 w-3.5" /> : <ArchiveRestore className="h-3.5 w-3.5" />}</button><button className="btn-danger btn-sm !px-2.5 cursor-pointer" onClick={() => del(c)} aria-label="Delete course"><Trash2 className="h-3.5 w-3.5" /></button></div>
                </div>
              </div>
            </article>))}
        </div>)}
      {form && <CourseForm initial={form._id ? form : null} trainers={tl} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}
