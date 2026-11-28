import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, Megaphone, Video, ClipboardList, Radio, MessageSquare, FileText, Award, UsersRound, BookOpen } from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { PageHeader, EmptyState, Pagination, PageLoader, ErrorState, Chip, cx } from '../../components/ui.jsx';
import { timeAgo } from '../../utils/format.js';

const ICON = { admin_message: Megaphone, video_published: Video, quiz_published: ClipboardList, quiz_submission: ClipboardList, live_class: Radio, chat: MessageSquare, material: FileText, certificate: Award, assignment: UsersRound, course_assignment: BookOpen, course_update: BookOpen };

export default function NotificationsPage() {
  const nav = useNavigate();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, loading, error, reload } = useApi(() => api.get('/notifications', { page, limit: 15, unread: unread ? 1 : '' }), [page, unread], { events: ['notification:new', 'notification:removed'] });
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const open = async (n) => { if (!n.readAt) { await api.post(`/notifications/${n._id}/read`); reload(); } if (n.link) nav(n.link); };
  return (
    <>
      <PageHeader title="Notifications" subtitle={data ? `${data.unread} unread` : ''} actions={<><Chip active={!unread} onClick={() => { setUnread(false); setPage(1); }}>All</Chip><Chip active={unread} onClick={() => { setUnread(true); setPage(1); }}>Unread</Chip><button className="btn-ghost btn-sm" onClick={async () => { await api.post('/notifications/read-all'); reload(); }}><CheckCheck className="h-4 w-4" />Mark all read</button></>} />
      {loading && !data ? <PageLoader /> : !(data?.items?.length) ? <div className="card"><EmptyState title="No notifications" text="You will see assignments, class schedules and messages here." /></div> : (
        <div className="card card-accent-purple overflow-hidden bg-white border border-[#DFECEB] shadow-xs"><ul className="divide-y divide-[#DFECEB]">{(data?.items || []).map((n) => { const I = ICON[n.type] || Bell; return (
          <li key={n._id} className={cx('flex items-start gap-4 px-5 py-4 transition cursor-pointer', !n.readAt ? 'bg-[#E9F7F6]/60 hover:bg-[#E9F7F6]' : 'hover:bg-[#F1FAF9]')} onClick={() => open(n)}>
            <span className={cx('h-10 w-10 rounded-xl grid place-items-center shrink-0', n.readAt ? 'bg-[#F1FAF9] text-[#667984]' : 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25')}><I className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1"><p className={cx('text-sm', n.readAt ? 'text-[#667984]' : 'font-bold text-[#142B38]')}>{n.title}</p>{n.body && <p className="text-sm text-[#667984] mt-0.5">{n.body}</p>}<p className="text-[11px] text-[#667984]/70 mt-1">{timeAgo(n.createdAt)}{n.sender?.name && ` · from ${n.sender.name}`}</p></div>
            {!n.readAt && <span className="h-2.5 w-2.5 rounded-full bg-[#FF704B] mt-2 shadow-[0_0_8px_rgba(255,112,75,0.6)]" />}
            <button className="text-[#667984] hover:text-rose-500 p-1 transition cursor-pointer" aria-label="Delete notification" onClick={async (e) => { e.stopPropagation(); await api.del(`/notifications/${n._id}`); toast.info('Notification removed'); reload(); }}><Trash2 className="h-4 w-4" /></button>
          </li>); })}</ul><Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} label="notifications" /></div>)}
    </>
  );
}
