export const IST_TIMEZONE = 'Asia/Kolkata';

const istDateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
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

export function toValidDate(input) {
  if (!input) return null;
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Format any UTC Date or ISO timestamp in Indian Standard Time (Asia/Kolkata). */
export function formatIST(input) {
  const d = toValidDate(input);
  if (!d) return '';
  return istDateTimeFmt.format(d);
}

/** Return YYYY-MM-DD calendar date in Asia/Kolkata for grouping/charting. */
export function istDateKey(input = new Date()) {
  const d = toValidDate(input);
  if (!d) return '';
  return istDateKeyFmt.format(d);
}

/** Convert a YYYY-MM-DD date string or Date into its IST day start UTC Date. */
export function istDayStart(dateInput) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const d = new Date(`${dateInput.trim()}T00:00:00.000+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const key = istDateKey(dateInput);
  return key ? new Date(`${key}T00:00:00.000+05:30`) : null;
}

/** Convert a YYYY-MM-DD date string or Date into its IST day end UTC Date. */
export function istDayEnd(dateInput) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const d = new Date(`${dateInput.trim()}T23:59:59.999+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const key = istDateKey(dateInput);
  return key ? new Date(`${key}T23:59:59.999+05:30`) : null;
}

/** Build a MongoDB date range filter using IST day boundaries against UTC Date fields. */
export function istDateRange(q = {}, field = 'at') {
  if (!q?.from && !q?.to) return {};
  const cond = {};
  if (q.from) {
    const start = istDayStart(q.from);
    if (start) cond.$gte = start;
  }
  if (q.to) {
    const end = istDayEnd(q.to);
    if (end) cond.$lte = end;
  }
  return Object.keys(cond).length ? { [field]: cond } : {};
}
