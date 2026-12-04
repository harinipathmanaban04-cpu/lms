import { useEffect, useRef, useState, createContext, useContext, useCallback, Component } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, ChevronLeft, ChevronRight, Loader2, AlertTriangle, Check, Users, Sparkles } from 'lucide-react';
import { initials, cap } from '../utils/format.js';
import { assetUrl } from '../services/api.js';
import { LearningHubLogo, LearningHubIcon, LearnHubLogo, LearnHubIcon, getPortalSubtitle } from './Logo.jsx';

export { LearningHubLogo, LearningHubIcon, LearnHubLogo, LearnHubIcon, getPortalSubtitle };

export const cx = (...a) => a.filter(Boolean).join(' ');

const AVATAR_PALETTES = [
  'from-[#078F91] via-[#087B80] to-[#103D4B]', // Signature Primary Teal (Reference SA)
  'from-[#FF704B] via-[#F15B35] to-[#D4401B]', // Coral Orange
  'from-[#704181] via-[#5C2B87] to-[#48216A]', // Purple
  'from-[#16B5AA] via-[#078F91] to-[#087B80]', // Turquoise
  'from-[#103D4B] via-[#0D474A] to-[#142B38]', // Deep Navy
  'from-[#087B80] via-[#16B5AA] to-[#52BAB5]', // Soft Cyan Teal
];

export function getAvatarGradient(name = '') {
  if (!name || name.length <= 2) return AVATAR_PALETTES[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
  }
  return AVATAR_PALETTES[Math.abs(h) % AVATAR_PALETTES.length];
}

export function Avatar({ user, name, src, size = 36, tone, className = '' }) {
  const n = name || user?.name || '';
  const img = src ?? user?.avatar;
  const gradient = tone === 'teal'
    ? 'from-[#078F91] via-[#087B80] to-[#103D4B]'
    : tone === 'coral'
    ? 'from-[#FF704B] via-[#F15B35] to-[#D4401B]'
    : tone === 'purple'
    ? 'from-[#704181] via-[#5C2B87] to-[#48216A]'
    : tone === 'navy'
    ? 'from-[#103D4B] via-[#0D474A] to-[#142B38]'
    : getAvatarGradient(n);
  return img ? (
    <img
      src={assetUrl(img)}
      alt={n}
      style={{ width: size, height: size }}
      className={cx('rounded-full object-cover bg-[#E6F5F4] shrink-0 ring-1 ring-black/5', className)}
    />
  ) : (
    <span
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38) }}
      className={cx(
        'rounded-full bg-gradient-to-br text-white font-bold grid place-items-center shrink-0 shadow-xs ring-1 ring-white/30 select-none',
        gradient,
        className
      )}
      aria-label={n}
    >
      {initials(n)}
    </span>
  );
}

export function AvatarStack({ users = [], size = 28, max = 3, className = '' }) {
  const sample = users.slice(0, max);
  const remaining = Math.max(0, users.length - max);
  return (
    <div className={cx('flex items-center -space-x-2 select-none', className)}>
      {sample.length > 0 ? (
        sample.map((u, i) => (
          <Avatar
            key={u._id || u.name || i}
            user={u}
            name={u.name}
            size={size}
            className="ring-2 ring-white shadow-xs"
          />
        ))
      ) : (
        <>
          <span style={{ width: size, height: size }} className="rounded-full bg-white/40 ring-2 ring-white text-[#142B38] text-[10px] font-bold grid place-items-center">1</span>
          <span style={{ width: size, height: size }} className="rounded-full bg-white/60 ring-2 ring-white text-[#142B38] text-[10px] font-bold grid place-items-center">2</span>
          <span style={{ width: size, height: size }} className="rounded-full bg-white/80 ring-2 ring-white text-[#142B38] text-[10px] font-bold grid place-items-center">3</span>
        </>
      )}
      {remaining > 0 && (
        <span
          style={{ width: size, height: size }}
          className="rounded-full bg-white/80 text-[#142B38] text-[10px] font-bold grid place-items-center ring-2 ring-white shadow-xs"
        >
          +{remaining}
        </span>
      )}
    </div>
  );
}

const TONES = {
  brand: 'bg-[#E6F5F4] text-[#078F91] ring-[#078F91]/25 dark:bg-[#19B3B6]/15 dark:text-[#5CE0DF] dark:ring-[#19B3B6]/35',
  teal: 'bg-[#E6F5F4] text-[#078F91] ring-[#078F91]/25 dark:bg-[#19B3B6]/15 dark:text-[#5CE0DF] dark:ring-[#19B3B6]/35',
  aqua: 'bg-[#E6F5F4] text-[#16B5AA] ring-[#16B5AA]/25 dark:bg-[#28C7BD]/15 dark:text-[#6EE7DF] dark:ring-[#28C7BD]/35',
  turquoise: 'bg-[#E6F5F4] text-[#16B5AA] ring-[#16B5AA]/25 dark:bg-[#28C7BD]/15 dark:text-[#6EE7DF] dark:ring-[#28C7BD]/35',
  coral: 'bg-[#FFF5F2] text-[#FF704B] ring-[#FF704B]/25 dark:bg-[#FF704B]/15 dark:text-[#FF9E84] dark:ring-[#FF704B]/35',
  orange: 'bg-[#FFF5F2] text-[#F15B35] ring-[#F15B35]/25 dark:bg-[#F15B35]/15 dark:text-[#FF9E84] dark:ring-[#F15B35]/35',
  purple: 'bg-[#F6EEFA] text-[#704181] ring-[#704181]/25 dark:bg-[#A368B8]/20 dark:text-[#D9AEE8] dark:ring-[#A368B8]/35',
  navy: 'bg-[#EBF3F5] text-[#103D4B] ring-[#103D4B]/25 dark:bg-[#23485E]/50 dark:text-[#B8D7E8] dark:ring-[#3A6D8C]/40',
  steel: 'bg-[#EBF3F5] text-[#103D4B] ring-[#103D4B]/25 dark:bg-[#23485E]/50 dark:text-[#B8D7E8] dark:ring-[#3A6D8C]/40',
  slate: 'bg-[#F1FAF9] text-[#667984] ring-[#DFECEB] dark:bg-[#192B3E] dark:text-[#9AB0C4] dark:ring-[#2A4159]',
  green: 'bg-[#E6F8F2] text-[#10B981] ring-[#10B981]/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/35',
  blue: 'bg-[#E6F5F4] text-[#078F91] ring-[#078F91]/25 dark:bg-[#19B3B6]/15 dark:text-[#5CE0DF] dark:ring-[#19B3B6]/35',
  royal: 'bg-[#E6F5F4] text-[#087B80] ring-[#087B80]/25 dark:bg-[#19B3B6]/15 dark:text-[#5CE0DF] dark:ring-[#19B3B6]/35',
  deep: 'bg-[#EBF3F5] text-[#103D4B] ring-[#103D4B]/25 dark:bg-[#23485E]/50 dark:text-[#B8D7E8] dark:ring-[#3A6D8C]/40',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/35',
  red: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/35',
};

export const Badge = ({ tone = 'slate', children, className = '' }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap', TONES[tone] || TONES.slate, className)}>
    {children}
  </span>
);

const STATUS_TONE = {
  active: 'teal',
  inactive: 'slate',
  published: 'teal',
  draft: 'slate',
  scheduled: 'teal',
  live: 'green',
  completed: 'green',
  cancelled: 'slate',
  present: 'green',
  partial: 'amber',
  absent: 'red',
  passed: 'green',
  failed: 'red',
  ready: 'green',
  generating: 'teal',
  failed_gen: 'red',
  issued: 'teal',
  revoked: 'red',
  in_progress: 'purple',
  not_started: 'slate',
  available: 'teal',
  locked: 'slate',
  retry: 'amber',
  watch_video: 'amber',
  upcoming: 'teal',
  closed: 'slate',
  evaluated: 'teal',
  submitted: 'green',
  to_do: 'teal',
  overdue: 'red',
  resubmission_required: 'amber',
  resubmission_requested: 'amber',
  UPLOADING: 'blue',
  UPLOADED: 'teal',
  AWAITING_TRAINER_REVIEW: 'amber',
  TRAINER_REVIEWED: 'teal',
  QUIZ_ADDED: 'purple',
  READY_TO_PUBLISH: 'blue',
  PUBLISHED_TO_STUDENTS: 'green',
  UPLOAD_FAILED: 'red',
  PROCESSING_FAILED: 'red',
  REJECTED_BY_TRAINER: 'red',
  AWAITING_TRAINER_ASSIGNMENT: 'amber',
  DRAFT: 'slate',
};

export const StatusBadge = ({ status, label }) => (
  <Badge tone={STATUS_TONE[status] || 'slate'}>
    {status === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />}
    {label || cap(status?.replace(/_/g, ' '))}
  </Badge>
);

export const Spinner = ({ className = 'h-5 w-5' }) => <Loader2 className={cx('animate-spin text-[#078F91]', className)} />;
export const PageLoader = ({ label = 'Loading…' }) => (
  <div className="grid place-items-center py-24 gap-3 text-[#667984] text-sm">
    <Spinner className="h-7 w-7 text-[#078F91]" />
    {label}
  </div>
);
export const Skeleton = ({ className = '' }) => <div className={cx('animate-pulse rounded-xl bg-[#E6F5F4]/70', className)} />;

export function ErrorState({ message, onRetry }) {
  return (
    <div className="card p-10 text-center">
      <AlertTriangle className="h-9 w-9 text-rose-500 mx-auto" />
      <p className="mt-3 font-semibold text-[#142B38]">Something went wrong</p>
      <p className="text-sm text-[#667984] mt-1">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-soft mt-4">
          Try again
        </button>
      )}
    </div>
  );
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 max-w-2xl mx-auto my-8">
          <ErrorState
            message={this.state.error?.message || 'An unexpected error occurred.'}
            onRetry={() => {
              this.setState({ hasError: false, error: null });
              if (this.props.onRetry) {
                this.props.onRetry();
              } else {
                window.location.reload();
              }
            }}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export function EmptyState({ title, text, action, compact, variant = 'default' }) {
  if (variant === 'chat') {
    return (
      <div className={cx('text-center px-4', compact ? 'py-8' : 'py-12 sm:py-16')}>
        <div
          className={cx(
            'mx-auto rounded-full bg-[#E3F1EE] flex items-center justify-center',
            compact ? 'h-14 w-14' : 'h-16 w-16 sm:h-[72px] sm:w-[72px]'
          )}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 36 36"
            className={cx(compact ? 'h-7 w-7' : 'h-8 w-8 sm:h-9 sm:w-9')}
            fill="none"
          >
            <path
              d="M8.5 8.5h19A3.5 3.5 0 0 1 31 12v11.5A3.5 3.5 0 0 1 27.5 27h-6.4l-3.1 3.1-3.1-3.1H8.5A3.5 3.5 0 0 1 5 23.5V12a3.5 3.5 0 0 1 3.5-3.5Z"
              stroke="#4B5E61"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12.5" cy="17.75" r="1.65" fill="#139A94" />
            <circle cx="18" cy="17.75" r="1.65" fill="#139A94" />
            <circle cx="23.5" cy="17.75" r="1.65" fill="#139A94" />
          </svg>
        </div>
        <p className="mt-4 text-base sm:text-[17px] font-bold text-[#142B38] tracking-tight">{title}</p>
        {text && <p className="text-xs sm:text-sm text-[#667984] mt-1 max-w-sm mx-auto leading-relaxed">{text}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    );
  }

  return (
    <div className={cx('text-center', compact ? 'py-8' : 'py-14')}>
      <svg viewBox="0 0 120 90" className={cx('mx-auto opacity-80', compact ? 'h-16' : 'h-24')} aria-hidden="true">
        <ellipse cx="60" cy="80" rx="42" ry="6" style={{ fill: 'var(--color-border)' }} />
        <rect x="24" y="22" width="72" height="50" rx="9" style={{ fill: 'var(--color-card)', stroke: 'var(--color-border)' }} strokeWidth="2" />
        <rect x="32" y="32" width="38" height="6" rx="3" fill="#078F91" />
        <rect x="32" y="44" width="56" height="5" rx="2.5" fill="#16B5AA" />
        <rect x="32" y="54" width="44" height="5" rx="2.5" fill="#FF704B" />
        <circle cx="94" cy="26" r="11" fill="#078F91" />
        <path d="M89 26l4 4 7-8" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p className="mt-3 font-semibold text-[#142B38]">{title}</p>
      {text && <p className="text-sm text-[#667984] mt-1 max-w-sm mx-auto">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#142B38] tracking-tight leading-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#667984] mt-1 leading-normal">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 max-w-full shrink-0">{actions}</div>}
    </div>
  );
}

/** Solid colored stat cards (Row 1 matching exact reference screenshot) */
export function SolidStatCard({ color = 'purple', value, label, avatars = [], icon: Icon, hint, className = '' }) {
  const styles = {
    purple: 'bg-gradient-to-r from-[#704181] to-[#087B80] text-white', // 1. Purple to Deep Teal
    teal: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA] text-white', // 2. Teal to Turquoise
    aqua: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA] text-white',
    coral: 'bg-gradient-to-r from-[#FF704B] to-[#F15B35] text-white', // 3. Coral to Orange
    orange: 'bg-gradient-to-r from-[#FF704B] to-[#F15B35] text-white',
    navy: 'bg-gradient-to-r from-[#103D4B] to-[#0A2B35] text-white', // 4. Deep Navy to Dark Teal
    steel: 'bg-gradient-to-r from-[#103D4B] to-[#0A2B35] text-white',
    blue: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA] text-white',
    deep: 'bg-gradient-to-r from-[#103D4B] to-[#0A2B35] text-white',
  }[color] || 'bg-gradient-to-r from-[#704181] to-[#087B80] text-white';

  return (
    <div
      className={cx(
        'rounded-[18px] p-4 flex flex-col justify-between shadow-[0_4px_16px_rgba(16,61,75,0.12)] min-h-[84px] sm:min-h-[92px] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_25px_rgba(16,61,75,0.18)] relative overflow-hidden',
        styles,
        className
      )}
    >
      {/* Concentric circular watermark ring decoration matching reference */}
      <div className="absolute -top-6 -right-6 w-32 h-32 pointer-events-none opacity-20 select-none">
        <div className="absolute inset-0 rounded-full border border-white" />
        <div className="absolute inset-3 rounded-full border border-white" />
        <div className="absolute inset-6 rounded-full border border-white" />
      </div>

      <div className="flex items-start justify-between gap-3 relative z-10">
        <span className="text-[26px] sm:text-[28px] font-extrabold tracking-tight tabular-nums leading-none drop-shadow-sm">
          {value}
        </span>
        {avatars?.length > 0 ? (
          <AvatarStack users={avatars} size={28} max={3} />
        ) : (
          <span className="h-8 w-8 rounded-full border border-white/40 bg-white/10 backdrop-blur-xs grid place-items-center shrink-0 shadow-xs">
            {Icon ? <Icon className="h-4 w-4 text-white" /> : <Sparkles className="h-4 w-4 text-white" />}
          </span>
        )}
      </div>
      <div className="mt-2.5 relative z-10">
        <p className="text-[12.5px] sm:text-[13px] font-semibold text-white/95 truncate leading-tight">{label}</p>
        {hint && <p className="text-[10.5px] text-white/80 truncate mt-0.5">{hint}</p>}
      </div>
    </div>
  );
}

/** White surface stat cards with colored left border accent matching reference */
export const ACCENT_PALETTE = ['teal', 'turquoise', 'coral', 'purple', 'teal', 'coral', 'navy', 'purple'];

export function getAccentByIndex(index) {
  if (typeof index !== 'number' || isNaN(index)) return 'teal';
  return ACCENT_PALETTE[Math.abs(index) % ACCENT_PALETTE.length];
}

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'teal',
  indicatorColor,
  badge,
  extra,
  className = '',
}) {
  const iconTones = {
    teal: 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/20',
    aqua: 'bg-[#E6F5F4] text-[#16B5AA] border border-[#16B5AA]/20',
    turquoise: 'bg-[#E6F5F4] text-[#16B5AA] border border-[#16B5AA]/20',
    coral: 'bg-[#FFF0ED] text-[#FF704B] border border-[#FF704B]/20',
    orange: 'bg-[#FFF0ED] text-[#FF704B] border border-[#FF704B]/20',
    purple: 'bg-[#F6EEFA] text-[#704181] border border-[#704181]/20',
    navy: 'bg-[#EBF3F5] text-[#103D4B] border border-[#103D4B]/20',
    steel: 'bg-[#EBF3F5] text-[#103D4B] border border-[#103D4B]/20',
    blue: 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/20',
    brand: 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/20',
    deep: 'bg-[#EBF3F5] text-[#103D4B] border border-[#103D4B]/20',
    green: 'bg-[#E6F8F2] text-[#16B5AA] border border-[#16B5AA]/20',
    amber: 'bg-amber-50 text-amber-600 border border-amber-200',
    red: 'bg-rose-50 text-rose-600 border border-rose-200',
    slate: 'bg-[#F1FAF9] text-[#667984] border border-[#DFECEB]',
  }[tone] || 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/20';

  const indicatorMap = {
    teal: 'bg-[#078F91]',
    aqua: 'bg-[#16B5AA]',
    turquoise: 'bg-[#16B5AA]',
    coral: 'bg-[#FF704B]',
    orange: 'bg-[#FF704B]',
    purple: 'bg-[#704181]',
    navy: 'bg-[#103D4B]',
    steel: 'bg-[#103D4B]',
    blue: 'bg-[#078F91]',
    brand: 'bg-[#078F91]',
    deep: 'bg-[#103D4B]',
    green: 'bg-[#16B5AA]',
    amber: 'bg-amber-400',
    red: 'bg-[#EF4444]',
    slate: 'bg-[#667984]',
  };

  const indClass = indicatorMap[indicatorColor || tone];

  return (
    <div
      className={cx(
        'relative bg-white rounded-[16px] border border-[#DFECEB] shadow-[0_2px_12px_rgba(16,61,75,0.05)] px-3.5 py-3 sm:px-4 sm:py-3.5 card-hover overflow-hidden transition-all duration-150 text-[#142B38]',
        extra ? 'min-h-[84px] flex flex-col justify-center' : 'min-h-[72px] sm:min-h-[76px] flex items-center',
        className
      )}
    >
      {/* Thin vertical colored accent line on the left side matching reference */}
      {indClass && (
        <span
          className={cx(
            'absolute left-0 top-3 bottom-3 w-[3.5px] rounded-full z-10 pointer-events-none',
            indClass
          )}
        />
      )}

      <div className="flex items-center gap-3 min-w-0 w-full">
        {Icon && (
          <span
            className={cx(
              'h-9 w-9 sm:h-[38px] sm:w-[38px] rounded-[12px] grid place-items-center shrink-0 shadow-xs',
              iconTones
            )}
          >
            <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px] stroke-[2]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[18px] sm:text-[20px] font-extrabold text-[#142B38] leading-none tabular-nums truncate">
              {value}
            </p>
            {badge}
          </div>
          <p
            className="text-[11.5px] sm:text-[12px] font-semibold text-[#667984] leading-none mt-1 truncate"
            title={label}
          >
            {label}
          </p>
        </div>
      </div>

      {extra && <div className="mt-2 w-full pl-[47px]">{extra}</div>}
      {hint && !extra && (
        <p className="text-[10px] font-medium text-[#667984] truncate mt-1 pl-[47px]">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Reusable Global Card with Image 1 & 2 vertical side-border */
export function Card({
  accent,
  index,
  hover = false,
  className = '',
  children,
  ...props
}) {
  const resolvedAccent = accent || (typeof index === 'number' ? getAccentByIndex(index) : 'teal');
  const accentClass = {
    teal: 'card-accent-teal',
    aqua: 'card-accent-teal',
    purple: 'card-accent-purple',
    blue: 'card-accent-blue',
    green: 'card-accent-green',
    orange: 'card-accent-coral',
    coral: 'card-accent-coral',
    red: 'card-accent-red',
    navy: 'card-accent-navy',
    steel: 'card-accent-steel',
    none: 'card-accent-none',
  }[resolvedAccent] || 'card-accent-teal';

  return (
    <div
      className={cx(
        'card',
        hover && 'card-hover',
        accentClass,
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export const GlobalCard = Card;
export const AccentCard = Card;

/** Reusable Reference Content Card matching slate design */
export function ContentCard({
  category,
  badge,
  title,
  subtitle,
  description,
  divider = true,
  metadata,
  highlight,
  actions,
  accent,
  index,
  className = '',
  children,
  ...props
}) {
  const resolvedAccent = accent || (typeof index === 'number' ? getAccentByIndex(index) : 'purple');
  const accentClasses = {
    teal: 'card-accent-teal',
    aqua: 'card-accent-teal',
    purple: 'card-accent-purple',
    blue: 'card-accent-blue',
    green: 'card-accent-green',
    orange: 'card-accent-coral',
    coral: 'card-accent-coral',
    red: 'card-accent-red',
    navy: 'card-accent-navy',
    steel: 'card-accent-steel',
    none: 'card-accent-none',
  }[resolvedAccent] || 'card-accent-purple';

  return (
    <article
      className={cx(
        'card card-hover p-4 sm:p-5 flex flex-col justify-between min-h-[175px] relative overflow-hidden transition-all duration-150',
        accentClasses,
        className
      )}
      {...props}
    >
      <div>
        {(category || badge) && (
          <div className="flex items-center justify-between gap-2 mb-1.5">
            {category && (
              <span className="text-[11px] font-bold text-[#078F91] uppercase tracking-wider truncate">
                {category}
              </span>
            )}
            {badge && <div className="shrink-0">{badge}</div>}
          </div>
        )}

        {title && (
          <h3 className="font-semibold text-[#142B38] text-[15px] sm:text-[16px] leading-snug tracking-tight truncate">
            {title}
          </h3>
        )}

        {subtitle && (
          <p className="text-[12px] text-[#667984] mt-0.5 leading-normal truncate">
            {subtitle}
          </p>
        )}

        {description && (
          <p className="text-[12.5px] text-[#667984] line-clamp-2 mt-2 leading-relaxed">
            {description}
          </p>
        )}

        {metadata && (
          <div className={cx('text-[11.5px] text-[#667984] flex flex-wrap items-center gap-2 mt-3', divider && 'pt-2.5 border-t border-[#DFECEB]')}>
            {metadata}
          </div>
        )}

        {highlight && (
          <div className="mt-3">
            {highlight}
          </div>
        )}

        {children}
      </div>

      {actions && (
        <div className="mt-4 pt-3 border-t border-[#DFECEB] flex items-center justify-between gap-3">
          {actions}
        </div>
      )}
    </article>
  );
}

export function SectionCard({ title, subtitle, actions, children, className = '', bodyClass = 'p-4 sm:p-5', accent, index, ...props }) {
  const resolvedAccent = accent || (typeof index === 'number' ? getAccentByIndex(index) : 'teal');
  const accentClass = {
    teal: 'card-accent-teal',
    aqua: 'card-accent-teal',
    turquoise: 'card-accent-turquoise',
    purple: 'card-accent-purple',
    blue: 'card-accent-blue',
    green: 'card-accent-green',
    orange: 'card-accent-coral',
    coral: 'card-accent-coral',
    red: 'card-accent-red',
    navy: 'card-accent-navy',
    steel: 'card-accent-steel',
    none: 'card-accent-none',
  }[resolvedAccent] || 'card-accent-teal';

  return (
    <section className={cx('card flex flex-col overflow-hidden', accentClass, className)} {...props}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-5 py-3.5 min-h-[56px] border-b border-[#DFECEB] bg-[#E6F5F4]/40 shrink-0">
          <div className="min-w-0 flex-1 flex flex-col justify-center py-0.5">
            {title && (
              <h2 className="text-[15px] font-bold text-[#142B38] tracking-tight leading-snug truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[#667984] mt-0.5 leading-snug truncate">
                {subtitle}
              </p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0 self-center">{actions}</div>}
        </header>
      )}
      <div className={cx('flex-1 min-w-0', bodyClass)}>{children}</div>
    </section>
  );
}

export function ProgressBar({ value = 0, tone = 'teal', height = 'h-1.5', showLabel }) {
  const v = Math.max(0, Math.min(100, value));
  const color = {
    blue: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]',
    teal: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]',
    aqua: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]',
    turquoise: 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]',
    purple: 'bg-gradient-to-r from-[#704181] to-[#078F91]',
    deep: 'bg-gradient-to-r from-[#103D4B] to-[#078F91]',
    coral: 'bg-gradient-to-r from-[#FF704B] to-[#F15B35]',
    orange: 'bg-gradient-to-r from-[#FF704B] to-[#F15B35]',
    gradient: 'bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B]',
    amber: 'bg-amber-400',
    green: 'bg-[#10B981]',
    navy: 'bg-[#103D4B]',
  }[tone] || 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]';

  return (
    <div className="flex items-center gap-2.5 w-full">
      <div className={cx('flex-1 rounded-full bg-[#E6F5F4] overflow-hidden', height)}>
        <div className={cx('h-full rounded-full transition-all duration-500 shadow-xs', color)} style={{ width: `${v}%` }} />
      </div>
      {showLabel && <span className="text-xs font-bold text-[#142B38] tabular-nums w-9 text-right">{Math.round(v)}%</span>}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <div className={cx('relative flex items-center', className)}>
      <Search className="h-4 w-4 text-[#667984] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        className="input pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}

export function Field({ label, error, hint, children, className = '' }) {
  return (
    <div className={cx('flex flex-col', className)}>
      {label && <label className="label">{label}</label>}
      <div className="w-full">{children}</div>
      {hint && !error && <p className="text-[11px] text-[#667984] mt-1">{hint}</p>}
      {error && <p className="text-[11px] text-rose-500 mt-1 font-medium">{error}</p>}
    </div>
  );
}

export const Select = ({ children, className = '', ...p }) => (
  <select
    className={cx(
      'input pr-8 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23667984%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27M4 6l4 4 4-4%27/%3E%3C/svg%3E")] bg-no-repeat bg-[right_.7rem_center]',
      className
    )}
    {...p}
  >
    {children}
  </select>
);

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 rounded-full transition disabled:opacity-50 shrink-0', checked ? 'bg-gradient-to-r from-[#078F91] to-[#16B5AA]' : 'bg-[#DFECEB]')}
    >
      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Tabs({ tabs, value, onChange, variant = 'line', className = '', containerClassName = '' }) {
  const hasCustomMargin = (c) => c && /(^|\s)(!?m[bty]?-|my-|mb-)/.test(c);

  if (variant === 'capsule' || variant === 'pill') {
    return (
      <div
        className={cx(
          'flex items-center max-w-full overflow-x-auto no-scrollbar py-0.5',
          !hasCustomMargin(containerClassName) && 'mb-5 sm:mb-6',
          containerClassName
        )}
      >
        <div
          className={cx(
            'inline-flex items-center gap-1.5 p-1 bg-[#E6F5F4] border border-[#DCEBEA] rounded-full shadow-xs select-none max-w-full whitespace-nowrap min-h-[42px] shrink-0',
            className
          )}
          role="tablist"
        >
          {tabs.map((t) => {
            const active = value === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => onChange(t.id)}
                className={cx(
                  'inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs transition-all duration-150 cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white font-bold shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--color-card)] font-semibold'
                )}
              >
                <span>{t.label}</span>
                {t.count != null && (
                  <span
                    className={cx(
                      'min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold grid place-items-center leading-none',
                      active ? 'bg-white/25 text-white' : 'bg-white text-[#526B78] border border-[#DCEBEA]'
                    )}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cx(
        'flex gap-1 overflow-x-auto no-scrollbar border-b border-[#DCEBEA]',
        !hasCustomMargin(className) && 'mb-5 sm:mb-6',
        className
      )}
      role="tablist"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'px-4 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px transition flex items-center gap-2 cursor-pointer',
            value === t.id
              ? 'border-[#078F91] text-[#078F91] font-bold'
              : 'border-transparent text-[#647681] hover:text-[#142C3A] hover:border-[#DCEBEA] font-medium'
          )}
        >
          <span>{t.label}</span>
          {t.count != null && (
            <span
              className={cx(
                'text-[11px] rounded-full px-2 py-0.5 font-bold',
                value === t.id ? 'bg-[#E6F5F4] text-[#078F91]' : 'bg-[#F1FAF9] text-[#647681] border border-[#DCEBEA]'
              )}
            >
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', dismissable = true }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && dismissable && onClose?.();
    document.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', k);
      document.body.style.overflow = '';
    };
  }, [open, onClose, dismissable]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-fadeIn" onClick={dismissable ? onClose : undefined} />
      <div className={cx('relative bg-white text-[#142B38] w-full rounded-t-3xl sm:rounded-2xl shadow-pop max-h-[92dvh] flex flex-col animate-pop border border-[#DFECEB]', w)}>
        <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#DFECEB] shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-[#142B38] leading-tight truncate">{title}</h2>
            {subtitle && <p className="text-xs text-[#667984] mt-0.5 leading-normal truncate">{subtitle}</p>}
          </div>
          {dismissable && (
            <button
              onClick={onClose}
              className="h-9 w-9 grid place-items-center rounded-lg text-[#667984] hover:bg-[#E6F5F4] hover:text-[#142B38] shrink-0 transition"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </header>
        <div className="p-4 sm:p-6 overflow-y-auto scroll-thin flex-1 text-[#142B38]">{children}</div>
        {footer && <footer className="px-4 sm:px-6 py-3.5 border-t border-[#DFECEB] flex flex-wrap items-center justify-end gap-2 bg-[#F1FAF9]/80 rounded-b-2xl shrink-0">{footer}</footer>}
      </div>
    </div>,
    document.body
  );
}

const ConfirmCtx = createContext(null);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const ask = useCallback((opts) => new Promise((resolve) => setState({ ...opts, resolve })), []);
  const close = (v) => {
    state.resolve(v);
    setState(null);
    setBusy(false);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal
        open={!!state}
        onClose={() => close(false)}
        title={state?.title || 'Are you sure?'}
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => close(false)}>
              Cancel
            </button>
            <button
              disabled={busy}
              className={state?.danger === false ? 'btn-primary' : 'btn-danger'}
              onClick={() => {
                setBusy(true);
                close(true);
              }}
            >
              {state?.confirmLabel || 'Confirm'}
            </button>
          </>
        }
      >
        <div className="flex gap-3">
          <span className="h-10 w-10 rounded-full bg-rose-50 text-rose-600 border border-rose-200 grid place-items-center shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <p className="text-sm text-[#142B38] pt-2">{state?.message}</p>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

export function Pagination({ page, pages, total, onPage, label = 'items' }) {
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#DFECEB] text-xs text-[#667984] bg-[#F1FAF9]/70 rounded-b-[16px]">
      <span>{total} {label}</span>
      <div className="flex items-center gap-1.5">
        <button className="btn-ghost btn-sm !px-2" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="px-2 tabular-nums text-[#142B38] font-semibold">
          Page {page} of {pages}
        </span>
        <button className="btn-ghost btn-sm !px-2" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Responsive data table matching reference layout */
export function DataTable({ columns, rows, rowKey = '_id', empty, onRowClick, loading }) {
  return (
    <div className="overflow-x-auto scroll-thin rounded-2xl border border-[#DCEBEA] bg-white shadow-xs">
      <table className="w-full min-w-[640px]">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cx('th', c.className)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCEBEA] bg-white text-[#142C3A]">
          {loading && !rows?.length ? (
            <tr>
              <td colSpan={columns.length}>
                <PageLoader />
              </td>
            </tr>
          ) : null}
          {rows?.map((r, i) => (
            <tr
              key={r[rowKey] ?? i}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx('transition-colors hover:bg-[#F1FAF9]/80', onRowClick && 'cursor-pointer')}
            >
              {columns.map((c) => (
                <td key={c.key} className={cx('td font-medium text-[#142C3A]', c.className)}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
          {!loading && !rows?.length ? (
            <tr>
              <td colSpan={columns.length}>{empty || <EmptyState compact title="Nothing to show" />}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

export function Menu({ trigger, children, align = 'right', width = 'w-56' }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);

  const updatePos = useCallback(() => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 180 && rect.top > 180;
    setPos({
      top: openUp ? undefined : rect.bottom + 6,
      bottom: openUp ? window.innerHeight - rect.top + 6 : undefined,
      left: align === 'left' ? rect.left : undefined,
      right: align === 'right' ? Math.max(8, window.innerWidth - rect.right) : undefined,
    });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const h = (e) => {
      if (ref.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const k = (e) => e.key === 'Escape' && setOpen(false);
    const s = () => updatePos();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    window.addEventListener('resize', s);
    window.addEventListener('scroll', s, true);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
      window.removeEventListener('resize', s);
      window.removeEventListener('scroll', s, true);
    };
  }, [open, updatePos]);

  return (
    <div className="relative inline-block" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{typeof trigger === 'function' ? trigger(open) : trigger}</div>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          onClick={() => setOpen(false)}
          style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, right: pos.right }}
          className={cx('z-[70] bg-white border border-[#DFECEB] rounded-2xl shadow-pop p-1.5 animate-pop text-[#142B38]', width)}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  );
}
export const MenuItem = ({ icon: Icon, children, danger, disabled, ...p }) => (
  <button
    type="button"
    disabled={disabled}
    className={cx(
      'w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-left transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
      danger ? 'text-rose-600 hover:bg-rose-50' : 'text-[#142B38] hover:bg-[#E6F5F4]'
    )}
    {...p}
  >
    {Icon && <Icon className={cx('h-4 w-4 shrink-0', danger ? 'text-rose-600' : 'text-[#667984]')} />}
    {children}
  </button>
);

export function Chip({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer',
        active ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] border-transparent text-white shadow-xs' : 'bg-white border-[#DFECEB] text-[#667984] hover:border-[#078F91] hover:text-[#142B38]'
      )}
    >
      {children}
    </button>
  );
}

export function Check2({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm text-[#142B38]">
      <span className={cx('h-5 w-5 rounded-md border grid place-items-center transition', checked ? 'bg-[#078F91] border-[#078F91]' : 'bg-white border-[#DFECEB]')}>
        {checked && <Check className="h-3.5 w-3.5 text-white" />}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Reusable submit helper: runs an async action with busy state and toast errors. */
export function useAction(toast) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (fn, okMsg) => {
      setBusy(true);
      try {
        const r = await fn();
        if (okMsg) toast.success(okMsg);
        return r;
      } catch (e) {
        toast.error(e.message);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast]
  );
  return [busy, run];
}
