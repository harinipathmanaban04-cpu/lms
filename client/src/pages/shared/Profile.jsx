import { useRef, useState } from 'react';
import { Camera, Mail, Phone, Shield, Clock, Save, LogOut, KeyRound, Eye, EyeOff, BookOpen, Users, GraduationCap, Check } from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { PageHeader, SectionCard, Field, Avatar, Badge, useAction, PageLoader, Spinner, StatusBadge } from '../../components/ui.jsx';
import { fmtDateTime } from '../../utils/format.js';

function PasswordCard() {
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [show, setShow] = useState(false);
  const [busy, run] = useAction(toast);
  const rules = [[/.{8,}/, 'At least 8 characters'], [/[a-z]/, 'One lowercase letter'], [/[A-Z]/, 'One uppercase letter'], [/\d/, 'One number']];
  const ok = rules.every(([r]) => r.test(f.newPassword)) && f.newPassword === f.confirmPassword && f.currentPassword;
  const submit = async () => { const r = await run(() => api.post('/profile/password', f), 'Password changed'); if (r) setF({ currentPassword: '', newPassword: '', confirmPassword: '' }); };
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <SectionCard className="card-accent-navy" title="Change password" subtitle="Use a strong password you don’t use anywhere else." actions={<KeyRound className="h-5 w-5 text-purple-400" />}>
      <div className="space-y-4">
        <Field label="Current password"><div className="relative"><input type={show ? 'text' : 'password'} autoComplete="current-password" className="input pr-10" value={f.currentPassword} onChange={set('currentPassword')} /><button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#647681] hover:text-[#142C3A]" aria-label="Toggle password visibility">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></Field>
        <Field label="New password"><input type={show ? 'text' : 'password'} autoComplete="new-password" className="input" value={f.newPassword} onChange={set('newPassword')} /></Field>
        <Field label="Confirm new password" error={f.confirmPassword && f.confirmPassword !== f.newPassword ? 'Passwords do not match' : ''}><input type={show ? 'text' : 'password'} autoComplete="new-password" className="input" value={f.confirmPassword} onChange={set('confirmPassword')} /></Field>
        <ul className="grid grid-cols-2 gap-1.5">{rules.map(([r, l]) => <li key={l} className={`text-xs flex items-center gap-1.5 ${r.test(f.newPassword) ? 'text-emerald-600 font-semibold' : 'text-[#647681]'}`}><Check className="h-3.5 w-3.5" />{l}</li>)}</ul>
        <button className="btn-primary w-full" disabled={!ok || busy} onClick={submit}>{busy ? <Spinner className="h-4 w-4 !text-white" /> : <Save className="h-4 w-4" />}Save new password</button>
      </div>
    </SectionCard>
  );
}

export default function Profile({ role }) {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [f, setF] = useState({ name: user.name, phone: user.phone || '' });
  const [busy, run] = useAction(toast);
  const [up, setUp] = useState(false);
  const extra = useApi(() => api.get('/profile'), []);
  const x = extra.data;
  const save = async () => {
    if (f.name.trim().length < 2) return toast.error('Enter your full name');
    const r = await run(() => api.patch('/profile', f), 'Profile updated');
    if (r) setUser(r.user);
  };
  const upload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1048576) return toast.error('Image must be under 5 MB');
    setUp(true);
    try { const fd = new FormData(); fd.append('image', file); const r = await api.form('/profile/avatar', fd); setUser(r.user); toast.success('Profile image updated'); } catch (e) { toast.error(e.message); } finally { setUp(false); }
  };
  return (
    <>
      <PageHeader title="My profile" subtitle="Your personal and account information." actions={<button className="btn-danger" onClick={logout}><LogOut className="h-4 w-4" />Sign out</button>} />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start w-full min-w-0">
        <section className="card card-accent-purple overflow-hidden xl:col-span-1 min-w-0 bg-white border border-[#DFECEB] text-[#142B38] shadow-xs">
          <div className="h-24 bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#103D4B] relative">
            <div className="absolute right-6 -bottom-6 h-24 w-24 rounded-full bg-[#FF704B]/20" />
            <div className="absolute left-6 -top-6 h-20 w-20 rounded-full bg-white/20" />
          </div>
          <div className="px-6 pb-6 -mt-12 relative">
            <div className="relative w-fit">
              <Avatar user={user} size={96} className="ring-4 ring-white shadow-md" />
              <button
                onClick={() => fileRef.current?.click()}
                className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white grid place-items-center shadow ring-2 ring-white hover:opacity-90 cursor-pointer"
                aria-label="Change profile image"
              >
                {up ? <Spinner className="h-4 w-4 !text-white" /> : <Camera className="h-4 w-4" />}
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
            </div>
            <h2 className="text-xl font-bold text-[#142B38] mt-3">{user.name}</h2>
            <div className="flex items-center gap-2 mt-1"><Badge tone="brand" className="capitalize">{user.role === 'admin' ? 'Admin' : user.role}</Badge><StatusBadge status={user.status} /></div>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-center gap-3"><Mail className="h-4 w-4 text-[#667984]" /><dd className="break-all text-[#142B38]">{user.email}</dd></div>
              <div className="flex items-center gap-3"><Phone className="h-4 w-4 text-[#667984]" /><dd className="text-[#142B38]">{user.phone || 'Not added'}</dd></div>
              <div className="flex items-center gap-3"><Shield className="h-4 w-4 text-[#667984]" /><dd className="capitalize text-[#142B38]">{user.role === 'admin' ? 'Admin' : user.role}</dd></div>
              <div className="flex items-center gap-3"><Clock className="h-4 w-4 text-[#667984]" /><dd className="text-[#667984]">Last login {fmtDateTime(user.lastLoginAt)}</dd></div>
            </dl>
          </div>
        </section>
        <div className="xl:col-span-2 space-y-5 min-w-0">
          <SectionCard className="card-accent-teal" title="Edit details" actions={<button className="btn-primary btn-sm" disabled={busy} onClick={save}><Save className="h-4 w-4" />Save changes</button>}>
            <div className="grid sm:grid-cols-2 gap-4"><Field label="Full name"><input className="input" value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} /></Field><Field label="Phone number"><input className="input" value={f.phone} onChange={(e) => setF((s) => ({ ...s, phone: e.target.value }))} placeholder="+91 98765 43210" /></Field><Field label="Email" hint="Contact the administrator to change your login email."><input className="input" value={user.email} disabled /></Field><Field label="Role"><input className="input capitalize" value={user.role === 'admin' ? 'Admin' : user.role} disabled /></Field></div>
          </SectionCard>
          {role === 'trainer' && <SectionCard className="card-accent-coral" title="Teaching assignments">{!x ? <PageLoader /> : <div className="grid sm:grid-cols-2 gap-5"><div><p className="label flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" />Assigned courses ({x.courses.length})</p><div className="flex flex-wrap gap-1.5">{x.courses.length ? x.courses.map((c) => <Badge key={c._id} tone="brand">{c.title}</Badge>) : <span className="text-sm text-[#647681]">None yet</span>}</div></div><div><p className="label flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />Assigned students ({x.studentCount})</p><div className="flex flex-wrap gap-1.5">{x.teams.length ? x.teams.map((t) => <Badge key={t._id}>{t.name} · {t.studentCount}</Badge>) : <span className="text-sm text-[#647681]">None yet</span>}</div></div></div>}</SectionCard>}
          {role === 'student' && <SectionCard className="card-accent-coral" title="Learning assignments">{!x ? <PageLoader /> : <div className="grid sm:grid-cols-2 gap-5"><div><p className="label flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" />Assigned trainer</p>{x.trainer ? <div className="flex items-center gap-3"><Avatar user={x.trainer} size={40} /><div><p className="text-sm font-semibold text-[#142C3A]">{x.trainer.name}</p><p className="text-xs text-[#647681]">{x.trainer.email}</p></div></div> : <span className="text-sm text-[#647681]">Not assigned yet</span>}{x.team && <Badge className="mt-2">Team: {x.team.name}</Badge>}</div><div><p className="label flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" />Assigned courses ({x.courses.length})</p><div className="flex flex-wrap gap-1.5">{x.courses.length ? x.courses.map((c) => <Badge key={c._id} tone="brand">{c.title}</Badge>) : <span className="text-sm text-[#647681]">None yet</span>}</div></div></div>}</SectionCard>}
          {role === 'admin' && <PasswordCard />}
        </div>
      </div>
    </>
  );
}
