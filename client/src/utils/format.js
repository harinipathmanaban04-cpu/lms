export const IST_TIMEZONE = 'Asia/Kolkata';

const dateFmtCache = new Map();
function getDateFmt(opts) {
  const key = JSON.stringify(opts);
  if (!dateFmtCache.has(key)) {
    dateFmtCache.set(key, new Intl.DateTimeFormat('en-IN', { timeZone: IST_TIMEZONE, ...opts }));
  }
  return dateFmtCache.get(key);
}

const istTimeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const istDateKeyFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const fmtDate = (d, opts) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return getDateFmt(opts || { day: 'numeric', month: 'short', year: 'numeric' }).format(dt);
};

export const fmtTime = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return istTimeFmt.format(dt);
};

export const fmtDateTime = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return `${fmtDate(dt)}, ${fmtTime(dt)}`;
};

export const istDateKey = (d = new Date()) => {
  const dt = d instanceof Date ? d : new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : istDateKeyFmt.format(dt);
};
export const istDayStart = (dateStr) => (dateStr ? new Date(`${dateStr}T00:00:00.000+05:30`) : null);
export const istDayEnd = (dateStr) => (dateStr ? new Date(`${dateStr}T23:59:59.999+05:30`) : null);
export function timeAgo(d) {
  if (!d) return 'Never';
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 45) return 'Just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return fmtDate(d);
}
export function duration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export const humanSeconds = (s) => {
  if (s == null) return '—';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} h`;
};
export const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
export const toLocalInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const cap = (s = '') => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
