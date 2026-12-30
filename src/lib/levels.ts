/** CEFR progression: the ladder is serial BY DEFAULT — a level opens only
 *  once the level before it is DONE, and done means three things: the level
 *  actually holds words (an empty level is never done, so the chain cannot
 *  cascade through levels nobody has studied), every target set on it is
 *  met, and not a single word in it is still unlearned. Because each level
 *  gates the next, A1's completion opens only A2, and so on down. Manual
 *  adds stay open at every level; only generated lessons follow the
 *  ladder. */
import type { AppSettings, CefrLevel, LearningWord, PoolWord } from '@/types';

export const CEFR_ORDER: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** The curriculum targets — fixed per-level word goals, not official CEFR
 *  requirements (CEFR itself mandates no word counts): 1,000 new words for
 *  each of A1–B1, 1,500 for B2–C1 and 2,000 for C2 — 8,000 across the full
 *  ladder. These drive the serial ladder and every count/target display;
 *  they are not user-editable. */
export const CURRICULUM_LEVEL_TARGETS: Record<CefrLevel, number> = {
  A1: 1000,
  A2: 1000,
  B1: 1000,
  B2: 1500,
  C1: 1500,
  C2: 2000,
};

export interface LevelBlocker {
  /** The earlier level still holding the ladder. */
  level: CefrLevel;
  /** How many more words its target needs — 0 when the count is there but the learning is not. */
  need: number;
  /** How many of its words are not yet marked as learned. */
  unlearned: number;
  /** True when it holds no words at all — the default serial rule: it must be started before the next level opens. */
  empty: boolean;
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
  const unlearned = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } as Record<CefrLevel, number>;
  for (const w of words) {
    if (w.languageCode !== langCode) continue;
    counts[w.cefrLevel] = (counts[w.cefrLevel] ?? 0) + 1;
    if (w.learningStatus !== 'learned') unlearned[w.cefrLevel] = (unlearned[w.cefrLevel] ?? 0) + 1;
  }
  const targetOf = (level: CefrLevel) => Math.max(0, targets[level] ?? 0);
  // A level is "done" — it lets the next one open — only when it actually
  // holds words (the default serial rule), every target set on it is met,
  // and not a single word in it is still unlearned.
  const isDone = (level: CefrLevel): boolean =>
    counts[level] > 0
    && (targetOf(level) === 0 || counts[level] >= targetOf(level))
    && unlearned[level] === 0;
  const findBlocker = (level: CefrLevel): LevelBlocker | null => {
    const at = CEFR_ORDER.indexOf(level);
    for (let j = 0; j < at; j++) {
      const prev = CEFR_ORDER[j];
      if (isDone(prev)) continue;
      const target = targetOf(prev);
      return {
        level: prev,
        empty: counts[prev] === 0,
        need: target > 0 ? Math.max(0, target - counts[prev]) : 0,
        unlearned: unlearned[prev],
      };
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

/** Minimal shape of the i18n translator, so the blocker's message is worded
 *  once, next to the rule that produces it, instead of being re-derived in
 *  every surface that shows a lock. */
export type BlockerTranslate = (
  key: string,
  fallback?: string,
  vars?: Record<string, string | number>,
) => string;

/** The one-line hint for a blocker — the lock's tooltip, aria text and the
 *  level pages' locked hint. Names both halves of the gate: the words still
 *  short of the target and the words still not learned. */
export function blockerHint(blocker: LevelBlocker, t: BlockerTranslate): string {
  if (blocker.empty) {
    return t('overview.lockedHintEmpty', '{prev} has no words yet — {level} opens once it holds words and all of them are learned', {
      prev: blocker.level, level: blocker.level,
    });
  }
  if (blocker.need > 0 && blocker.unlearned > 0) {
    return t('overview.lockedHintBoth', '{need} more words and {n} unlearned words at {prev} to unlock {level}', {
      need: blocker.need, n: blocker.unlearned, prev: blocker.level, level: blocker.level,
    });
  }
  if (blocker.need > 0) {
    return t('overview.lockedHint', '{need} more words at {prev} to unlock {level}', {
      need: blocker.need, prev: blocker.level, level: blocker.level,
    });
  }
  return t('overview.lockedHintLearned', '{n} words at {prev} still need to be marked as learned to unlock {level}', {
    n: blocker.unlearned, prev: blocker.level, level: blocker.level,
  });
}

/** The explainer paragraph for a locked level — the sidebar's modal and the
 *  level pages' locked state share it. */
export function blockerStory(blocker: LevelBlocker, level: CefrLevel, t: BlockerTranslate): string {
  return t('sidebar.lockedModalIntro', 'To learn {level}, finish {prev} first — {hint}. Levels move in order: A1 → A2 → B1 → …', {
    level, prev: blocker.level, hint: blockerHint(blocker, t),
  });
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
  /** When set, a pool hit only counts at the SAME level: a word captured
   *  for another level waits for that level's lesson and must not block
   *  this level's creation (live-proven: a Café captured at A2 kept
   *  blocking the A1 lesson's Café for letter C). */
  level?: string,
): ExistingCapture | null {
  const key = normalizeWordKey(text);
  if (!key) return null;
  const inLesson = words.find((w) => w.languageCode === languageCode && normalizeWordKey(w.word) === key);
  if (inLesson) return { where: 'lesson', word: inLesson };
  const inPool = pool.find((p) => p.languageCode === languageCode && normalizeWordKey(p.word) === key);
  if (inPool && (!level || (inPool.cefrLevel ?? '') === level)) return { where: 'pool', word: inPool };
  return null;
}
