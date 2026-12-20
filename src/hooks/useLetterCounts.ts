import { useMemo } from 'react';
import type { CefrLevel, LearningWord, LetterCount, LevelSummary } from '@/types';
import { CEFR_LEVELS } from '@/config/languages';

/** Per-letter + per-level word counts for one language, memoized. */
export function useLevelSummaries(words: LearningWord[], languageCode: string): Record<CefrLevel, LevelSummary> {
  return useMemo(() => {
    const out = Object.fromEntries(
      CEFR_LEVELS.map((l) => [l.id, { total: 0, learned: 0, letters: {} as Record<string, LetterCount> }]),
    ) as Record<CefrLevel, LevelSummary>;
    for (const w of words) {
      if (w.languageCode !== languageCode) continue;
      const bucket = out[w.cefrLevel];
      if (!bucket) continue;
      bucket.total += 1;
      if (w.learningStatus === 'learned') {
        bucket.learned += 1;
        bucket.letters[w.letterKey] = {
          count: (bucket.letters[w.letterKey]?.count ?? 0) + 1,
          learned: (bucket.letters[w.letterKey]?.learned ?? 0) + 1,
        };
      } else {
        bucket.letters[w.letterKey] = {
          count: (bucket.letters[w.letterKey]?.count ?? 0) + 1,
          learned: bucket.letters[w.letterKey]?.learned ?? 0,
        };
      }
    }
    return out;
  }, [words, languageCode]);
}
