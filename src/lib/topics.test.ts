import { describe, expect, it } from 'vitest';
import { buildTopicGroups, normalizeTopicLabel, topicKey } from './topics';
import type { LearningWord } from '@/types';

function word(over: Partial<LearningWord>): LearningWord {
  return {
    id: 'w1',
    userId: '',
    languageCode: 'de',
    cefrLevel: 'A1',
    letterKey: 'A',
    word: 'der Apfel',
    meaning: 'apple',
    exampleSentence: '',
    sentenceTranslation: '',
    difficulty: 'easy',
    isFrequentlyForgotten: false,
    learningStatus: 'not_learned',
    notes: '',
    topic: '',
    learningDate: '2026-12-26',
    srsStreak: 0,
    createdAt: '2026-12-26T00:00:00Z',
    updatedAt: '2026-12-26T00:00:00Z',
    ...over,
  };
}

describe('normalizeTopicLabel', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeTopicLabel('  Food   &  drink ')).toBe('Food & drink');
  });

  it('caps the label at 32 characters', () => {
    expect(normalizeTopicLabel('x'.repeat(40)).length).toBe(32);
  });

  it('rejects an empty or whitespace-only label', () => {
    expect(normalizeTopicLabel('   ')).toBe('');
    expect(normalizeTopicLabel('')).toBe('');
  });

  it('topicKey ignores casing, so case variants share an identity', () => {
    expect(topicKey('Abstract Concepts')).toBe(topicKey('abstract concepts'));
  });
});

describe('buildTopicGroups', () => {
  it('groups alphabetically by topic name, regardless of size', () => {
    const groups = buildTopicGroups([
      word({ id: '1', topic: 'Travel' }),
      word({ id: '2', topic: 'Food' }),
      word({ id: '3', topic: 'Food' }),
      word({ id: '4', topic: 'Food', letterKey: 'F' }),
      word({ id: '5', topic: 'Body' }),
    ], 'de');
    expect(groups.map((g) => [g.topic, g.words.length])).toEqual([
      ['Body', 1], ['Food', 3], ['Travel', 1],
    ]);
  });

  it('leaves out other languages and untopic words', () => {
    const groups = buildTopicGroups([
      word({ id: '1', topic: 'Food', languageCode: 'en' }),
      word({ id: '2', topic: '' }),
      word({ id: '3', topic: '  ' }),
    ], 'de');
    expect(groups).toEqual([]);
  });

  it('merges casing variants into one group, majority label wins', () => {
    const groups = buildTopicGroups([
      word({ id: '1', topic: 'Abstract Concepts' }),
      word({ id: '2', topic: 'abstract concepts' }),
      word({ id: '3', topic: 'Abstract Concepts' }),
    ], 'de');
    expect(groups).toHaveLength(1);
    expect(groups[0].topic).toBe('Abstract Concepts');
    expect(groups[0].words).toHaveLength(3);
  });

  it('sorts each group alphabetically by word', () => {
    const groups = buildTopicGroups([
      word({ id: 'old', topic: 'Food', word: 'die Banane', learningDate: '2026-12-20' }),
      word({ id: 'new', topic: 'Food', word: 'der Apfel', learningDate: '2026-12-26' }),
    ], 'de');
    expect(groups[0].words.map((w) => w.id)).toEqual(['new', 'old']);
  });
});
