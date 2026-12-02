import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Menu as MenuIcon,
  Bell,
  ChevronRight,
  ChevronDown,
  LogOut,
  User as UserIcon,
  Search,
  X,
  BookOpen,
  LayoutGrid,
  Users,
  Sparkles,
  PlayCircle,
} from 'lucide-react';
import logo from '../assets/logo.png';
import { NAV } from './nav.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, Menu, MenuItem, ErrorBoundary, cx, getPortalSubtitle } from '../components/ui.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { api } from '../services/api.js';
import { useSocketEvent } from '../hooks/useApi.js';
import { timeAgo } from '../utils/format.js';

function Sidebar({ cfg, isCollapsed, onToggleCollapse, onNavigate, badges }) {
  const { user } = useAuth();
  const allItems = useMemo(() => cfg.sections.flatMap((sec) => sec.items), [cfg]);

  const currentRole = user?.role || (cfg.base === '/admin' ? 'admin' : cfg.base === '/trainer' ? 'trainer' : 'student');
  const roleTitle = (user?.name && user.name !== 'Super Admin') ? user.name : cfg.label;
  const avatarInitials = (user?.name && user.name !== 'Super Admin')
    ? user.name.slice(0, 2).toUpperCase()
    : (cfg.label ? cfg.label.slice(0, 2).toUpperCase() : 'U');
  const portalSubtitle = getPortalSubtitle(currentRole);

  return (
    <div className="h-full flex flex-col bg-[var(--color-sidebar)] text-[var(--text-primary)] border-r border-[var(--color-border)] relative select-none overflow-hidden transition-colors duration-200">
      {/* Website branding with logo, LearningHub brand name and dynamic portal subtitle */}
      <div
        className={cx(
          'flex items-center border-b border-[var(--color-border)] shrink-0 bg-[var(--color-sidebar)] h-[64px] transition-colors duration-200',
          isCollapsed ? 'justify-center px-2' : 'gap-3 px-4'
        )}
      >
        <img
          src={logo}
          alt="LearningHub"
          className={cx(
            'object-contain shrink-0 transition-all drop-shadow-xs',
            isCollapsed ? 'h-12 w-12' : 'h-11 w-11'
          )}
        />
        {!isCollapsed && (
          <div className="min-w-0 flex flex-col justify-center text-left">
            <span className="font-display font-extrabold text-[16px] sm:text-[17px] leading-tight text-[var(--text-primary)] tracking-tight truncate block">
              LearningHub
            </span>
            <span className="text-[9.5px] sm:text-[10px] font-bold text-[#704181] dark:text-[#C792DF] uppercase tracking-[0.14em] truncate block mt-1">
              {portalSubtitle}
            </span>
          </div>
        )}
      </div>

      {/* Navigation list with teal-to-coral gradient active item matching reference screenshot */}
      <nav className="flex-1 overflow-y-auto scroll-sidebar px-3 py-2 relative z-10" aria-label="Main navigation">
        <ul className="space-y-1 pb-2">
          {allItems.map(({ to, label, icon: Icon, end, badge }) => (
            <li key={to} className="relative">
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                title={isCollapsed ? label : undefined}
                className={({ isActive }) =>
                  cx(
                    'group relative flex items-center transition-all duration-150 cursor-pointer select-none',
                    isCollapsed
                      ? 'h-[42px] w-[42px] rounded-xl justify-center mx-auto'
                      : 'h-[42px] px-3.5 gap-3.5 rounded-xl',
                    isActive
                      ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white font-bold shadow-[0_4px_16px_rgba(7,143,145,0.3)]'
                      : 'text-[#142B38] hover:text-[#078F91] hover:bg-[#D9EFEF]/60 font-semibold'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="w-6 h-6 flex items-center justify-center shrink-0">
                      <Icon
                        strokeWidth={2}
                        className={cx(
                          'h-[22px] w-[22px] transition-colors shrink-0',
                          isActive ? 'text-white' : 'text-[#142B38] group-hover:text-[#078F91]'
                        )}
                      />
                    </span>
                    {!isCollapsed && (
                      <span className="truncate flex-1 text-[13.5px] font-semibold tracking-tight leading-none">
                        {label}
                      </span>
                    )}
                    {badge && badges[badge] > 0 && (
                      <span
                        className={cx(
                          'min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold grid place-items-center tracking-tight text-white bg-[#FF704B]',
                          isCollapsed && 'absolute top-0.5 right-0.5'
                        )}
                      >
                        {badges[badge] > 99 ? '99+' : badges[badge]}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* User profile section at bottom matching reference screenshot */}
      <div
        className={cx(
          'relative z-10 shrink-0 bg-[#E6F5F4] select-none border-t border-[#DFECEB]',
          isCollapsed ? 'p-2.5 flex justify-center' : 'px-3.5 py-3'
        )}
      >
        <Link
          to={`${cfg.base}/profile`}
          onClick={onNavigate}
          className={cx(
            'group flex items-center gap-3 rounded-xl transition-all duration-150 hover:bg-[#D9EFEF]/70 p-1.5',
            isCollapsed && 'justify-center p-1'
          )}
          title="My profile"
        >
          <span
            className="h-[34px] w-[34px] rounded-full bg-[#078F91] text-white text-[12px] font-bold grid place-items-center shrink-0 shadow-xs ring-1 ring-white select-none"
            aria-label={roleTitle}
          >
            {avatarInitials}
          </span>
          {!isCollapsed && (
            <div className="min-w-0 flex-1 flex items-center justify-between">
              <div className="min-w-0 flex flex-col justify-center">
                <span className="font-bold text-[13px] text-[#142B38] truncate leading-tight group-hover:text-[#078F91] transition-colors">
                  {roleTitle}
                </span>
                <span className="text-[11px] text-[#667984] truncate leading-tight mt-0.5">
                  {cfg.label}
                </span>
              </div>
              <ChevronDown className="h-4 w-4 text-[#667984] group-hover:text-[#078F91] shrink-0 transition-colors ml-2" />
            </div>
          )}
        </Link>
      </div>
    </div>
  );
}

function NotificationBell({ base }) {
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const toast = useToast();
  const load = () =>
    api
      .get('/notifications', { limit: 6 }, { silent: true })
      .then((r) => {
        setItems(r.items);
        setUnread(r.unread);
      })
      .catch(() => {});
  useEffect(() => {
    load();
  }, []);
  useSocketEvent('notification:new', (n) => {
    setItems((l) => [n, ...l].slice(0, 6));
    setUnread((u) => u + 1);
    toast.info(n.body || '', n.title);
  });
  useSocketEvent('notification:removed', () => load());
  const nav = useNavigate();
  return (
    <Menu
      width="w-[340px] max-w-[92vw]"
      trigger={() => (
        <button
          className="relative h-9 w-9 grid place-items-center rounded-xl text-[#142B38] hover:text-[#078F91] hover:bg-[#E6F5F4] transition cursor-pointer"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#FF704B] ring-2 ring-[#F1FAF9]" />
          )}
        </button>
      )}
    >
      <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-[#DFECEB]">
        <p className="font-bold text-sm text-[#142B38]">Notifications</p>
        {unread > 0 && (
          <button
            className="text-xs font-semibold text-[#078F91] hover:underline cursor-pointer"
            onClick={async (e) => {
              e.stopPropagation();
              await api.post('/notifications/read-all');
              load();
            }}
          >
            Mark all read
          </button>
        )}
      </div>
      <div className="max-h-80 overflow-y-auto scroll-thin">
        {items.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-[#667984]">You are all caught up</p>
        ) : (
          items.map((n) => (
            <button
              key={n._id}
              onClick={async () => {
                if (!n.readAt) await api.post(`/notifications/${n._id}/read`);
                load();
                if (n.link) nav(n.link);
              }}
              className={cx(
                'w-full text-left px-3.5 py-2.5 rounded-lg hover:bg-[#E9F7F6]/60 flex gap-2.5 transition cursor-pointer',
                !n.readAt && 'bg-[#E9F7F6]/70'
              )}
            >
              <span className={cx('mt-1.5 h-2 w-2 rounded-full shrink-0', n.readAt ? 'bg-transparent' : 'bg-[#078F91]')} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#142B38] truncate">{n.title}</span>
                {n.body && <span className="block text-xs text-[#667984] line-clamp-2">{n.body}</span>}
                <span className="block text-[11px] text-[#667984]/70 mt-0.5">{timeAgo(n.createdAt)}</span>
              </span>
            </button>
          ))
        )}
      </div>
      <Link
        to={`${base}/notifications`}
        className="block text-center text-xs font-semibold text-[#078F91] py-2.5 border-t border-[#DFECEB] hover:underline"
      >
        View all notifications
      </Link>
    </Menu>
  );
}

export default function PortalLayout({ role, customCfg, outletContext }) {
  const cfg = customCfg || NAV[role];
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  // Desktop sidebar collapsed state (icons-only by default; expands when clicked)
  const [collapsed, setCollapsed] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [jump, setJump] = useState('');
  const [chatUnread, setChatUnread] = useState(0);

  useEffect(() => {
    setMobile(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    if (!mobile) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [mobile]);
  useEffect(() => {
    document.title = `${titleFor(cfg, loc.pathname)} · ${cfg.label} · LearningHub`;
  }, [loc.pathname, cfg]);

  const refreshChat = () => {
    if (role !== 'admin' && role !== 'SPECIAL_UPLOAD_TRAINER') {
      api
        .get('/chat/conversations', null, { silent: true })
        .then((r) => setChatUnread(r.totalUnread))
        .catch(() => {});
    }
  };
  useEffect(refreshChat, [role]); // eslint-disable-line react-hooks/exhaustive-deps
  useSocketEvent('chat:message', refreshChat);
  useSocketEvent('chat:read', refreshChat);
  useSocketEvent('chat:deleted', refreshChat);

  const flat = useMemo(() => cfg.sections.flatMap((s) => s.items), [cfg]);
  const matches = jump ? flat.filter((i) => i.label.toLowerCase().includes(jump.toLowerCase())).slice(0, 6) : [];
  const crumbs = buildCrumbs(cfg, loc.pathname);

  const currentRole = user?.role || role;
  const portalSubtitle = getPortalSubtitle(currentRole);
  const roleTitle = (user?.name && user.name !== 'Super Admin') ? user.name : cfg.label;
  const avatarInitials = (user?.name && user.name !== 'Super Admin')
    ? user.name.slice(0, 2).toUpperCase()
    : (cfg.label ? cfg.label.slice(0, 2).toUpperCase() : 'U');

  // Bottom navigation items matching Image 2
  const bottomItems = useMemo(() => {
    if (role === 'admin') {
      return [
        { to: '/admin', label: 'Dashboard', icon: LayoutGrid, end: true },
        { to: '/admin/accounts', label: 'Accounts', icon: Users },
        { to: '/admin/courses', label: 'Courses', icon: BookOpen },
        { isAction: true, label: 'More', icon: Sparkles, onClick: () => setMobile(true) },
      ];
    }
    if (role === 'trainer') {
      return [
        { to: '/trainer', label: 'Dashboard', icon: LayoutGrid, end: true },
        { to: '/trainer/students', label: 'Students', icon: Users },
        { to: '/trainer/courses', label: 'Courses', icon: BookOpen },
        { isAction: true, label: 'More', icon: Sparkles, onClick: () => setMobile(true) },
      ];
    }
    if (role === 'SPECIAL_UPLOAD_TRAINER') {
      return [
        { to: '/special-upload/dashboard', label: 'Dashboard', icon: LayoutGrid, end: true },
        { isAction: true, label: 'Courses (13)', icon: BookOpen, onClick: () => setMobile(true) },
      ];
    }
    return [
      { to: '/student', label: 'Dashboard', icon: LayoutGrid, end: true },
      { to: '/student/courses', label: 'Courses', icon: BookOpen },
      { to: '/student/videos', label: 'Videos', icon: PlayCircle },
      { isAction: true, label: 'More', icon: Sparkles, onClick: () => setMobile(true) },
    ];
  }, [role]);

  return (
    <div className="min-h-[100dvh] flex w-full min-w-0 bg-[#F1FAF9] text-[#142B38]">
      {/* Desktop Sidebar (72px icons-only by default, expands to 260px on hover without hiding content) */}
      <aside
        onMouseEnter={() => setCollapsed(false)}
        onMouseLeave={() => setCollapsed(true)}
        className={cx(
          'hidden lg:block fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-in-out bg-[var(--color-sidebar)] border-r border-[var(--color-border)] shadow-sm select-none',
          collapsed ? 'w-[72px]' : 'w-[260px]'
        )}
      >
        <Sidebar
          cfg={cfg}
          isCollapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          badges={{ chat: chatUnread }}
        />
      </aside>

      {/* Mobile Drawer (Slide-out navigation drawer matching Image 2) */}
      {mobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-fadeIn"
            onClick={() => setMobile(false)}
          />
          <div className="relative w-[280px] max-w-[calc(100vw-52px)] shadow-2xl animate-slideIn h-full">
            <Sidebar
              cfg={cfg}
              isCollapsed={false}
              onToggleCollapse={() => setMobile(false)}
              badges={{ chat: chatUnread }}
              onNavigate={() => setMobile(false)}
            />
            <button
              className="absolute top-3.5 -right-10 h-9 w-9 grid place-items-center rounded-full bg-white text-[#142B38] shadow-lg border border-[#DFECEB] cursor-pointer"
              onClick={() => setMobile(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={cx(
          'flex-1 min-w-0 transition-[padding] duration-200 ease-in-out flex flex-col bg-[var(--color-bg)]',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[260px]'
        )}
      >
        {/* Top Header Bar: matches Desktop reference screenshot and Mobile Image 2 */}
        <header className="sticky top-0 z-20 h-[58px] bg-[#F1FAF9] border-b border-[#DFECEB] flex items-center justify-between gap-3 px-4 sm:px-6 shadow-xs">
          {/* Mobile Header Left & Brand (matches Image 2) */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden h-9 w-9 grid place-items-center rounded-xl bg-white border border-[#DFECEB] text-[#142B38] hover:bg-[#E6F5F4] transition cursor-pointer"
              onClick={() => setMobile(true)}
              aria-label="Open menu"
            >
              <MenuIcon className="h-5 w-5" />
            </button>

            {/* Mobile Branding (Image 2 style: logo + LearningHub + Purple Portal Subtitle) */}
            <div className="flex lg:hidden items-center gap-2.5 min-w-0">
              <img src={logo} alt="LearningHub" className="h-8 w-8 object-contain shrink-0 drop-shadow-xs" />
              <div className="min-w-0 flex flex-col justify-center text-left">
                <span className="font-display font-extrabold text-[15px] leading-tight text-[#142B38] tracking-tight truncate block">
                  LearningHub
                </span>
                <span className="text-[9px] font-bold text-[#704181] uppercase tracking-[0.14em] truncate block mt-0.5">
                  {portalSubtitle}
                </span>
              </div>
            </div>

            {/* Desktop Sidebar Toggle & Breadcrumb (matches reference screenshot) */}
            <button
              className="hidden lg:grid h-8 w-8 place-items-center rounded-lg text-[#142B38] hover:bg-[#E6F5F4] transition cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((c) => !c);
              }}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <LayoutGrid className="h-[18px] w-[18px] text-[#142B38]" />
            </button>

            <nav aria-label="Breadcrumb" className="hidden lg:flex min-w-0 items-center gap-2 text-sm">
              <ol className="flex items-center gap-2 text-sm">
                {crumbs.map((c, i) => (
                  <li key={`${c.to}-${i}`} className="flex items-center gap-2 min-w-0">
                    {i > 0 && <span className="text-[#667984] text-xs font-semibold">&gt;</span>}
                    {i === crumbs.length - 1 ? (
                      <span className="font-bold text-[#142B38] text-sm truncate">{c.label}</span>
                    ) : (
                      <Link
                        to={c.to}
                        className="text-[#667984] hover:text-[#078F91] truncate font-medium text-sm transition-colors"
                      >
                        {c.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          </div>

          {/* Header Right Actions */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Search Box: Desktop Jump to page... with rounded pill matching reference screenshot */}
            <div className="relative hidden md:block w-52 sm:w-64">
              <Search className="h-3.5 w-3.5 text-[#667984] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={jump}
                onChange={(e) => setJump(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matches[0]) {
                    nav(matches[0].to);
                    setJump('');
                  }
                }}
                placeholder="Jump to page…"
                aria-label="Jump to page"
                className="w-full rounded-xl bg-white border border-[#DFECEB] pl-8 pr-3 py-1.5 text-xs text-[#142B38] placeholder:text-[#667984] focus:border-[#078F91] focus:ring-1 focus:ring-[#078F91]/20 focus:outline-none transition-all shadow-xs"
              />
              {matches.length > 0 && (
                <div className="absolute mt-2 w-full card card-accent-none shadow-pop p-1.5 animate-pop z-50 bg-white border border-[#DFECEB]">
                  {matches.map((m) => (
                    <button
                      key={m.to}
                      onClick={() => {
                        nav(m.to);
                        setJump('');
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs hover:bg-[#E6F5F4] text-left font-semibold text-[#142B38]"
                    >
                      <m.icon className="h-3.5 w-3.5 text-[#078F91]" />
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Theme Toggle (Light / Dark / System) */}
            <ThemeToggle />

            {/* Notification Bell */}
            <NotificationBell base={cfg.base} />

            {/* User Profile and Dropdown Menu */}
            <Menu
              trigger={() => (
                <button
                  className="flex items-center gap-2 rounded-xl p-1 pr-1.5 sm:pr-2 hover:bg-[#E6F5F4] transition cursor-pointer"
                  aria-label="Account menu"
                >
                  <span
                    className="h-[32px] w-[32px] rounded-full bg-[#078F91] text-white text-[12px] font-bold grid place-items-center shrink-0 ring-1 ring-white select-none shadow-xs"
                  >
                    {avatarInitials}
                  </span>
                  <span className="hidden sm:block text-left leading-none">
                    <span className="block text-xs font-bold text-[#142B38] max-w-[100px] sm:max-w-[130px] truncate">
                      {user.name === 'Super Admin' ? 'Admin' : user.name}
                    </span>
                    <span className="block text-[10px] text-[#667984] mt-0.5 font-medium truncate">
                      {cfg.label}
                    </span>
                  </span>
                </button>
              )}
            >
              <div className="px-3.5 py-2.5 border-b border-[#DFECEB] mb-1">
                <p className="text-sm font-bold text-[#142B38] truncate">{user.name}</p>
                <p className="text-xs text-[#667984] truncate">{user.email}</p>
              </div>
              <MenuItem icon={UserIcon} onClick={() => nav(`${cfg.base}/profile`)}>
                My profile
              </MenuItem>
              <MenuItem icon={Bell} onClick={() => nav(`${cfg.base}/notifications`)}>
                Notifications
              </MenuItem>
              <MenuItem icon={LogOut} danger onClick={async () => { await logout(); nav('/login', { replace: true }); }}>
                Sign out
              </MenuItem>
            </Menu>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className="flex-1 w-full min-w-0 px-4 sm:px-6 lg:px-7 pt-4 sm:pt-5 pb-24 lg:pb-8 max-w-[1600px] mx-auto animate-fadeUp"
          key={loc.pathname.split('/').slice(0, 4).join('/')}
        >
          <ErrorBoundary>
            <Outlet context={outletContext} />
          </ErrorBoundary>
        </main>

        {/* Mobile Fixed Bottom Navigation Bar */}
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--color-card)]/95 backdrop-blur-md border-t border-[var(--color-border)] h-[64px] flex items-center justify-around px-2 select-none shadow-[0_-4px_20px_rgba(16,61,75,0.08)]"
          aria-label="Mobile navigation"
        >
          {bottomItems.map((item, idx) => {
            const Icon = item.icon;
            if (item.isAction) {
              return (
                <button
                  key={`action-${idx}`}
                  type="button"
                  onClick={item.onClick}
                  className="flex flex-col items-center justify-center gap-1 flex-1 py-1 text-[#667984] hover:text-[#078F91] transition cursor-pointer"
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[11px] font-semibold leading-none">{item.label}</span>
                </button>
              );
            }
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'flex flex-col items-center justify-center gap-1 flex-1 py-1 transition cursor-pointer relative',
                    isActive
                      ? 'text-[#078F91] font-bold'
                      : 'text-[#667984] hover:text-[#078F91] font-medium'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute -top-1.5 w-8 h-1 rounded-full bg-gradient-to-r from-[#078F91] to-[#FF704B]" />
                    )}
                    <Icon className={cx('h-5 w-5', isActive && 'text-[#078F91] drop-shadow-xs')} />
                    <span className="text-[11px] leading-none">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

const EXTRA = { profile: 'My Profile', notifications: 'Notifications', trainers: 'Trainers', students: 'My Students' };
function titleFor(cfg, path) {
  const flat = cfg.sections.flatMap((s) => s.items);
  const hit = [...flat].sort((a, b) => b.to.length - a.to.length).find((i) => (i.end ? path === i.to : path.startsWith(i.to)));
  return hit?.label || EXTRA[path.split('/')[2]] || cfg.label;
}
function buildCrumbs(cfg, path) {
  const crumbs = [{ label: cfg.label, to: cfg.base }];
  const seg = path.replace(cfg.base, '').split('/').filter(Boolean);
  if (!seg.length) return [{ label: 'Dashboard', to: cfg.base }].length ? [crumbs[0], { label: 'Dashboard', to: cfg.base }] : crumbs;
  const flat = cfg.sections.flatMap((s) => s.items);
  const top = flat.find((i) => i.to === `${cfg.base}/${seg[0]}`);
  crumbs.push({ label: top?.label || EXTRA[seg[0]] || seg[0], to: `${cfg.base}/${seg[0]}` });
  if (seg.length > 1) crumbs.push({ label: 'Details', to: path });
  return crumbs;
}
