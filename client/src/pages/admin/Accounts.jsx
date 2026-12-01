import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, KeyRound, Copy, Check, Mail, Phone, ShieldOff, ShieldCheck, Eye, AlertTriangle, Shield, MoreHorizontal, Loader2 } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, DataTable, Pagination, SearchInput, Select, Modal, Field, Avatar, StatusBadge, Toggle, Badge, useConfirm, useAction, Tabs, Menu, MenuItem } from '../../components/ui.jsx';
import { fmtDateTime, timeAgo } from '../../utils/format.js';

function CredentialsModal({ cred, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!cred) return null;
  const text = `Email: ${cred.email}\nPassword: ${cred.password}`;
  return (
    <Modal open onClose={onClose} title="Login credentials" subtitle="Share these with the user securely. The password is shown only once." size="sm" footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] p-4 font-mono text-sm space-y-1.5 text-[#142B38]">
        <p><span className="text-[#667984]">Email:</span> {cred.email}</p>
        <p><span className="text-[#667984]">Password:</span> <b>{cred.password}</b></p>
      </div>
      <button className="btn-soft mt-3" onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? 'Copied' : 'Copy credentials'}
      </button>
    </Modal>
  );
}

function AccountForm({ open, onClose, initial, onSaved, role }) {
  const toast = useToast();
  const edit = Boolean(initial?._id);
  const [f, setF] = useState(null);
  const [errs, setErrs] = useState({});
  const [busy, run] = useAction(toast);
  if (open && (!f || f._open !== (initial?._id || 'new') + role)) setF({ _open: (initial?._id || 'new') + role, name: initial?.name || '', email: initial?.email || '', phone: initial?.phone || '', role: initial?.role || role, password: '' });
  if (!open || !f) return null;
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async () => {
    const er = {};
    if (f.name.trim().length < 2) er.name = 'Enter the full name';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = 'Enter a valid email';
    if (f.phone && !/^[0-9+()\-\s]{6,30}$/.test(f.phone)) er.phone = 'Enter a valid phone number';
    if (f.password && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(f.password)) er.password = 'Min 8 characters with upper, lower case and a number';
    setErrs(er);
    if (Object.keys(er).length) return;
    const r = await run(() => (edit ? api.patch(`/admin/users/${initial._id}`, { name: f.name, email: f.email, phone: f.phone, ...(f.password && { password: f.password }) }) : api.post('/admin/users', { name: f.name, email: f.email, phone: f.phone, role: f.role, ...(f.password && { password: f.password }) })), edit ? 'Account updated' : undefined);
    if (r) { onSaved(r); onClose(); setF(null); }
  };
  return (
    <Modal open onClose={() => { onClose(); setF(null); }} title={edit ? 'Edit account' : `Create ${f.role} account`} footer={<><button className="btn-ghost" onClick={() => { onClose(); setF(null); }}>Cancel</button><button className="btn-primary" disabled={busy} onClick={submit}>{edit ? 'Save changes' : 'Create account'}</button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        {!edit && (
          <Field label="Role" className="sm:col-span-2">
            <div className="grid grid-cols-2 gap-2">
              {['trainer', 'student'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setF((s) => ({ ...s, role: r }))}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition cursor-pointer ${
                    f.role === r
                      ? 'border-[#078F91] bg-[#E9F7F6] text-[#078F91]'
                      : 'border-[#DFECEB] text-[#667984] hover:border-[#078F91]/40 hover:text-[#142B38]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Full name" error={errs.name}><input className="input" value={f.name} onChange={set('name')} placeholder="e.g. Priya Sharma" /></Field>
        <Field label="Email (login)" error={errs.email}><input className="input" type="email" value={f.email} onChange={set('email')} placeholder="name@company.com" /></Field>
        <Field label="Phone" error={errs.phone}><input className="input" value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" /></Field>
        <Field label={edit ? 'Reset password (optional)' : 'Password (optional)'} error={errs.password} hint={edit ? 'Leave blank to keep the current password' : 'Leave blank to auto-generate a secure password'}><input className="input" type="text" autoComplete="off" value={f.password} onChange={set('password')} placeholder={edit ? 'New password' : 'Auto-generate'} /></Field>
      </div>
    </Modal>
  );
}

export function SafeTrainerDeleteModal({ trainer, onClose, onDeleted }) {
  const toast = useToast();
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reassignTo, setReassignTo] = useState('');
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!trainer?._id) { setImpact(null); setReassignTo(''); setStep(1); return; }
    let cancelled = false;
    setStep(1);
    setLoading(true);
    api.get(`/admin/users/${trainer._id}/deletion-impact`)
      .then((res) => { if (!cancelled) setImpact(res); })
      .catch((e) => { if (!cancelled) toast.error(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [trainer?._id]);

  if (!trainer) return null;

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.del(`/admin/users/${trainer._id}`, reassignTo ? { reassignToTrainerId: reassignTo } : undefined);
      toast.success(
        res?.reassignedTo
          ? `Trainer account deleted. Courses & students reassigned to ${res.reassignedTo.name}; all content preserved.`
          : 'Trainer account permanently deleted. All course content, R2 files, and student progress were preserved.'
      );
      onDeleted?.(res);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const c = impact?.counts || {};
  const activeTrainers = impact?.activeTrainers || [];
  const selectedTrainer = activeTrainers.find((t) => String(t._id) === String(reassignTo));

  return (
    <Modal
      open
      dismissable={!busy}
      onClose={() => !busy && onClose()}
      title={step === 1 ? `Delete trainer: ${trainer.name}?` : `Confirm permanent deletion`}
      subtitle={step === 1 ? 'Permanent account deletion — course content and student data are preserved.' : 'Second confirmation required before permanently deleting this trainer account.'}
      footer={
        step === 1 ? (
          <>
            <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
            <button className="btn-primary !bg-rose-600 hover:!bg-rose-700" disabled={busy || loading} onClick={() => setStep(2)}>
              Continue
            </button>
          </>
        ) : (
          <>
            <button className="btn-ghost" disabled={busy} onClick={() => setStep(1)}>Back</button>
            <button className="btn-primary !bg-rose-600 hover:!bg-rose-700" disabled={busy} onClick={confirmDelete}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" />Deleting…</> : 'Yes, permanently delete account'}
            </button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-950 flex gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">This action is permanent and cannot be undone.</p>
              <p className="text-xs text-rose-800 leading-relaxed">
                The trainer&apos;s login account will be permanently deleted, active sessions invalidated immediately, and they will be blocked from signing in. All uploaded videos in Cloudflare R2, PDFs, materials, quizzes, assignments, student submissions, and learning progress will remain intact with historical ownership preserved.
              </p>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-[#667984] py-4 text-center">Checking assigned courses, teams, and content…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                {[
                  ['Courses', c.courses || 0],
                  ['Students', c.students || 0],
                  ['Videos', c.videos || 0],
                  ['Materials & Tasks', (c.materials || 0) + (c.quizzes || 0) + (c.assignments || 0)],
                ].map(([label, val]) => (
                  <div key={label} className="rounded-xl bg-[#F1FAF9] border border-[#DFECEB] py-2.5 px-2">
                    <p className="text-lg font-extrabold text-[#142B38]">{val}</p>
                    <p className="text-[11px] text-[#667984]">{label}</p>
                  </div>
                ))}
              </div>

              <Field
                label="Reassign courses & students to another active trainer"
                hint="Recommended so enrolled students keep uninterrupted access to their courses and progress."
              >
                <Select value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
                  <option value="">Leave unassigned for now (reassign later)</option>
                  {activeTrainers.map((t) => (
                    <option key={t._id} value={t._id}>{t.name} ({t.email})</option>
                  ))}
                </Select>
              </Field>

              <div className="flex items-center gap-2 text-xs text-[#078F91] bg-[#E9F7F6] rounded-lg px-3 py-2">
                <Shield className="h-4 w-4 shrink-0" />
                <span>Zero files will be deleted from Cloudflare R2 or MongoDB course collections.</span>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950 space-y-2">
            <p className="font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              Final confirmation: Delete {trainer.name}?
            </p>
            <p className="text-xs text-rose-800 leading-relaxed">
              Account <b>{trainer.email}</b> will be permanently deleted from LearnHub, removed from Trainer Management and Accounts Management, and all active login sessions will be terminated immediately.
            </p>
            <p className="text-xs text-rose-800">
              {selectedTrainer
                ? <>Courses and teams will be reassigned to <b>{selectedTrainer.name}</b>.</>
                : 'Assigned courses and teams will be left unassigned.'}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

function StudentDeleteModal({ student, onClose, onDeleted }) {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStep(1);
  }, [student?._id]);

  if (!student) return null;

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.del(`/admin/users/${student._id}`);
      toast.success(`${student.name}'s account has been permanently deleted`);
      onDeleted?.(res);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      dismissable={!busy}
      onClose={() => !busy && onClose()}
      title={step === 1 ? `Delete student: ${student.name}?` : 'Confirm permanent deletion'}
      subtitle={step === 1 ? 'This action is permanent and cannot be undone.' : 'Second confirmation required before permanently deleting this account.'}
      size="sm"
      footer={
        step === 1 ? (
          <>
            <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
            <button className="btn-primary !bg-rose-600 hover:!bg-rose-700" disabled={busy} onClick={() => setStep(2)}>
              Continue
            </button>
          </>
        ) : (
          <>
            <button className="btn-ghost" disabled={busy} onClick={() => setStep(1)}>Back</button>
            <button className="btn-primary !bg-rose-600 hover:!bg-rose-700" disabled={busy} onClick={confirmDelete}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" />Deleting…</> : 'Yes, permanently delete account'}
            </button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-950 flex gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">This action is permanent.</p>
            <p className="text-xs text-rose-800 leading-relaxed">
              Deleting <b>{student.name}</b> ({student.email}) will permanently remove their account from LearnHub, remove their team assignments and active portal mappings, invalidate all login sessions, and delete their student progress, quiz attempts, certificates, and chat history.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950 space-y-2">
          <p className="font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            Final confirmation: Permanently delete {student.name}?
          </p>
          <p className="text-xs text-rose-800 leading-relaxed">
            Once deleted, <b>{student.email}</b> cannot log in again and cannot be recovered.
          </p>
        </div>
      )}
    </Modal>
  );
}

export default function Accounts() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('student');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounce(q);
  const [form, setForm] = useState(null);
  const [cred, setCred] = useState(null);
  const [detail, setDetail] = useState(null);
  const [deleteTrainer, setDeleteTrainer] = useState(null);
  const [deleteStudent, setDeleteStudent] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const { data, loading, reload, refresh } = useApi(() => api.get('/admin/users', { role: tab, status, q: dq, page, limit: 12 }), [tab, status, dq, page], { events: ['presence:update'] });

  const toggle = async (u) => {
    if (busyId === u._id) return;
    const next = u.status === 'active' ? 'inactive' : 'active';
    if (next === 'inactive' && !(await confirm({ title: `Deactivate ${u.name}?`, message: 'Are you sure you want to deactivate this account?', confirmLabel: 'Deactivate Account', danger: false }))) return;
    setBusyId(u._id);
    try {
      await api.patch(`/admin/users/${u._id}/status`, { status: next });
      toast.success(`${u.name} ${next === 'active' ? 'activated' : 'deactivated'}`);
      refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId(null);
    }
  };
  const remove = (u) => {
    if (busyId === u._id) return;
    if (u.role === 'trainer') {
      setDeleteTrainer(u);
      return;
    }
    setDeleteStudent(u);
  };
  const reset = async (u) => {
    if (busyId === u._id) return;
    if (!(await confirm({ title: `Reset password for ${u.name}?`, message: 'A new password will be generated. The old one stops working immediately.', confirmLabel: 'Reset password', danger: false }))) return;
    setBusyId(u._id);
    try { const r = await api.post(`/admin/users/${u._id}/reset-password`); setCred(r.credentials); } catch (e) { toast.error(e.message); } finally { setBusyId(null); }
  };
  const c = data?.counts;
  const cols = [
    { key: 'name', label: 'Account', render: (u) => <div className="flex items-center gap-3 min-w-[200px]"><div className="relative"><Avatar user={u} size={38} />{u.online && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" title="Online" />}</div><div className="min-w-0"><p className="font-semibold text-[#142B38] truncate">{u.name}</p><p className="text-xs text-[#667984] truncate">{u.email}</p></div></div> },
    { key: 'phone', label: 'Phone', render: (u) => u.phone || '—' },
    { key: 'team', label: tab === 'student' ? 'Team / Trainer' : 'Teams', render: (u) => (tab === 'student' ? (u.team ? <div><p className="text-sm font-medium text-[#142B38]">{u.team.name}</p><p className="text-xs text-[#667984]">{u.team.trainer?.name}</p></div> : <Badge tone="amber">Unassigned</Badge>) : `${u.teamCount || 0} team(s)`) },
    { key: 'last', label: 'Last login', render: (u) => <span title={fmtDateTime(u.lastLoginAt)} className="text-[#667984]">{timeAgo(u.lastLoginAt)}</span> },
    { key: 'status', label: 'Status', render: (u) => <div className="flex items-center gap-2.5"><Toggle checked={u.status === 'active'} disabled={busyId === u._id} onChange={() => toggle(u)} label={`Toggle ${u.name}`} /><StatusBadge status={u.status} /></div> },
    { key: 'a', label: '', className: 'text-right', render: (u) => {
      const isBusy = busyId === u._id;
      return (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <button className="btn-ghost btn-sm !px-2" title="View" onClick={() => setDetail(u)}><Eye className="h-4 w-4 text-[#078F91]" /></button>
        <button className="btn-ghost btn-sm !px-2" title="Edit" onClick={() => setForm(u)}><Pencil className="h-4 w-4 text-[#078F91]" /></button>
        <Menu align="right" width="w-52" trigger={() => (
          <button type="button" className="btn-ghost btn-sm !px-2" aria-label="More actions" disabled={isBusy}>
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin text-[#667984]" /> : <MoreHorizontal className="h-4 w-4 text-[#667984]" />}
          </button>
        )}>
          <MenuItem icon={KeyRound} disabled={isBusy} onClick={() => reset(u)}>Reset password</MenuItem>
          <MenuItem icon={u.status === 'active' ? ShieldOff : ShieldCheck} disabled={isBusy} onClick={() => toggle(u)}>
            {u.status === 'active' ? 'Deactivate Account' : 'Activate Account'}
          </MenuItem>
          <MenuItem icon={Trash2} danger disabled={isBusy} onClick={() => remove(u)}>Delete Account</MenuItem>
        </Menu>
      </div>);
    } },
  ];
  return (
    <>
      <PageHeader title="Account management" subtitle="Only accounts created here can sign in to the Trainer and Student portals." actions={<button className="btn-primary" onClick={() => setForm({ new: true })}><Plus className="h-4 w-4" />Create account</button>} />
      <Tabs variant="capsule" value={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[{ id: 'student', label: 'Students', count: c?.students }, { id: 'trainer', label: 'Trainers', count: c?.trainers }]} />
      <SectionCard accent="blue" bodyClass="overflow-hidden">
        <div className="p-4 flex flex-wrap gap-3 border-b border-[#DFECEB]">
          <SearchInput className="flex-1 min-w-0 w-full sm:min-w-[220px] sm:w-auto" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name, email or phone" />
          <Select className="w-full sm:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select>
          {c && <div className="flex items-center gap-2 text-xs text-[#667984] ml-auto"><Badge tone="green">{c.active} active</Badge><Badge tone="slate">{c.inactive} inactive</Badge></div>}
        </div>
        <DataTable columns={cols} rows={data?.items} loading={loading} />
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} label="accounts" />}
      </SectionCard>
      <AccountForm open={Boolean(form)} initial={form?.new ? null : form} role={tab} onClose={() => setForm(null)} onSaved={(r) => { reload(); if (r.credentials) setCred(r.credentials); }} />
      <CredentialsModal cred={cred} onClose={() => setCred(null)} />
      <SafeTrainerDeleteModal trainer={deleteTrainer} onClose={() => setDeleteTrainer(null)} onDeleted={reload} />
      <StudentDeleteModal student={deleteStudent} onClose={() => setDeleteStudent(null)} onDeleted={reload} />
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Account details" size="sm" footer={<button className="btn-primary" onClick={() => setDetail(null)}>Close</button>}>
        {detail && <div className="space-y-4"><div className="flex items-center gap-3"><Avatar user={detail} size={56} /><div><p className="font-bold text-lg text-[#142B38]">{detail.name}</p><StatusBadge status={detail.status} /></div></div>
          <dl className="grid grid-cols-[110px_1fr] gap-y-2.5 text-sm">{[['Role', detail.role], ['Email', detail.email], ['Phone', detail.phone || '—'], ['Team', detail.team?.name || '—'], ['Trainer', detail.team?.trainer?.name || '—'], ['Last login', fmtDateTime(detail.lastLoginAt)], ['Created', fmtDateTime(detail.createdAt)]].flatMap(([k, v]) => [<dt key={`${k}-t`} className="text-[#667984]">{k}</dt>, <dd key={`${k}-d`} className="font-medium text-[#142B38] break-all capitalize">{v}</dd>])}</dl></div>}
      </Modal>
    </>
  );
}
