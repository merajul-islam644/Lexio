/** Small formatting helpers (UI numbers stay in Latin digits; dates use the
 * support language via date-fns formatting in utils/dates). */

export function fmt(n: number): string {
  return new Intl.NumberFormat('en').format(n);
}

/** Seconds as e.g. "2h 14m", "45m" — null when nothing tracked yet. */
export function fmtDuration(seconds: number): string | null {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return null;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${Math.max(1, m)}m`;
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (secs < 45) return 'just now';
  if (secs < 3600) return `${Math.round(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.round(secs / 3600)}h ago`;
  if (secs < 172800) return 'yesterday';
  const d = new Date(iso);
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
}
