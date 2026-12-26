import { describe, expect, it } from 'vitest';
import { dailyBuckets } from './analytics';
import type { LearningWord, WordReview } from '@/types';

const today = '2026-12-23';

function word(overrides: Partial<LearningWord> = {}): LearningWord {
  return {
    id: 'w1', userId: 'u1', languageCode: 'de', cefrLevel: 'A1', letterKey: 'A',
    word: 'Apfel', meaning: 'apple', exampleSentence: '', sentenceTranslation: '',
    difficulty: 'easy', isFrequentlyForgotten: false, learningStatus: 'learning',
    notes: '', topic: '', learningDate: today, srsStreak: 0,
    createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z',
    ...overrides,
  };
}

describe('dailyBuckets', () => {
  it('builds one bucket per day, oldest first', () => {
    const buckets = dailyBuckets(7, today, [], [], {});
    expect(buckets.map((b) => b.date)).toEqual([
      '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
      '2026-12-21', '2026-12-22', '2026-12-23',
    ]);
    expect(buckets.every((b) => b.words === 0 && b.reviews === 0 && b.studySec === 0)).toBe(true);
  });

  it('counts words on their learning date', () => {
    const buckets = dailyBuckets(3, today, [
      word({ id: 'a', learningDate: '2026-12-22' }),
      word({ id: 'b', learningDate: '2026-12-22' }),
      word({ id: 'c', learningDate: '2026-12-21' }),
    ], [], {});
    const byDate = new Map(buckets.map((b) => [b.date, b]));
    expect(byDate.get('2026-12-22')?.words).toBe(2);
    expect(byDate.get('2026-12-21')?.words).toBe(1);
    expect(byDate.get(today)?.words).toBe(0);
  });

  it('counts only reviews of the given words, on their reviewed day', () => {
    const mine = [word({ id: 'a' })];
    const reviews: WordReview[] = [
      { id: 'r1', userId: 'u1', wordId: 'a', rating: 'good', reviewedAt: `${today}T00:00:00.000Z`, nextReviewAt: '2026-12-26', createdAt: today },
      { id: 'r2', userId: 'u1', wordId: 'other-word', rating: 'good', reviewedAt: `${today}T00:00:00.000Z`, nextReviewAt: '2026-12-26', createdAt: today },
      { id: 'r3', userId: 'u1', wordId: 'a', rating: 'again', reviewedAt: '2026-12-01T00:00:00.000Z', nextReviewAt: '2026-12-01', createdAt: '2026-12-01' },
    ];
    const buckets = dailyBuckets(3, today, mine, reviews, {});
    const byDate = new Map(buckets.map((b) => [b.date, b]));
    expect(byDate.get(today)?.reviews).toBe(1); // own word only
    expect(byDate.get('2026-12-21')?.reviews).toBe(0); // outside window dropped
  });

  it('merges the study seconds into their day', () => {
    const buckets = dailyBuckets(3, today, [], [], { '2026-12-22': 90, [today]: 30 });
    const byDate = new Map(buckets.map((b) => [b.date, b]));
    expect(byDate.get('2026-12-22')?.studySec).toBe(90);
    expect(byDate.get(today)?.studySec).toBe(30);
  });
});
