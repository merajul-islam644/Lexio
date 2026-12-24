import { describe, expect, it } from 'vitest';
import {
  addDaysStr, computeStreak, dateInTZ, daysSinceEpoch, diffDaysStr,
  formatDateLong, greetingKey, isValidDateStr, isValidTimeZone,
} from './dates';

describe('isValidDateStr', () => {
  it('accepts a well-formed calendar date', () => {
    expect(isValidDateStr('2026-12-23')).toBe(true);
  });
  it('rejects wrong shapes and garbage', () => {
    expect(isValidDateStr('23/12/2026')).toBe(false);
    expect(isValidDateStr('2026-12')).toBe(false);
    expect(isValidDateStr('abc')).toBe(false);
    expect(isValidDateStr('')).toBe(false);
  });
});

describe('addDaysStr / diffDaysStr', () => {
  it('rolls over month and year boundaries', () => {
    expect(addDaysStr('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysStr('2025-12-31', 1)).toBe('2026-01-01');
  });
  it('handles leap-day arithmetic', () => {
    expect(addDaysStr('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysStr('2023-02-28', 1)).toBe('2023-03-01');
  });
  it('counts whole days both directions', () => {
    expect(diffDaysStr('2026-12-20', '2026-12-23')).toBe(3);
    expect(diffDaysStr('2026-12-23', '2026-12-20')).toBe(-3);
    expect(diffDaysStr('2026-12-23', '2026-12-23')).toBe(0);
  });
});

describe('dateInTZ', () => {
  it('renders the same instant on different calendar days per timezone', () => {
    const instant = new Date(Date.UTC(2026, 11, 23, 23, 30));
    // Dhaka is UTC+6 with no DST: 23:30 UTC is 05:30 the next day.
    expect(dateInTZ(instant, 'Asia/Dhaka')).toBe('2026-12-24');
    // New York in December is UTC-5: still the 23rd.
    expect(dateInTZ(instant, 'America/New_York')).toBe('2026-12-23');
    expect(dateInTZ(instant, 'UTC')).toBe('2026-12-23');
  });
});

describe('isValidTimeZone', () => {
  it('accepts a real IANA zone and rejects a fake one', () => {
    expect(isValidTimeZone('Asia/Dhaka')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('computeStreak', () => {
  const d = (n: number) => addDaysStr('2026-12-23', n);
  it('counts a run ending today', () => {
    expect(computeStreak(new Set([d(0), d(-1), d(-2)]), d(0))).toBe(3);
  });
  it('survives on yesterday when today has no activity yet', () => {
    expect(computeStreak(new Set([d(-1), d(-2)]), d(0))).toBe(2);
  });
  it('is zero with no activity yesterday or today', () => {
    expect(computeStreak(new Set([d(-2), d(-3)]), d(0))).toBe(0);
    expect(computeStreak(new Set<string>(), d(0))).toBe(0);
  });
  it('stops at a gap', () => {
    expect(computeStreak(new Set([d(0), d(-1), d(-3)]), d(0))).toBe(2);
  });
});

describe('greetingKey / daysSinceEpoch', () => {
  it('splits the day into morning, afternoon, evening', () => {
    expect(greetingKey(5)).toBe('morning');
    expect(greetingKey(11)).toBe('morning');
    expect(greetingKey(12)).toBe('afternoon');
    expect(greetingKey(16)).toBe('afternoon');
    expect(greetingKey(17)).toBe('evening');
    expect(greetingKey(23)).toBe('evening');
  });
  it('counts day deltas machine-timezone-independently', () => {
    expect(daysSinceEpoch('1970-01-02') - daysSinceEpoch('1970-01-01')).toBe(1);
    expect(daysSinceEpoch('2026-12-24') - daysSinceEpoch('2026-12-23')).toBe(1);
  });
});

describe('formatDateLong', () => {
  it('formats the stored calendar date in English', () => {
    expect(formatDateLong('2026-12-23', 'en')).toBe('Wednesday, 23 December 2026');
  });
  it('falls back to English for an unknown language', () => {
    expect(formatDateLong('2026-12-23', 'zz')).toBe('Wednesday, 23 December 2026');
  });
});
