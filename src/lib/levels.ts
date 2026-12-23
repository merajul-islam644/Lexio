/** CEFR progression: per-level word-count targets from Settings decide which
 *  levels are unlocked. A level is locked while any EARLIER level with a set
 *  target still sits below its target — so lessons stay serial (A1 → A2 → B1
 *  → …) without depending on session state. Levels without a target never
 *  block. Manual adds stay open at every level; only generated lessons follow
 *  the ladder. */
import type { AppSettings, CefrLevel, LearningWord, PoolWord } from '@/types';

export const CEFR_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export interface LevelBlocker {
  /** The earlier level still short of its target. */
  level: CefrLevel;
  /** How many more words it needs. */
  need: number;
}

export interface LevelAccess {
  counts: Record<CefrLevel, number>;
  locked: Record<CefrLevel, boolean>;
  /** Where a generated lesson lands: the first level whose target is set but
   *  unmet; with no targets at all, the level holding the most words (A1 on a
   *  fresh start) — the pre-target behavior. */
  lessonLevel: CefrLevel;
  /** When `level` is locked, the earlier level blocking it and its shortfall. */
  blockerFor: (level: CefrLevel) => LevelBlocker | null;
}

export function computeLevelAccess(
  words: LearningWord[],
  langCode: string,
  targets: AppSettings['levelTargets'],
): LevelAccess {
  const counts = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } as Record<CefrLevel, number>;
  for (const w of words) {
    if (w.languageCode === langCode) counts[w.cefrLevel] = (counts[w.cefrLevel] ?? 0) + 1;
  }
  const targetOf = (level: CefrLevel) => Math.max(0, targets[level] ?? 0);
  const findBlocker = (level: CefrLevel): LevelBlocker | null => {
    const at = CEFR_ORDER.indexOf(level);
    for (let j = 0; j < at; j++) {
      const prev = CEFR_ORDER[j];
      const target = targetOf(prev);
      if (target > 0 && counts[prev] < target) return { level: prev, need: target - counts[prev] };
    }
    return null;
  };
  const locked = {} as Record<CefrLevel, boolean>;
  for (const level of CEFR_ORDER) locked[level] = findBlocker(level) !== null;

  let lessonLevel: CefrLevel | null = null;
  for (const level of CEFR_ORDER) {
    const target = targetOf(level);
    if (target > 0 && counts[level] < target) { lessonLevel = level; break; }
  }
  if (!lessonLevel) {
    let best: CefrLevel = 'A1';
    let bestCount = -1;
    for (const level of CEFR_ORDER) {
      if (counts[level] > bestCount) { best = level; bestCount = counts[level]; }
    }
    lessonLevel = best;
  }
  return { counts, locked, lessonLevel, blockerFor: findBlocker };
}

/** Duplicate key for word comparisons: articles stripped, punctuation and
 *  case folded — "der Apfel" and "Apfel" are the same word, wherever they
 *  live (pool validation, lesson dedupe). */
export function normalizeWordKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/^(der|die|das|ein|eine|einen|dem|den)\s+/u, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ExistingCapture =
  | { where: 'lesson'; word: LearningWord }
  | { where: 'pool'; word: PoolWord };

/**
 * The ONE duplicate rule for every capture path — manual form, AI lesson
 * builder, AI imports, edits: the same normalized word may exist at most
 * once across ALL levels, ALL letters and My words. Pool entries win the
 * "already waiting" report; the vocabulary hit reports its exact placement
 * (level + letter) so the UI can always say where the word already lives.
 */
export function findExistingCapture(
  text: string,
  languageCode: string,
  words: LearningWord[],
  pool: PoolWord[],
): ExistingCapture | null {
  const key = normalizeWordKey(text);
  if (!key) return null;
  const inLesson = words.find((w) => w.languageCode === languageCode && normalizeWordKey(w.word) === key);
  if (inLesson) return { where: 'lesson', word: inLesson };
  const inPool = pool.find((p) => p.languageCode === languageCode && normalizeWordKey(p.word) === key);
  if (inPool) return { where: 'pool', word: inPool };
  return null;
}
