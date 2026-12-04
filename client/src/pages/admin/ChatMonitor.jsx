import { useState } from 'react';
import { Trash2, Eye, MessageSquare, Clock, Timer, HelpCircle, FileText, CheckCircle2, AlertCircle, BookOpen, Users, Zap, TrendingUp } from 'lucide-react';
import { api, mediaUrl } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, SectionCard, DataTable, Pagination, SearchInput, Select, Modal, Avatar, Badge, SolidStatCard, EmptyState, ErrorState, Check2, useConfirm, Tabs } from '../../components/ui.jsx';
import { fmtDateTime, humanSeconds, timeAgo, fmtTime } from '../../utils/format.js';

export default function ChatMonitor() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('convs');
  const [f, setF] = useState({ q: '', trainer: '', student: '', course: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState(new Set());
  const [view, setView] = useState(null);
  const dq = useDebounce(f.q);

  const set = (k) => (e) => {
    setF((s) => ({ ...s, [k]: e.target.value }));
    setPage(1);
  };

  const { data, loading, error, reload } = useApi(
    () => api.get('/admin/chat/conversations', { ...f, q: dq, page, limit: 15 }),
    [dq, f.trainer, f.student, f.course, f.from, f.to, page],
    { events: ['chat:monitor', 'chat:deleted'] }
  );

  const stats = useApi(
    () => api.get('/admin/chat/stats', { trainer: f.trainer, course: f.course, from: f.from, to: f.to }),
    [f.trainer, f.course, f.from, f.to],
    { events: ['chat:monitor', 'chat:deleted'] }
  );

  const trainerPerf = useApi(
    () => api.get('/admin/chat/trainers'),
    [],
    { events: ['chat:monitor', 'chat:deleted'] }
  );

  const courseAct = useApi(
    () => api.get('/admin/chat/courses'),
    [],
    { events: ['chat:monitor', 'chat:deleted'] }
  );

  const meta = useApi(
    () => Promise.all([
      api.get('/admin/trainers'),
      api.get('/admin/users', { role: 'student', limit: 100 }),
      api.get('/admin/courses'),
    ]),
    []
  );

  const thread = useApi(
    () => (view ? api.get(`/admin/chat/conversations/${view._id}/messages`) : Promise.resolve(null)),
    [view?._id],
    { events: ['chat:monitor'] }
  );

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const toggle = (id) => setSel((s) => {
    const n = new Set(s);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });

  const del = async (ids) => {
    if (!(await confirm({
      title: ids.length > 1 ? `Delete ${ids.length} conversations?` : 'Delete this conversation?',
      message: 'All messages and attachments are permanently removed from the database and storage. Active participants are notified immediately.',
      confirmLabel: 'Delete',
    }))) return;

    try {
      if (ids.length > 1) await api.post('/admin/chat/conversations/bulk-delete', { ids });
      else await api.del(`/admin/chat/conversations/${ids[0]}`);
      toast.success('Conversation history deleted');
      setSel(new Set());
      setView(null);
      reload();
      stats.reload();
      trainerPerf.reload();
      courseAct.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const s = stats.data;

  return (
    <>
      <PageHeader
        title="Chat monitoring & analytics"
        subtitle="Live trainer–student communication, course-wise activity, and response times measured from real message timestamps."
        actions={sel.size > 0 && (
          <button className="btn-danger" onClick={() => del([...sel])}>
            <Trash2 className="h-4 w-4" />Delete {sel.size} selected
          </button>
        )}
      />

      {/* Top Analytics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <SolidStatCard
          color="purple"
          icon={MessageSquare}
          label="Active conversations"
          value={s?.conversations ?? '…'}
          hint={`${s?.messages ?? 0} total messages`}
        />
        <SolidStatCard
          color="teal"
          icon={Timer}
          label="Avg trainer response"
          value={humanSeconds(s?.avgTrainerResponseSec)}
          hint={s?.minTrainerResponseSec != null ? `Fastest: ${humanSeconds(s.minTrainerResponseSec)}` : 'No replies yet'}
        />
        <SolidStatCard
          color="coral"
          icon={AlertCircle}
          label="Unanswered doubts"
          value={s?.unansweredConversations ?? '0'}
          hint={`${s?.pendingStudentMessages ?? 0} pending messages`}
        />
        <SolidStatCard
          color="steel"
          icon={Clock}
          label="Avg student response"
          value={humanSeconds(s?.avgStudentResponseSec)}
          hint={s?.lastMessageAt ? `Last active ${timeAgo(s.lastMessageAt)}` : 'No recent activity'}
        />
      </div>

      {/* Filtering Bar */}
      <div className="card p-3.5 mb-5 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 bg-white border border-[#DFECEB] rounded-2xl shadow-xs">
        <SearchInput
          className="lg:col-span-2"
          value={f.q}
          onChange={(v) => { setF((x) => ({ ...x, q: v })); setPage(1); }}
          placeholder="Search participant names or message…"
        />
        <Select value={f.trainer} onChange={set('trainer')}>
          <option value="">All trainers</option>
          {(meta.data?.[0]?.items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </Select>
        <Select value={f.course} onChange={set('course')}>
          <option value="">All courses</option>
          {(meta.data?.[2]?.items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
        </Select>
        <input
          type="date"
          className="input text-[#142B38]"
          value={f.from}
          onChange={set('from')}
          aria-label="From date"
          title="From date filter"
        />
        <input
          type="date"
          className="input text-[#142B38]"
          value={f.to}
          onChange={set('to')}
          aria-label="To date"
          title="To date filter"
        />
      </div>

      {/* Navigation Tabs */}
      <Tabs
        variant="capsule"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'convs', label: 'Conversations', count: data?.total },
          { id: 'trainers', label: 'Trainer Performance' },
          { id: 'courses', label: 'Course Activity' },
        ]}
      />

      {/* Tab 1: Conversations Table */}
      {tab === 'convs' && (
        <SectionCard className="card-accent-purple" bodyClass="overflow-hidden">
          <DataTable
            loading={loading}
            rows={data?.items}
            columns={[
              {
                key: 'c',
                label: '',
                render: (r) => <Check2 checked={sel.has(r._id)} onChange={() => toggle(r._id)} label="" />,
              },
              {
                key: 'p',
                label: 'Participants',
                render: (r) => (
                  <div className="flex items-center gap-3 min-w-[220px]">
                    <div className="flex -space-x-2">
                      <Avatar user={r.trainer} size={32} className="ring-2 ring-white" />
                      <Avatar user={r.student} size={32} className="ring-2 ring-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142B38] truncate">
                        {r.trainer?.name} <span className="text-[#667984] font-normal">→</span> {r.student?.name}
                      </p>
                      <p className="text-xs text-[#078F91] truncate font-medium">
                        {r.course?.title || 'General'}
                      </p>
                    </div>
                  </div>
                ),
              },
              {
                key: 'l',
                label: 'Last message',
                render: (r) => (
                  <div className="max-w-[200px]">
                    <p className="truncate text-sm text-[#142B38]">{r.lastMessage?.text || '—'}</p>
                    <p className="text-xs text-[#667984]">{timeAgo(r.lastMessage?.at)}</p>
                  </div>
                ),
              },
              {
                key: 'st',
                label: 'Status',
                render: (r) => (
                  r.isUnanswered ? (
                    <Badge tone="red">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                      Pending reply ({r.pendingStudentMessages})
                    </Badge>
                  ) : (
                    <Badge tone="green">Answered</Badge>
                  )
                ),
              },
              {
                key: 'a',
                label: 'Avg response',
                render: (r) => (
                  r.avgTrainerResponseSec != null ? (
                    <div>
                      <span className="font-semibold text-[#142B38] text-sm">{humanSeconds(r.avgTrainerResponseSec)}</span>
                      {r.minTrainerResponseSec != null && (
                        <p className="text-[10px] text-[#667984]">Min: {humanSeconds(r.minTrainerResponseSec)}</p>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-[#667984]">—</span>
                  )
                ),
              },
              {
                key: 'm',
                label: 'Messages',
                render: (r) => <span className="font-semibold text-[#667984]">{r.messageCount}</span>,
              },
              {
                key: 'x',
                label: '',
                render: (r) => (
                  <div className="flex items-center gap-1.5 justify-end">
                    <button className="btn-soft btn-sm cursor-pointer" onClick={() => setView(r)}>
                      <Eye className="h-3.5 w-3.5" />View
                    </button>
                    <button className="btn-danger btn-sm !px-2 cursor-pointer" onClick={() => del([r._id])} aria-label="Delete conversation">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ),
              },
            ]}
            empty={<EmptyState variant="chat" title="No conversations found" text="Conversations will appear when trainers and students exchange messages." />}
          />
          {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} label="conversations" />}
        </SectionCard>
      )}

      {/* Tab 2: Trainer Performance Table */}
      {tab === 'trainers' && (
        <SectionCard className="card-accent-teal" bodyClass="overflow-hidden">
          <DataTable
            loading={trainerPerf.loading}
            rows={trainerPerf.data?.items}
            columns={[
              {
                key: 't',
                label: 'Trainer',
                render: (r) => (
                  <div className="flex items-center gap-2.5 min-w-[180px]">
                    <Avatar user={r.trainer} size={36} />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142B38] truncate">{r.trainer?.name}</p>
                      <p className="text-xs text-[#667984] truncate">{r.trainer?.email}</p>
                    </div>
                  </div>
                ),
              },
              {
                key: 'c',
                label: 'Courses',
                render: (r) => (
                  <div className="max-w-[200px]">
                    <p className="text-xs text-[#667984] line-clamp-2">{r.courses.join(', ') || 'No active courses'}</p>
                  </div>
                ),
              },
              {
                key: 'cv',
                label: 'Conversations',
                render: (r) => <span className="font-semibold text-[#142B38]">{r.conversations}</span>,
              },
              {
                key: 'msg',
                label: 'Messages',
                render: (r) => <span className="font-semibold text-[#667984]">{r.messages}</span>,
              },
              {
                key: 'ans',
                label: 'Doubts answered',
                render: (r) => <Badge tone="blue">{r.replies}</Badge>,
              },
              {
                key: 'speed',
                label: 'Avg response time',
                render: (r) => (
                  r.avgResponseSec != null ? (
                    <div>
                      <span className="font-bold text-[#142B38]">{humanSeconds(r.avgResponseSec)}</span>
                      {r.minResponseSec != null && (
                        <p className="text-[10px] text-[#667984]">Fastest: {humanSeconds(r.minResponseSec)}</p>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-[#667984]">No data</span>
                  )
                ),
              },
              {
                key: 'pen',
                label: 'Pending questions',
                render: (r) => (
                  r.unansweredConversations > 0 ? (
                    <Badge tone="red">{r.unansweredConversations} unanswered ({r.pendingMessages} msgs)</Badge>
                  ) : (
                    <Badge tone="green">All clear</Badge>
                  )
                ),
              },
            ]}
            empty={<EmptyState title="No trainer performance data" text="Trainer data will appear once active conversations take place." />}
          />
        </SectionCard>
      )}

      {/* Tab 3: Course Activity Table */}
      {tab === 'courses' && (
        <SectionCard className="card-accent-coral" bodyClass="overflow-hidden">
          <DataTable
            loading={courseAct.loading}
            rows={courseAct.data?.items}
            columns={[
              {
                key: 'cr',
                label: 'Course',
                render: (r) => (
                  <div className="flex items-center gap-2.5 min-w-[200px]">
                    <span className="h-9 w-9 rounded-xl bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 grid place-items-center shrink-0">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142B38] truncate">{r.course?.title}</p>
                      <p className="text-xs text-[#667984] font-mono">{r.course?.code || 'ACTIVE'}</p>
                    </div>
                  </div>
                ),
              },
              {
                key: 'tr',
                label: 'Assigned Trainer',
                render: (r) => <span className="text-[#142B38]">{r.trainer?.name || 'Unassigned'}</span>,
              },
              {
                key: 'cv',
                label: 'Conversations',
                render: (r) => <span className="font-semibold text-[#142B38]">{r.conversations}</span>,
              },
              {
                key: 'msg',
                label: 'Total messages',
                render: (r) => <span className="font-semibold text-[#667984]">{r.messages}</span>,
              },
              {
                key: 'spd',
                label: 'Avg response time',
                render: (r) => (
                  r.avgResponseSec != null ? (
                    <span className="font-semibold text-[#142B38]">{humanSeconds(r.avgResponseSec)}</span>
                  ) : (
                    <span className="text-xs text-[#667984]">—</span>
                  )
                ),
              },
              {
                key: 'un',
                label: 'Pending doubts',
                render: (r) => (
                  r.unansweredConversations > 0 ? (
                    <Badge tone="amber">{r.unansweredConversations} pending ({r.pendingMessages} msgs)</Badge>
                  ) : (
                    <Badge tone="green">Up to date</Badge>
                  )
                ),
              },
            ]}
            empty={<EmptyState title="No course communication activity" text="Course activity will appear as students and trainers communicate." />}
          />
        </SectionCard>
      )}

      {/* Read-Only Conversation Modal */}
      <Modal
        open={Boolean(view)}
        onClose={() => setView(null)}
        size="lg"
        title={view ? `${view.trainer?.name} ↔ ${view.student?.name}` : ''}
        subtitle={view?.course?.title ? `Course: ${view.course.title} · Read-only audit transcript` : 'Read-only audit transcript'}
        footer={(
          <>
            <button className="btn-danger cursor-pointer" onClick={() => del([view._id])}>
              <Trash2 className="h-4 w-4" />Delete conversation
            </button>
            <button className="btn-primary cursor-pointer" onClick={() => setView(null)}>Close</button>
          </>
        )}
      >
        <div className="bg-[#F1FAF9] border border-[#DFECEB] rounded-xl p-4 space-y-2.5 max-h-[50vh] overflow-y-auto scroll-thin">
          {!thread.data ? (
            <p className="text-center text-sm text-[#667984] py-8">Loading conversation history…</p>
          ) : thread.data.messages.length === 0 ? (
            <EmptyState variant="chat" compact title="No messages recorded" />
          ) : (
            thread.data.messages.map((m) => {
              const t = m.senderRole === 'trainer';
              return (
                <div key={m._id} className={`flex ${t ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${t ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white rounded-br-md' : 'bg-white border border-[#DFECEB] text-[#142B38] rounded-bl-md'}`}>
                    <p className={`text-[10px] font-bold mb-0.5 ${t ? 'text-teal-100' : 'text-[#078F91]'}`}>
                      {t ? thread.data.conversation.trainer.name : thread.data.conversation.student.name}
                      {m.isDoubt && ' · doubt question'}
                    </p>
                    {m.attachment?.kind === 'image' && (
                      <img src={mediaUrl(m.attachment.url)} alt="" className="rounded-lg max-h-48 mb-1" />
                    )}
                    {m.attachment?.kind === 'file' && (
                      <a className="flex items-center gap-1.5 underline mb-1" href={mediaUrl(m.attachment.url, '&download=1')}>
                        <FileText className="h-4 w-4" />{m.attachment.name}
                      </a>
                    )}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className={`text-[10px] mt-1 text-right ${t ? 'text-white/70' : 'text-[#667984]'}`}>
                      {fmtDateTime(m.createdAt)}
                      {m.responseSeconds != null && ` · answered in ${humanSeconds(m.responseSeconds)}`}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>
    </>
  );
}
