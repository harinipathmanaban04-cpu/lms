import { useState } from 'react';
import { Plus, Pencil, Trash2, Video, Users, ImagePlus, Archive, ArchiveRestore, X } from 'lucide-react';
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
  const initialTrainerIds = initial?.trainers?.length
    ? initial.trainers.map((t) => String(t._id || t)).slice(0, 3)
    : initial?.trainer?._id
      ? [String(initial.trainer._id)]
      : [];
  const [f, setF] = useState({
    title: initial?.title || '',
    code: initial?.code || '',
    description: initial?.description || '',
    trainerIds: initialTrainerIds,
  });
  const [limitMsg, setLimitMsg] = useState('');
  const [file, setFile] = useState(null);
  const [busy, run] = useAction(toast);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const addTrainer = (id) => {
    if (!id) return;
    if (f.trainerIds.includes(id)) {
      toast.error('This trainer is already assigned');
      return;
    }
    if (f.trainerIds.length >= 3) {
      const msg = 'Maximum of 3 trainers can be assigned to one course.';
      setLimitMsg(msg);
      toast.error(msg);
      return;
    }
    setLimitMsg('');
    setF((s) => ({ ...s, trainerIds: [...s.trainerIds, id] }));
  };
  const removeTrainer = (id) => {
    setLimitMsg('');
    setF((s) => ({ ...s, trainerIds: s.trainerIds.filter((x) => x !== id) }));
  };
  const save = async () => {
    if (f.title.trim().length < 2) return toast.error('Enter a course title');
    if (f.trainerIds.length > 3) return toast.error('Maximum of 3 trainers can be assigned to one course');
    const body = { title: f.title.trim(), code: f.code, description: f.description, trainerIds: f.trainerIds };
    const r = await run(async () => {
      const res = initial ? await api.patch(`/admin/courses/${initial._id}`, body) : await api.post('/admin/courses', body);
      if (file) { const fd = new FormData(); fd.append('image', file); await api.form(`/admin/courses/${res.course._id}/image`, fd); }
      return res;
    }, initial ? 'Course updated' : 'Course created');
    if (r) { onSaved(); onClose(); }
  };
  const availableTrainers = trainers.filter((t) => !f.trainerIds.includes(String(t._id)));
  const selectedTrainerObjs = f.trainerIds.map((id) => trainers.find((t) => String(t._id) === id) || initial?.trainers?.find((t) => String(t._id || t) === id) || { _id: id, name: 'Trainer' });
  return (
    <Modal open onClose={onClose} title={initial ? 'Edit course' : 'Create course'} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}>{initial ? 'Save' : 'Create course'}</button></>}>
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Course title" className="sm:col-span-2"><input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Solar PV Installation" /></Field>
        <Field label="Code"><input className="input" value={f.code} onChange={set('code')} placeholder="SOL101" maxLength={20} /></Field>
        <Field label="Description" className="sm:col-span-3"><textarea className="input min-h-[90px]" value={f.description} onChange={set('description')} placeholder="What will students learn?" /></Field>
        <Field
          label={`Assigned trainers (${f.trainerIds.length}/3)`}
          className="sm:col-span-2"
          error={limitMsg}
          hint="Assign up to 3 active trainers. All assigned trainers and their students see this course."
        >
          <div className="space-y-2">
            {selectedTrainerObjs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedTrainerObjs.map((t) => (
                  <span key={t._id} className="inline-flex items-center gap-1.5 rounded-full bg-[#E9F7F6] border border-[#078F91]/30 px-2.5 py-1 text-xs font-semibold text-[#142B38]">
                    <span className="truncate max-w-[140px]">{t.name}</span>
                    <button type="button" onClick={() => removeTrainer(String(t._id))} className="text-[#667984] hover:text-rose-600 cursor-pointer" aria-label={`Remove ${t.name}`}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <Select
              value=""
              onChange={(e) => addTrainer(e.target.value)}
            >
              <option value="">
                {f.trainerIds.length >= 3
                  ? 'Maximum 3 trainers selected'
                  : availableTrainers.length
                    ? '+ Add trainer...'
                    : 'No more active trainers available'}
              </option>
              {availableTrainers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </Select>
          </div>
        </Field>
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
  const del = async (c) => {
    const msg = c.videoCount > 0
      ? `This course has ${c.videoCount} video(s). Deleting it will permanently remove the course, its videos, quizzes, and student progress.`
      : 'This will permanently delete the course and its associated records.';
    if (!(await confirm({ title: `Delete ${c.title}?`, message: msg, confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await api.del(`/admin/courses/${c._id}`); toast.success('Course deleted'); reload(); } catch (e) { toast.error(e.message); }
  };
  const archive = async (c) => { try { await api.patch(`/admin/courses/${c._id}`, { status: c.status === 'active' ? 'archived' : 'active' }); toast.success(c.status === 'active' ? 'Course archived' : 'Course restored'); reload(); } catch (e) { toast.error(e.message); } };
  const assign = async (c, trainerId) => { try { await api.patch(`/admin/courses/${c._id}`, { trainerId: trainerId || null }); toast.success(trainerId ? 'Trainer assigned' : 'Trainer removed'); reload(); } catch (e) { toast.error(e.message); } };
  const tl = trainers.data?.items || [];
  return (
    <>
      <PageHeader title="Courses" subtitle="Create courses and assign them to trainers. Students see the courses of their trainer." actions={<><SearchInput className="w-52" value={q} onChange={setQ} placeholder="Search courses" /><Select className="w-44" value={trainer} onChange={(e) => setTrainer(e.target.value)}><option value="">All trainers</option>{tl.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select><button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" />New course</button></>} />
      {loading && !data ? <PageLoader /> : !(data?.items?.length) ? <div className="card"><EmptyState title="No courses yet" text="Create your first course to start assigning trainers." action={<button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" />New course</button>} /></div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5 w-full min-w-0">
          {(data?.items || []).map((c, idx) => {
            const trainerList = c.trainers?.length ? c.trainers : (c.trainer ? [c.trainer] : []);
            const trainerNames = trainerList.map((t) => t.name).filter(Boolean).join(', ');
            return (
            <article key={c._id} className={cx('card card-hover overflow-hidden flex flex-col min-h-[400px] min-w-0 bg-white border border-[#DFECEB] text-[#142B38] card-accent-none shadow-xs', ['course-card-accent-navy', 'course-card-accent-teal', 'course-card-accent-coral', 'course-card-accent-purple'][idx % 4])}>
              <CourseCover course={c} className="h-32 shrink-0" />
              <div className="p-4 flex-1 flex flex-col min-h-0">
                <div className="flex items-start justify-between gap-2"><h3 className="font-bold text-[#142B38] leading-snug line-clamp-2">{c.title}</h3>{c.status === 'archived' && <Badge>Archived</Badge>}</div>
                <p className="text-xs text-[#667984] mt-1.5 line-clamp-2 min-h-[32px]">{c.description || 'No description'}</p>
                <div className="flex items-center gap-4 text-xs text-[#667984] mt-3"><span className="flex items-center gap-1.5"><Video className="h-3.5 w-3.5 text-[#078F91]" />{c.publishedVideos}/{c.videoCount} videos</span><span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-[#FF704B]" />{c.studentCount} students</span></div>
                <div className="mt-auto pt-3 border-t border-[#DFECEB]">
                  <label className="label !mb-1">Trainers</label>
                  <div
                    className="rounded-xl border border-[#DFECEB] bg-white px-3 py-2 text-xs text-[#142B38] min-h-[38px] flex items-center cursor-pointer hover:border-[#078F91]/50 transition"
                    onClick={() => setForm(c)}
                    title={trainerNames || 'Unassigned'}
                  >
                    <span className={cx('line-clamp-2 break-words leading-snug', !trainerNames && 'text-[#667984]')}>
                      {trainerNames || 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex gap-1.5 mt-3"><button className="btn-ghost btn-sm flex-1 cursor-pointer" onClick={() => setForm(c)}><Pencil className="h-3.5 w-3.5 text-[#078F91]" />Edit</button><button className="btn-ghost btn-sm !px-2.5 cursor-pointer" onClick={() => archive(c)} title={c.status === 'active' ? 'Archive' : 'Restore'}>{c.status === 'active' ? <Archive className="h-3.5 w-3.5" /> : <ArchiveRestore className="h-3.5 w-3.5" />}</button><button className="btn-danger btn-sm !px-2.5 cursor-pointer" onClick={() => del(c)} aria-label="Delete course"><Trash2 className="h-3.5 w-3.5" /></button></div>
                </div>
              </div>
            </article>);
          })}
        </div>)}
      {form && <CourseForm initial={form._id ? form : null} trainers={tl} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}
