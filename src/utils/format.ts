/** Small formatting helpers (UI numbers stay in Latin digits; dates use the
 * support language via date-fns formatting in utils/dates). */

export function fmt(n: number): string {
  return new Intl.NumberFormat('en').format(n);
}

/** Seconds as e.g. "2h 14m", "45m", "40s" — null when nothing tracked yet.
 *  Every tier floors, so the card never shows more time than was banked;
 *  anything under a minute shows as honest seconds instead of a padded "1m". */
export function fmtDuration(seconds: number): string | null {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return null;
  const h = Math.floor(s / 3600);
  if (h > 0) {
    const m = Math.floor((s % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m` : `${s}s`;
}

export interface TimeAgoLabels {
  justNow?: string;
  minAgo?: string;
  hourAgo?: string;
  yesterday?: string;
}

export function timeAgo(iso: string, labels?: TimeAgoLabels): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
  const min = String(Math.round(secs / 60));
  const hour = String(Math.round(secs / 3600));
  if (secs < 45) return labels?.justNow ?? 'just now';
  if (secs < 3600) return (labels?.minAgo ?? '{n}m ago').split('{n}').join(min);
  if (secs < 86400) return (labels?.hourAgo ?? '{n}h ago').split('{n}').join(hour);
  if (secs < 172800) return labels?.yesterday ?? 'yesterday';
  const d = new Date(iso);
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
}
