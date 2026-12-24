import { describe, expect, it } from 'vitest';
import { computeLevelAccess, findExistingCapture, normalizeWordKey } from './levels';
import type { LearningWord, PoolWord } from '@/types';

function word(overrides: Partial<LearningWord> = {}): LearningWord {
  return {
    id: 'w1', userId: 'u1', languageCode: 'de', cefrLevel: 'A1', letterKey: 'A',
    word: 'Apfel', meaning: 'apple', exampleSentence: '', sentenceTranslation: '',
    difficulty: 'easy', isFrequentlyForgotten: false, learningStatus: 'learning',
    notes: '', learningDate: '2026-12-22', srsStreak: 0,
    createdAt: '2026-12-22T00:00:00Z', updatedAt: '2026-12-22T00:00:00Z',
    ...overrides,
  };
}

function pool(overrides: Partial<PoolWord> = {}): PoolWord {
  return {
    id: 'p1', languageCode: 'de', word: 'Buch', meaning: '', exampleSentence: '',
    sentenceTranslation: '', source: 'user', cefrLevel: '', letterKey: '',
    difficulty: '', notes: '', addedAt: '2026-12-22T00:00:00Z',
    ...overrides,
  };
}

describe('normalizeWordKey — the duplicate key', () => {
  it('strips German articles, punctuation, case and extra spaces', () => {
    expect(normalizeWordKey('der Apfel')).toBe('apfel');
    expect(normalizeWordKey('Das Buch!')).toBe('das buch'.replace('das ', ''));
    expect(normalizeWordKey('Über-Mutter')).toBe('über mutter');
    expect(normalizeWordKey('  Weg   weiser ')).toBe('weg weiser');
  });
  it('folds differently capitalized variants together', () => {
    expect(normalizeWordKey('ÄPFEL')).toBe(normalizeWordKey('äpfel'));
  });
  it('keeps a bare article-less word untouched', () => {
    expect(normalizeWordKey('Arbeit')).toBe('arbeit');
  });
});

describe('computeLevelAccess — the serial level ladder', () => {
  it('counts only the given language', () => {
    const access = computeLevelAccess(
      [word({ cefrLevel: 'A1' }), word({ cefrLevel: 'B1' }), word({ languageCode: 'en', cefrLevel: 'A1' })],
      'de', {},
    );
    expect(access.counts.A1).toBe(1);
    expect(access.counts.B1).toBe(1);
    expect(access.counts.A2).toBe(0);
  });

  it('with no targets nothing is locked and lessons follow the fullest level', () => {
    const access = computeLevelAccess([word({ cefrLevel: 'B1' }), word({ cefrLevel: 'B1' })], 'de', {});
    for (const level of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const) {
      expect(access.locked[level]).toBe(false);
    }
    expect(access.lessonLevel).toBe('B1');
  });

  it('a fresh start lands lessons on A1', () => {
    expect(computeLevelAccess([], 'de', {}).lessonLevel).toBe('A1');
  });

  it('an unmet earlier target locks every later level', () => {
    const words = Array.from({ length: 5 }, (_, i) => word({ id: `w${i}`, cefrLevel: 'A1' }));
    const access = computeLevelAccess(words, 'de', { A1: 10 });
    expect(access.locked.A1).toBe(false);
    expect(access.locked.A2).toBe(true);
    expect(access.blockerFor('B1')).toEqual({ level: 'A1', need: 5 });
    expect(access.lessonLevel).toBe('A1');
  });

  it('a met target passes the ladder on to the next', () => {
    const words = Array.from({ length: 10 }, (_, i) => word({ id: `w${i}`, cefrLevel: 'A1' }))
      .concat([word({ id: 'a2', cefrLevel: 'A2' })]);
    const access = computeLevelAccess(words, 'de', { A1: 10, A2: 5 });
    expect(access.locked.A2).toBe(false);
    expect(access.locked.B1).toBe(true);
    expect(access.blockerFor('B1')).toEqual({ level: 'A2', need: 4 });
    expect(access.lessonLevel).toBe('A2');
  });

  it('levels without a target never block, but an unmet target locks every later level', () => {
    const words = [word({ cefrLevel: 'A2' })];
    const access = computeLevelAccess(words, 'de', { B2: 20 });
    expect(access.locked.A1).toBe(false);
    expect(access.locked.B1).toBe(false);
    // B2's own unmet target never blocks B2 itself…
    expect(access.locked.B2).toBe(false);
    // …but it locks everything after it in the ladder.
    expect(access.locked.C1).toBe(true);
    expect(access.locked.C2).toBe(true);
    // No earlier target is unmet, so generated lessons land on B2.
    expect(access.lessonLevel).toBe('B2');
  });
});

describe('findExistingCapture — the ONE duplicate rule', () => {
  it('reports a vocabulary hit with its placement', () => {
    const w = word({ word: 'der Apfel', cefrLevel: 'A1', letterKey: 'A' });
    const hit = findExistingCapture('Apfel', 'de', [w], []);
    expect(hit?.where).toBe('lesson');
    expect(hit?.word.cefrLevel).toBe('A1');
  });
  it('reports a pool hit when only the pool holds it', () => {
    const hit = findExistingCapture('das Buch', 'de', [], [pool({ word: 'Buch' })]);
    expect(hit?.where).toBe('pool');
  });
  it('the vocabulary wins when both hold the word', () => {
    const hit = findExistingCapture('Buch', 'de', [word({ word: 'das Buch' })], [pool({ word: 'Buch' })]);
    expect(hit?.where).toBe('lesson');
  });
  it('ignores the same word in another learning language', () => {
    expect(findExistingCapture('Apfel', 'en', [word({ languageCode: 'de' })], [])).toBeNull();
  });
  it('ignores an empty query', () => {
    expect(findExistingCapture('   ', 'de', [word()], [])).toBeNull();
  });
});
