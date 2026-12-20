/**
 * Timezone-safe date handling on date-fns. Calendar dates are stored as
 * 'YYYY-MM-DD' (date-only, spec §12); formatting pins to the parsed calendar
 * date so a stored day never shifts with the viewer's machine timezone.
 */
import {
  addDays, differenceInCalendarDays, format, parseISO,
} from 'date-fns';
import { ar, bn, de, enUS, es, hi, type Locale } from 'date-fns/locale';
import { TZDate } from '@date-fns/tz';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DATE_LOCALES: Record<string, Locale> = {
  en: enUS,
  'en-GB': enUS,
  bn,
  'bn-BD': bn,
  hi,
  es,
  'es-ES': es,
  ar,
  de,
  'de-DE': de,
};

export function localeFor(supportLanguage: string): Locale {
  return DATE_LOCALES[supportLanguage] ?? enUS;
}

export function isValidDateStr(s: string): boolean {
  return DATE_RE.test(s) && !Number.isNaN(parseISO(s).getTime());
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** 'YYYY-MM-DD' for an instant, in the given IANA timezone. */
export function dateInTZ(date: Date, tz: string): string {
  const tzDate = new TZDate(date.getTime(), tz);
  return format(tzDate, 'yyyy-MM-dd');
}

/** Today's calendar date in the learner's timezone. */
export function todayInTZ(tz: string): string {
  return dateInTZ(new Date(), tz);
}

export function parseDateStr(s: string): Date {
  return parseISO(s);
}

export function addDaysStr(dateStr: string, n: number): string {
  return format(addDays(parseISO(dateStr), n), 'yyyy-MM-dd');
}

/** Whole days from a to b (b - a). */
export function diffDaysStr(a: string, b: string): number {
  return differenceInCalendarDays(parseISO(b), parseISO(a));
}

export function formatDateLong(dateStr: string, supportLanguage = 'en'): string {
  return format(parseISO(dateStr), 'EEEE, d MMMM yyyy', { locale: localeFor(supportLanguage) });
}

export function formatDateMedium(dateStr: string, supportLanguage = 'en'): string {
  return format(parseISO(dateStr), 'd MMM yyyy', { locale: localeFor(supportLanguage) });
}

export function greetingKey(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/** Local hour (0–23) in the given IANA timezone. */
export function hourInTZ(tz: string): number {
  try {
    return Number(format(new TZDate(Date.now(), tz), 'H'));
  } catch {
    return new Date().getHours();
  }
}

/** Date-only key for "days since epoch" (stable encouragement rotation). */
export function daysSinceEpoch(dateStr: string): number {
  return Math.floor(parseISO(dateStr).getTime() / 86400000);
}

/**
 * Consecutive-day streak from a set of activity dates, ending today or
 * yesterday (a streak survives the current day until it ends unmet).
 */
export function computeStreak(activeDates: Set<string>, todayStr: string): number {
  const yesterday = addDaysStr(todayStr, -1);
  let cursor = activeDates.has(todayStr) ? todayStr : activeDates.has(yesterday) ? yesterday : null;
  if (!cursor) return 0;
  let count = 0;
  while (activeDates.has(cursor)) {
    count += 1;
    cursor = addDaysStr(cursor, -1);
  }
  return count;
}
