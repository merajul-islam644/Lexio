/**
 * The analytics strip — a compact daily-activity chart in the Today's
 * learning footer: one rounded bar per day for the last 14 days of words
 * learned, today's bar in full accent, a dashed daily-goal line to measure
 * the bars against, and a hover tooltip carrying each day's full breakdown
 * (words · reviews · study time). Numbers come straight from the learner's
 * records via lib/analytics; text sits in text inks, color only ever marks
 * the day.
 */
import { useMemo, useState } from 'react';
import { dailyBuckets } from '@/lib/analytics';
import type { LearningWord, WordReview } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { formatDateMedium } from '@/utils/dates';
import { fmt, fmtDuration } from '@/utils/format';
import { cn } from '@/utils/cn';

const PLOT_H = 34;

export function AnalyticsStrip({ today, dailyGoal, words, reviews, studySec, locale }: {
  /** Date-only string for the learner's today. */
  today: string;
  /** Words-per-day goal, drawn as the dashed reference line. */
  dailyGoal: number;
  /** The active language's words. */
  words: LearningWord[];
  /** All of the learner's reviews — filtered to the given words inside. */
  reviews: WordReview[];
  /** The active language's date -> seconds study map. */
  studySec: Record<string, number>;
  /** Locale for the tooltip date. */
  locale: string;
}) {
  const { t } = useLocalization();
  const [hovered, setHovered] = useState<number | null>(null);
  const days = 14;
  const buckets = useMemo(
    () => dailyBuckets(days, today, words, reviews, studySec),
    [today, words, reviews, studySec],
  );
  const max = Math.max(1, ...buckets.map((b) => b.words));
  const totalWords = buckets.reduce((sum, b) => sum + b.words, 0);
  const totalReviews = buckets.reduce((sum, b) => sum + b.reviews, 0);
  const totalStudy = buckets.reduce((sum, b) => sum + b.studySec, 0);
  const todayBucket = buckets.find((b) => b.date === today);
  const first = buckets[0];
  const last = buckets[buckets.length - 1];
  const goalBottom = dailyGoal > 0
    ? Math.min(PLOT_H - 3, Math.max(4, Math.round((dailyGoal / max) * (PLOT_H - 6))))
    : null;
  const tip = (index: number) => {
    const b = buckets[index];
    if (!b) return '';
    return [
      formatDateMedium(b.date, locale),
      t('analytics.tipWords', '{n} words', { n: b.words }),
      t('analytics.tipReviews', '{n} reviews', { n: b.reviews }),
      fmtDuration(b.studySec) ?? '0m',
    ].join(' · ');
  };

  return (
    <div
      className="flex h-[58px] w-[clamp(230px,24vw,320px)] flex-col select-none"
      role="img"
      aria-label={`${t('analytics.caption', 'Last 14 days')} — ${t('analytics.tipWords', '{n} words', { n: totalWords })}, ${t('analytics.tipReviews', '{n} reviews', { n: totalReviews })}, ${fmtDuration(totalStudy) ?? '0m'}`}
    >
      {/* plot */}
      <div className="relative h-[34px]" onMouseLeave={() => setHovered(null)}>
        {/* daily-goal reference line */}
        {goalBottom !== null ? (
          <div
            aria-hidden="true"
            title={t('analytics.goalTitle', 'Daily goal: {n} words', { n: dailyGoal })}
            className="absolute inset-x-0 border-t border-dashed border-line2"
            style={{ bottom: goalBottom }}
          />
        ) : null}
        {/* bars — the whole column is the hover target, not just the mark */}
        <div className="absolute inset-0 flex items-end gap-[3px]">
          {buckets.map((b, i) => {
            const height = b.words === 0 ? 3 : Math.max(6, Math.round((b.words / max) * PLOT_H));
            const isToday = b.date === today;
            return (
              <div
                key={b.date}
                className="flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => setHovered(i)}
              >
                <div
                  className={cn(
                    'w-full rounded-full',
                    isToday ? 'bg-accent' : 'bg-accent-soft',
                    hovered === i && !isToday && 'bg-accent/60',
                  )}
                  style={{ height }}
                />
              </div>
            );
          })}
        </div>
        {/* hover tooltip — follows the hovered column, clamped to the strip */}
        {hovered !== null && buckets[hovered] ? (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-[11px] font-medium text-fg shadow-pop"
            style={{ bottom: PLOT_H + 4, left: `${Math.min(86, Math.max(8, ((hovered + 0.5) / days) * 100))}%`, transform: 'translateX(-50%)' }}
          >
            {tip(hovered)}
          </div>
        ) : null}
      </div>
      {/* range + today markers */}
      <div className="mt-1 flex items-baseline justify-between text-[9.5px] leading-none text-fg3">
        <span className="truncate">{formatDateMedium(first.date, locale)} – {formatDateMedium(last.date, locale)}</span>
        <span className="shrink-0 font-semibold">{t('analytics.today', 'Today')}{todayBucket ? ` · ${fmt(todayBucket.words)}` : ''}</span>
      </div>
      {/* caption totals */}
      <p className="mt-0.5 truncate text-[10px] font-semibold tracking-wide text-fg3">
        {t('analytics.caption', 'Last 14 days')} · {t('analytics.tipWords', '{n} words', { n: totalWords })} · {t('analytics.tipReviews', '{n} reviews', { n: totalReviews })} · {fmtDuration(totalStudy) ?? '0m'}
      </p>
    </div>
  );
}
