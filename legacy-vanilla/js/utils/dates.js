/**
 * Timezone-safe date helpers. All calendar dates are stored as plain
 * 'YYYY-MM-DD' strings (date-only, per the data rules in the design spec).
 * Formatting renders them in UTC so a stored date never shifts to another
 * calendar day regardless of the viewer's machine timezone.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Parses 'YYYY-MM-DD' into a Date at UTC midnight. Returns null when invalid. */
export function parseDateStr(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

export function isValidDateStr(s) {
  return parseDateStr(s) !== null;
}

export function isValidTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The machine's own IANA timezone, used as the default during onboarding. */
export function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** 'YYYY-MM-DD' for a given instant in the given IANA timezone. */
export function dateInTZ(date, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Today's calendar date in the learner's timezone. */
export function todayInTZ(tz) {
  return dateInTZ(new Date(), tz || 'UTC');
}

/** Adds n days to a 'YYYY-MM-DD' string (UTC arithmetic — no DST drift). */
export function addDays(dateStr, n) {
  const d = parseDateStr(dateStr);
  if (!d) return dateStr;
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). Invalid inputs return 0. */
export function diffDays(a, b) {
  const da = parseDateStr(a);
  const db = parseDateStr(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** Formats a date-only string with Intl, pinned to UTC. */
export function formatDate(dateStr, locale = 'en', opts = {}) {
  const d = parseDateStr(dateStr);
  if (!d) return dateStr;
  try {
    return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...opts }).format(d);
  } catch {
    return dateStr;
  }
}

/** e.g. "Thursday, 19 December 2026" (in the chosen locale). */
export function formatDateLong(dateStr, locale = 'en') {
  return formatDate(dateStr, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** e.g. "19 Dec 2026". */
export function formatDateMedium(dateStr, locale = 'en') {
  return formatDate(dateStr, locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function weekdayName(dateStr, locale = 'en') {
  return formatDate(dateStr, locale, { weekday: 'long' });
}

/** 'morning' | 'afternoon' | 'evening' from a local hour. */
export function greetingKey(hour) {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/**
 * Consecutive-day streak from a set of activity dates, ending today or
 * yesterday (a streak survives the current day until it ends unmet).
 */
export function computeStreak(activeDates, todayStr) {
  let cursor = activeDates.has(todayStr)
    ? todayStr
    : (activeDates.has(addDays(todayStr, -1)) ? addDays(todayStr, -1) : null);
  if (!cursor) return 0;
  let count = 0;
  while (activeDates.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}
