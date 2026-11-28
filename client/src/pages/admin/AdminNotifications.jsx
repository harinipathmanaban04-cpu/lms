import { useState } from 'react';
import { Send, Trash2, Megaphone } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, Field, Select, DataTable, Badge, EmptyState, useConfirm, useAction, ProgressBar } from '../../components/ui.jsx';
import { fmtDateTime } from '../../utils/format.js';

export default function AdminNotifications() {
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState({ audience: 'all', userId: '', title: '', body: '' });
  const [busy, run] = useAction(toast);
  const sent = useApi(() => api.get('/admin/notifications'), [], { events: ['notification:new'] });
  const users = useApi(() => Promise.all([api.get('/admin/users', { role: 'trainer', limit: 100 }), api.get('/admin/users', { role: 'student', limit: 100 })]), []);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const people = [...(users.data?.[0]?.items || []).map((u) => ({ ...u, g: 'Trainers' })), ...(users.data?.[1]?.items || []).map((u) => ({ ...u, g: 'Students' }))];

  const submit = async () => {
    if (f.title.trim().length < 2) return toast.error('Enter a title');
    if (!f.body.trim()) return toast.error('Enter a message');
    if (f.audience === 'user' && !f.userId) return toast.error('Select a person');
    const r = await run(() => api.post('/admin/notifications', { ...f, userId: f.audience === 'user' ? f.userId : undefined }));
    if (r) {
      toast.success(`Sent to ${r.recipients} recipient${r.recipients === 1 ? '' : 's'} in real time`);
      setF((s) => ({ ...s, title: '', body: '' }));
      sent.reload();
    }
  };

  const del = async (n) => {
    if (!(await confirm({ title: 'Delete this notification?', message: 'It will be removed from every recipient’s inbox.', confirmLabel: 'Delete' }))) return;
    try {
      await api.del(`/admin/notifications/${n.batchId}`);
      toast.success('Notification deleted');
      sent.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <>
      <PageHeader title="Notifications" subtitle="Broadcast messages are stored in MongoDB and delivered instantly over Socket.IO." />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start w-full min-w-0">
        <div className="lg:col-span-5 w-full min-w-0">
          <SectionCard className="card-accent-purple" title="Send notification" actions={<Megaphone className="h-5 w-5 text-[#704181]" />}>
            <div className="space-y-4">
              <Field label="Audience">
                <div className="grid grid-cols-2 gap-2">
                  {[['all', 'Everyone'], ['trainers', 'Trainers'], ['students', 'Students'], ['user', 'One person']].map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setF((s) => ({ ...s, audience: v }))}
                      className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                        f.audience === v
                          ? 'border-[#078F91] bg-[#E9F7F6] text-[#078F91]'
                          : 'border-[#DFECEB] text-[#667984] hover:border-[#078F91]/40 hover:text-[#142B38]'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </Field>
              {f.audience === 'user' && (
                <Field label="Recipient">
                  <Select value={f.userId} onChange={set('userId')}>
                    <option value="">Select a person</option>
                    {['Trainers', 'Students'].map((g) => (
                      <optgroup key={g} label={g}>
                        {people.filter((p) => p.g === g).map((p) => (
                          <option key={p._id} value={p._id}>{p.name} — {p.email}</option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="Title">
                <input className="input" value={f.title} onChange={set('title')} maxLength={150} placeholder="e.g. Holiday notice" />
              </Field>
              <Field label="Message">
                <textarea className="input min-h-[120px]" value={f.body} onChange={set('body')} maxLength={2000} placeholder="Write your message…" />
              </Field>
              <button className="btn-primary w-full cursor-pointer" disabled={busy} onClick={submit}>
                <Send className="h-4 w-4" />Send notification
              </button>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-7 w-full min-w-0 overflow-hidden">
          <SectionCard className="card-accent-coral" title="Sent notifications" bodyClass="overflow-hidden">
            <DataTable
              rows={(sent.data?.items || []).map((n) => ({ ...n, _id: n.batchId }))}
              loading={sent.loading}
              columns={[
                { key: 't', label: 'Notification', render: (n) => <div className="max-w-[220px]"><p className="font-semibold text-[#142B38] truncate">{n.title}</p><p className="text-xs text-[#667984] line-clamp-2">{n.body}</p></div> },
                { key: 'a', label: 'Audience', render: (n) => <Badge tone="brand">{n.audience.replace('user:', '')}</Badge> },
                { key: 's', label: 'Sent', render: (n) => <span className="text-xs text-[#667984] whitespace-nowrap">{fmtDateTime(n.sentAt)}</span> },
                { key: 'st', label: 'Delivery status', render: (n) => <div className="w-32"><p className="text-xs mb-1 text-[#667984]"><b>{n.read}</b> read of {n.recipients}</p><ProgressBar value={n.recipients ? (n.read / n.recipients) * 100 : 0} height="h-1.5" /></div> },
                { key: 'x', label: '', render: (n) => <button className="btn-danger btn-sm !px-2 cursor-pointer" onClick={() => del(n)} aria-label="Delete notification"><Trash2 className="h-3.5 w-3.5" /></button> },
              ]}
            />
          </SectionCard>
        </div>
      </div>
    </>
  );
}
