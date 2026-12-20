/**
 * Spaced-repetition scheduling — a simple, fully configurable interval
 * schedule. The UI never claims it is scientifically optimal; review
 * history is stored so a better scheduler can be applied later.
 */
import type { LearningWord, QueueReason, RecallRating, SrsConfig, WordReview } from '@/types';
import { addDaysStr, diffDaysStr } from '@/utils/dates';

export const SRS_DEFAULTS: SrsConfig = {
  again: 0,
  hard: 1,
  good: 3,
  easy: 7,
  multiplier: 1.7,
  maxInterval: 60,
};

/** Days after being added that an unreviewed word still counts as "new". */
export const NEW_WORD_WINDOW_DAYS = 7;

export function nextReview(
  rating: RecallRating,
  streak: number,
  cfg: SrsConfig = SRS_DEFAULTS,
): { intervalDays: number; streak: number } {
  const c = { ...SRS_DEFAULTS, ...cfg };
  if (rating === 'again') return { intervalDays: c.again, streak: 0 };
  const s = Math.max(0, Math.floor(streak) || 0);
  const base = rating === 'hard' ? c.hard : rating === 'good' ? c.good : c.easy;
  const days = Math.max(1, Math.min(c.maxInterval, Math.round(base * Math.pow(c.multiplier, s))));
  return { intervalDays: days, streak: s + 1 };
}

export function nextReviewDate(rating: RecallRating, streak: number, todayStr: string, cfg?: SrsConfig): string {
  const { intervalDays } = nextReview(rating, streak, cfg);
  return addDaysStr(todayStr, intervalDays);
}

export const QUEUE_REASONS: Record<QueueReason, string> = {
  forgotten: 'Forgotten often',
  due: 'Due for review',
  hard: 'Marked hard',
  new: 'New, not yet reviewed',
};

/**
 * Why a word belongs in the review queue (first applicable reason wins);
 * null when the word needs no attention.
 */
export function queueReason(word: LearningWord, latest: WordReview | undefined, todayStr: string): QueueReason | null {
  if (word.isFrequentlyForgotten) return 'forgotten';
  if (latest && latest.nextReviewAt && latest.nextReviewAt <= todayStr) return 'due';
  if (word.difficulty === 'hard' && word.learningStatus !== 'learned') return 'hard';
  if (!latest && word.learningStatus !== 'learned' && diffDaysStr(word.learningDate, todayStr) <= NEW_WORD_WINDOW_DAYS) {
    return 'new';
  }
  return null;
}

const REASON_ORDER: Record<QueueReason, number> = { forgotten: 0, due: 1, hard: 2, new: 3 };

/** Ranked review queue for a set of words + latest-review map. */
export function buildQueue(
  words: LearningWord[],
  latest: Map<string, WordReview>,
  todayStr: string,
): { word: LearningWord; reason: QueueReason }[] {
  const queue: { word: LearningWord; reason: QueueReason }[] = [];
  for (const w of words) {
    const reason = queueReason(w, latest.get(w.id), todayStr);
    if (reason) queue.push({ word: w, reason });
  }
  queue.sort((a, b) =>
    REASON_ORDER[a.reason] - REASON_ORDER[b.reason] || b.word.learningDate.localeCompare(a.word.learningDate));
  return queue;
}
