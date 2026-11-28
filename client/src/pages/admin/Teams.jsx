import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Users, Mail, Phone, UserMinus } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, Modal, Field, Avatar, Badge, EmptyState, PageLoader, ErrorState, SearchInput, useConfirm, useAction, Select, Check2, cx } from '../../components/ui.jsx';

function TeamForm({ initial, trainers, students, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name || '');
  const [trainerId, setTrainerId] = useState(initial?.trainer?._id || '');
  const [picked, setPicked] = useState(new Set((initial?.students || []).map((s) => s._id)));
  const [q, setQ] = useState('');
  const [busy, run] = useAction(toast);
  const list = useMemo(() => students.filter((s) => !q || `${s.name} ${s.email}`.toLowerCase().includes(q.toLowerCase())), [students, q]);
  const toggle = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const save = async () => {
    if (name.trim().length < 2) return toast.error('Enter a team name');
    if (!trainerId) return toast.error('Select a trainer');
    const body = { name: name.trim(), trainerId, studentIds: [...picked] };
    const r = await run(() => (initial ? api.patch(`/admin/teams/${initial._id}`, body) : api.post('/admin/teams', body)), initial ? 'Team updated' : 'Team created');
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={initial ? 'Edit team' : 'Create team'} subtitle="A student can belong to one team. Trainer and students are updated live."
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}>{initial ? 'Save team' : 'Create team'}</button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Team name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Solar Batch – July" /></Field>
        <Field label="Assigned trainer"><Select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}><option value="">Select trainer</option>{trainers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></Field>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3"><p className="label !mb-0">Students <Badge tone="brand">{picked.size} selected</Badge></p><SearchInput className="w-60" value={q} onChange={setQ} placeholder="Search students" /></div>
      <div className="mt-3 border border-[#DFECEB] rounded-xl max-h-72 overflow-y-auto scroll-thin divide-y divide-[#DFECEB] bg-[#F1FAF9]">
        {list.length === 0 && <EmptyState compact title="No students found" />}
        {list.map((s) => {
          const taken = s.team && s.team._id !== initial?._id;
          return (
            <div key={s._id} className={`flex items-center gap-3 px-3.5 py-2.5 ${taken ? 'opacity-50' : 'hover:bg-[#E6F5F4]'}`}>
              <Check2 checked={picked.has(s._id)} onChange={() => !taken && toggle(s._id)} label="" />
              <Avatar user={s} size={32} /><div className="min-w-0 flex-1"><p className="text-sm font-semibold truncate text-[#142B38]">{s.name}</p><p className="text-xs text-[#667984] truncate">{s.email}</p></div>
              {taken && <Badge tone="amber">In {s.team.name}</Badge>}
            </div>);
        })}
      </div>
    </Modal>
  );
}

export default function Teams() {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useApi(() => api.get('/admin/teams'), [], { events: ['assignment:changed'] });
  const people = useApi(() => Promise.all([api.get('/admin/users', { role: 'trainer', status: 'active', limit: 100 }), api.get('/admin/users', { role: 'student', status: 'active', limit: 100 })]), [form === null]);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) return <PageLoader />;
  const teams = (data?.items || []).filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()) || t.trainer?.name.toLowerCase().includes(q.toLowerCase()));
  const removeStudent = async (t, s) => {
    if (!(await confirm({ title: `Remove ${s.name}?`, message: `${s.name} will be removed from ${t.name} and lose access to the trainer's courses.`, confirmLabel: 'Remove' }))) return;
    try { await api.patch(`/admin/teams/${t._id}`, { studentIds: t.students.filter((x) => x._id !== s._id).map((x) => x._id) }); toast.success('Student removed'); reload(); } catch (e) { toast.error(e.message); }
  };
  const del = async (t) => {
    if (!(await confirm({ title: `Delete team ${t.name}?`, message: 'Students will be unassigned and the trainer will lose access to them.', confirmLabel: 'Delete team' }))) return;
    try { await api.del(`/admin/teams/${t._id}`); toast.success('Team deleted'); reload(); } catch (e) { toast.error(e.message); }
  };
  const [trainers, students] = people.data ? [people.data[0].items, people.data[1].items] : [[], []];
  return (
    <>
      <PageHeader title="Team management" subtitle="Pair a trainer with their students. Changes appear instantly in all three portals." actions={<><SearchInput className="w-56" value={q} onChange={setQ} placeholder="Search teams" /><button className="btn-primary" onClick={() => setForm({})} disabled={!people.data}><Plus className="h-4 w-4" />Create team</button></>} />
      {teams.length === 0 ? <div className="card"><EmptyState title="No teams yet" text="Create a team to assign students to a trainer." action={<button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" />Create team</button>} /></div> : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5 w-full min-w-0">
          {teams.map((t, idx) => (
            <article key={t._id} className={cx('card card-hover flex flex-col h-[430px] min-w-0 bg-white border border-[#DFECEB] shadow-xs', ['card-accent-navy', 'card-accent-teal', 'card-accent-coral', 'card-accent-purple'][idx % 4])}>
              <header className="p-5 pb-3 flex items-start justify-between gap-3">
                <div className="min-w-0"><h3 className="font-bold text-[#142B38] truncate">{t.name}</h3><p className="text-xs text-[#667984] mt-0.5 flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-[#078F91]" />{t.students.length} student{t.students.length !== 1 && 's'}</p></div>
                <div className="flex gap-1.5 shrink-0"><button className="btn-ghost btn-sm !px-2" onClick={() => setForm(t)} aria-label="Edit team"><Pencil className="h-4 w-4 text-[#078F91]" /></button><button className="btn-danger btn-sm !px-2" onClick={() => del(t)} aria-label="Delete team"><Trash2 className="h-4 w-4" /></button></div>
              </header>
              <div className="mx-5 rounded-[12px] bg-[#F1FAF9] border border-[#DFECEB] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#078F91]">Trainer</p>
                <div className="flex items-center gap-3 mt-2"><Avatar user={t.trainer} size={40} /><div className="min-w-0"><p className="text-sm font-semibold truncate text-[#142B38]">{t.trainer?.name}</p><p className="text-xs text-[#667984] flex items-center gap-1 truncate"><Mail className="h-3 w-3 text-[#078F91]" />{t.trainer?.email}</p>{t.trainer?.phone && <p className="text-xs text-[#667984] flex items-center gap-1"><Phone className="h-3 w-3 text-[#078F91]" />{t.trainer.phone}</p>}</div></div>
                <div className="flex flex-wrap gap-1.5 mt-2.5">{t.courses.length ? t.courses.map((c) => <Badge key={c._id} tone="brand">{c.title}</Badge>) : <Badge tone="amber">No courses assigned</Badge>}</div>
              </div>
              <p className="px-5 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#667984]">Students</p>
              <ul className="flex-1 overflow-y-auto scroll-thin px-3 pb-3">
                {t.students.length === 0 && <EmptyState compact title="No students in this team" />}
                {t.students.map((s) => (<li key={s._id} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-[#F1FAF9]"><Avatar user={s} size={30} /><div className="min-w-0 flex-1"><p className="text-sm font-medium truncate text-[#142B38]">{s.name}</p><p className="text-[11px] text-[#667984] truncate">{s.email}</p></div><button onClick={() => removeStudent(t, s)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-[#667984] hover:text-rose-500 transition" aria-label={`Remove ${s.name}`}><UserMinus className="h-4 w-4" /></button></li>))}
              </ul>
            </article>))}
        </div>)}
      {form && <TeamForm initial={form._id ? form : null} trainers={trainers} students={students} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}
