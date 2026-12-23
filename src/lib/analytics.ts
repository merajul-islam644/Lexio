/**
 * Analytics computation layer — turns the learner's raw records into
 * day-bucketed series that widgets and future analytics views share.
 * Everything is derived from real saved data; nothing is extrapolated.
 */
import type { LearningWord, WordReview } from '@/types';
import { addDaysStr } from '@/utils/dates';

export interface DayBucket {
  /** Date-only 'YYYY-MM-DD'. */
  date: string;
  /** Words whose learningDate is this day. */
  words: number;
  /** Reviews of the given words reviewed this day. */
  reviews: number;
  /** Seconds actually studied this day (per-language map's values). */
  studySec: number;
}

/** The last `lastDays` days ending at `todayStr`, oldest first, with each
 *  day's word/review/study counts. Reviews only count when they belong to
 *  one of the given words (the caller passes one language's set). */
export function dailyBuckets(
  lastDays: number,
  todayStr: string,
  words: LearningWord[],
  reviews: WordReview[],
  studySec: Record<string, number>,
): DayBucket[] {
  const byDate = new Map<string, DayBucket>();
  for (let i = lastDays - 1; i >= 0; i--) {
    const date = addDaysStr(todayStr, -i);
    byDate.set(date, { date, words: 0, reviews: 0, studySec: 0 });
  }
  const wordIds = new Set(words.map((w) => w.id));
  for (const w of words) {
    const bucket = byDate.get(w.learningDate);
    if (bucket) bucket.words += 1;
  }
  for (const r of reviews) {
    if (!wordIds.has(r.wordId)) continue;
    const bucket = byDate.get((r.reviewedAt || '').slice(0, 10));
    if (bucket) bucket.reviews += 1;
  }
  for (const [day, secs] of Object.entries(studySec)) {
    const bucket = byDate.get(day);
    if (bucket) bucket.studySec += secs || 0;
  }
  return [...byDate.values()];
}
