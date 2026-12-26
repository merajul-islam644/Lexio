import { describe, expect, it } from 'vitest';
import { addDaysStr } from './dates';
import { buildQueue, NEW_WORD_WINDOW_DAYS, nextReview, nextReviewDate, queueReason, SRS_DEFAULTS } from './srs';
import type { LearningWord, WordReview } from '@/types';

const today = '2026-12-23';

function word(overrides: Partial<LearningWord> = {}): LearningWord {
  return {
    id: 'w1', userId: 'u1', languageCode: 'de', cefrLevel: 'A1', letterKey: 'A',
    word: 'Apfel', meaning: 'apple', exampleSentence: '', sentenceTranslation: '',
    difficulty: 'easy', isFrequentlyForgotten: false, learningStatus: 'learning',
    notes: '', topic: '', learningDate: addDaysStr(today, -1), srsStreak: 0,
    createdAt: '2026-12-22T00:00:00Z', updatedAt: '2026-12-22T00:00:00Z',
    ...overrides,
  };
}

function review(overrides: Partial<WordReview> = {}): WordReview {
  return {
    id: 'r1', userId: 'u1', wordId: 'w1', rating: 'good',
    reviewedAt: addDaysStr(today, -3), nextReviewAt: today,
    createdAt: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

describe('nextReview — the interval schedule', () => {
  it('Again resets the streak and is due immediately', () => {
    expect(nextReview('again', 5)).toEqual({ intervalDays: 0, streak: 0 });
  });
  it('first ratings land on their configured base days', () => {
    expect(nextReview('hard', 0).intervalDays).toBe(1);
    expect(nextReview('good', 0).intervalDays).toBe(3);
    expect(nextReview('easy', 0).intervalDays).toBe(7);
  });
  it('grows each interval by the multiplier', () => {
    // 3 × 1.7 = 5.1 → 5; 3 × 1.7² = 8.67 → 9.
    expect(nextReview('good', 1).intervalDays).toBe(5);
    expect(nextReview('good', 2).intervalDays).toBe(9);
  });
  it('bumps the streak on every rating except Again', () => {
    expect(nextReview('good', 0).streak).toBe(1);
    expect(nextReview('hard', 4).streak).toBe(5);
    expect(nextReview('easy', 9).streak).toBe(10);
  });
  it('never goes below one day and never past the max interval', () => {
    expect(nextReview('hard', 0).intervalDays).toBeGreaterThanOrEqual(1);
    expect(nextReview('easy', 10).intervalDays).toBe(SRS_DEFAULTS.maxInterval);
  });
  it('respects a custom config', () => {
    const cfg = { ...SRS_DEFAULTS, good: 2, multiplier: 2, maxInterval: 10 };
    expect(nextReview('good', 0, cfg).intervalDays).toBe(2);
    expect(nextReview('good', 2, cfg).intervalDays).toBe(8); // 2 × 4 = 8
    expect(nextReview('good', 5, cfg).intervalDays).toBe(10); // capped
  });
  it('nextReviewDate adds the interval to today', () => {
    expect(nextReviewDate('good', 0, today)).toBe('2026-12-26');
    expect(nextReviewDate('again', 3, today)).toBe(today);
  });
});

describe('queueReason — why a word needs attention', () => {
  it('the forgotten flag outranks everything', () => {
    const w = word({ isFrequentlyForgotten: true });
    expect(queueReason(w, review({ nextReviewAt: addDaysStr(today, -1) }), today)).toBe('forgotten');
  });
  it('a lapsed next-review date is due', () => {
    expect(queueReason(word(), review({ nextReviewAt: today }), today)).toBe('due');
    expect(queueReason(word(), review({ nextReviewAt: addDaysStr(today, -2) }), today)).toBe('due');
  });
  it('a future next-review date is not due on its own', () => {
    expect(queueReason(word(), review({ nextReviewAt: addDaysStr(today, 1) }), today)).toBeNull();
  });
  it('hard and not yet learned lands in the queue', () => {
    expect(queueReason(word({ difficulty: 'hard' }), undefined, today)).toBe('hard');
  });
  it('hard but already learned does not', () => {
    expect(queueReason(word({ difficulty: 'hard', learningStatus: 'learned' }), undefined, today)).toBeNull();
  });
  it('a fresh unreviewed word counts as new inside the window', () => {
    const fresh = word({ learningDate: addDaysStr(today, -NEW_WORD_WINDOW_DAYS) });
    expect(queueReason(fresh, undefined, today)).toBe('new');
  });
  it('an unreviewed word past the window needs no attention', () => {
    const old = word({ learningDate: addDaysStr(today, -(NEW_WORD_WINDOW_DAYS + 1)) });
    expect(queueReason(old, undefined, today)).toBeNull();
  });
});

describe('buildQueue — alphabetical by word', () => {
  it('sorts every queued word A→Z regardless of reason', () => {
    const forgotten = word({ id: 'f', word: 'Abend', isFrequentlyForgotten: true, learningDate: '2026-12-01' });
    const due = word({ id: 'd', word: 'Auto', learningDate: '2026-12-01' });
    const dueNewer = word({ id: 'd2', word: 'Arbeit', learningDate: '2026-12-05' });
    const hard = word({ id: 'h', word: 'Buch', difficulty: 'hard', learningDate: '2026-12-10' });
    const fresh = word({ id: 'n', word: 'Zeit', learningDate: '2026-12-20' });
    const queue = buildQueue(
      [fresh, hard, dueNewer, forgotten, due],
      new Map([
        ['d', review({ wordId: 'd', nextReviewAt: today })],
        ['d2', review({ wordId: 'd2', nextReviewAt: today })],
      ]),
      today,
    );
    expect(queue.map((q) => q.word.id)).toEqual(['f', 'd2', 'd', 'h', 'n']);
    expect(queue.map((q) => q.reason)).toEqual(['forgotten', 'due', 'due', 'hard', 'new']);
  });
  it('excludes words that need no attention', () => {
    const learned = word({ id: 'ok', learningStatus: 'learned', learningDate: '2026-12-20' });
    expect(buildQueue([learned], new Map(), today)).toEqual([]);
  });
});
