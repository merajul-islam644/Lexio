/**
 * Spaced-repetition scheduling.
 *
 * A deliberately simple, fully configurable interval schedule. It is NOT
 * presented as scientifically optimal anywhere in the UI; review history is
 * stored so a better scheduler can be applied later without data loss.
 */
import { addDays, diffDays } from './dates.js';

export const SRS_DEFAULTS = Object.freeze({
  again: 0,   // days until next review (0 = due again today)
  hard: 1,
  good: 3,
  easy: 7,
  multiplier: 1.7, // grows the interval on each consecutive success
  maxInterval: 60,
});

/** How many days after being added an unreviewed word still counts as "new" in the review queue. */
export const NEW_WORD_WINDOW_DAYS = 7;

/**
 * Computes the next interval for a recall rating.
 * @param {'again'|'hard'|'good'|'easy'} rating
 * @param {number} streak  consecutive good/easy/hard successes before this review
 * @returns {{ intervalDays: number, streak: number }}
 */
export function nextReview(rating, streak, cfg = SRS_DEFAULTS) {
  const c = { ...SRS_DEFAULTS, ...cfg };
  if (rating === 'again') return { intervalDays: c.again, streak: 0 };
  const s = Math.max(0, Number(streak) || 0);
  const base = rating === 'hard' ? c.hard : rating === 'good' ? c.good : c.easy;
  let days = Math.round(base * Math.pow(c.multiplier, s));
  days = Math.max(1, Math.min(c.maxInterval, days));
  return { intervalDays: days, streak: s + 1 };
}

/** Date string ('YYYY-MM-DD') of the next review for a rating. */
export function nextReviewDate(rating, streak, todayStr, cfg = SRS_DEFAULTS) {
  const { intervalDays } = nextReview(rating, streak, cfg);
  return addDays(todayStr, intervalDays);
}

export const QUEUE_REASONS = Object.freeze({
  forgotten: 'Forgotten often',
  due: 'Due for review',
  hard: 'Marked hard',
  new: 'New, not yet reviewed',
});

/**
 * Why a word belongs in the review queue (first applicable reason wins).
 * Returns null when the word does not need attention.
 */
export function queueReason(word, latestReview, todayStr) {
  if (!word) return null;
  if (word.isFrequentlyForgotten) return 'forgotten';
  if (latestReview && latestReview.nextReviewAt && latestReview.nextReviewAt <= todayStr) return 'due';
  if (word.difficulty === 'hard' && word.learningStatus !== 'learned') return 'hard';
  if (
    !latestReview &&
    word.learningStatus !== 'learned' &&
    diffDays(word.learningDate, todayStr) <= NEW_WORD_WINDOW_DAYS
  ) {
    return 'new';
  }
  return null;
}

/** Convenience predicate for the "words to review" count. */
export function isDue(word, latestReview, todayStr) {
  return queueReason(word, latestReview, todayStr) !== null;
}
