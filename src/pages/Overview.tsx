import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight, BookOpen, BookOpenText, CheckCircle2, Clock, Flame, Lock, NotebookPen, Pencil, Plus, RotateCcw, Sparkles, Trash2,
} from 'lucide-react';
import { z } from 'zod';
import { getCefrLevel, getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { computeLevelAccess, normalizeWordKey } from '@/lib/levels';
import { latestReviewMap } from '@/services/db';
import { addDaysStr, computeStreak, daysSinceEpoch, formatDateLong, greetingKey, hourInTZ, todayInTZ } from '@/utils/dates';
import { fmt, fmtDuration, timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured } from '@/lib/ai';
import type { ActivityType, CefrLevel, LearningWord, QueueReason } from '@/types';
import { Badge, LangMark } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Card, CardHeader, CardTitle, EmptyState, Progress } from '@/components/ui/card';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { AiCoachCard } from '@/components/common/AiCoachCard';
import { AnalyticsStrip } from '@/components/common/AnalyticsStrip';
import { SwitcherHint } from '@/components/common/SwitcherHint';
import { LessonFirstCartoon } from '@/components/common/ModalCartoons';
import { LessonGateModal, buildGateQuiz, type GateQuestion } from '@/components/learning/LessonGateModal';
import { DayReading } from '@/components/learning/DayReading';
import { TrialStrip } from '@/components/subscription/TrialStrip';
import { useEntitlements } from '@/hooks/useEntitlements';

import { cn } from '@/utils/cn';

const ENCOURAGEMENTS = [
  'A few words a day quietly add up.',
  'Today’s words are tomorrow’s easy recall.',
  'Short and steady beats long and rare.',
  'Every review makes the next one light.',
  'Write it once, meet it again soon.',
];

/** Lesson-builder run state that must survive Overview unmounts — the
 *  workers keep generating while the user browses other pages, and the
 *  store-level progress UI shows it when they come back. */
type LessonLetterStatus = 'queued' | 'making' | 'done' | 'empty' | 'failed';
const lessonCancelRef = { current: false };
const lessonStatusRef = { current: {} as Record<string, LessonLetterStatus> };
const lessonGatePassedRef = { current: null as string | null };

const ACTIVITY_META: Record<ActivityType, { icon: React.ReactNode; key?: string; text?: string }> = {
  word_added: { icon: <Plus className="h-3.5 w-3.5" />, key: 'activity.added', text: 'Added “{word}”' },
  word_added_ai: { icon: <Sparkles className="h-3.5 w-3.5" />, key: 'activity.addedAi', text: 'Added “{word}” with AI' },
  word_updated: { icon: <Pencil className="h-3.5 w-3.5" />, key: 'activity.updated', text: 'Updated “{word}”' },
  word_deleted: { icon: <Trash2 className="h-3.5 w-3.5" />, key: 'activity.deleted', text: 'Deleted “{word}”' },
  word_learned: { icon: <CheckCircle2 className="h-3.5 w-3.5" />, key: 'activity.learned', text: 'Marked “{word}” as learned' },
  review: { icon: <RotateCcw className="h-3.5 w-3.5" />, key: 'activity.reviewed', text: 'Reviewed “{word}”' },
  system: { icon: <Clock className="h-3.5 w-3.5" /> },
};

const REASON_VARIANT: Record<QueueReason, 'reasonForgotten' | 'reasonDue' | 'reasonHard' | 'reasonNew'> = {
  forgotten: 'reasonForgotten',
  due: 'reasonDue',
  hard: 'reasonHard',
  new: 'reasonNew',
};

const GREETING_KEYS = {
  morning: { key: 'overview.greetingMorning', fallback: 'Good morning' },
  afternoon: { key: 'overview.greetingAfternoon', fallback: 'Good afternoon' },
  evening: { key: 'overview.greetingEvening', fallback: 'Good evening' },
} as const;

export default function Overview() {
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const words = useAppStore((s) => s.words);
  const reviews = useAppStore((s) => s.reviews);
  const activity = useAppStore((s) => s.activity);
  const saveWord = useAppStore((s) => s.saveWord);
  const pool = useAppStore((s) => s.pool);
  const removePoolWord = useAppStore((s) => s.removePoolWord);
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const navigate = useNavigate();
  const { t, language: uiLanguage } = useLocalization();
  const aiOk = useAiConfigured();
  const lessonRun = useAppStore((s) => s.lessonRun);
  const setLessonRun = useAppStore((s) => s.setLessonRun);
  const refreshActivity = useAppStore((s) => s.refreshActivity);
  const openPlans = useUiStore((s) => s.openPlans);
  const ent = useEntitlements();
  const making = lessonRun.making;
  const lessonStatus = lessonRun.statuses;
  const poolNote = lessonRun.note;
  const [gate, setGate] = useState<null | { variant: 'incomplete'; words: LearningWord[] } | { variant: 'quiz'; questions: GateQuestion[] }>(null);
  const [reading, setReading] = useState(false);
  const [readLockedOpen, setReadLockedOpen] = useState(false);
  const timeLabels = {
    justNow: t('time.justNow', 'just now'),
    minAgo: t('time.minAgo', '{n}m ago'),
    hourAgo: t('time.hourAgo', '{n}h ago'),
    yesterday: t('time.yesterday', 'yesterday'),
  };

  const lang = getLanguage(activeLanguageCode);
  const today = profile ? todayInTZ(profile.timeZone) : '';
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');

  const stats = useMemo(() => {
    if (!profile || !lang) return null;
    const mine = words.filter((w) => w.languageCode === lang.code);
    const latest = latestReviewMap(reviews);
    const queue = buildQueue(mine, latest, today);

    const activityDates = new Set<string>();
    for (const w of mine) activityDates.add(w.learningDate);
    const mineIds = new Set(mine.map((w) => w.id));
    for (const r of reviews) {
      if (mineIds.has(r.wordId) && r.reviewedAt) activityDates.add(r.reviewedAt);
    }

    return {
      mine,
      queue,
      totalWords: mine.length,
      learnedWords: mine.filter((w) => w.learningStatus === 'learned').length,
      wordsToday: mine.filter((w) => w.learningDate === today).length,
      streak: computeStreak(activityDates, today),
      // Study time follows the active language like every other card —
      // the tracker banks seconds under the language open at the time.
      studyTodaySec: settings.studyTime?.[lang.code]?.[today] || 0,
      studyTotalSec: Object.values(settings.studyTime?.[lang.code] ?? {}).reduce((sum, v) => sum + (v || 0), 0),
    };
  }, [profile, lang, words, reviews, settings, today]);

  const byLevel = useMemo(() => {
    if (!lang) return [];
    return (['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((level) => {
      const mine = words.filter((w) => w.languageCode === lang.code && w.cefrLevel === level);
      return {
        level,
        count: mine.length,
        learned: mine.filter((w) => w.learningStatus === 'learned').length,
      };
    });
  }, [words, lang]);

  // Level ladder from Settings targets: a generated lesson always lands on
  // the first level whose target is set but unmet; earlier levels with met
  // targets pass through, later ones are locked until then. With no targets
  // at all this is the level holding the most words (A1 on a fresh start).
  const access = useMemo(
    () => computeLevelAccess(words, lang?.code ?? '', settings.levelTargets),
    [words, lang, settings.levelTargets],
  );

  // Recent activity follows the active language, like every other Overview
  // section. New entries carry their languageCode on the schema field;
  // legacy rows written before the field existed are attributed through
  // their word — wordId first, then the logged word text for the rows
  // written before the read-back fix carried empty ids. An entry that
  // cannot prove it belongs to this language — pre-field deletions of
  // already-removed words, unmatched legacy rows — shows nowhere: showing
  // it under every language was the mix-up this filter exists to prevent.
  // Only system notes stay language-neutral.
  const langActivity = useMemo(() => {
    const langCode = lang?.code ?? '';
    const langById = new Map(words.map((w) => [w.id, w.languageCode]));
    const langsByText = new Map<string, Set<string>>();
    for (const w of words) {
      const key = w.word.trim();
      if (!key) continue;
      let langs = langsByText.get(key);
      if (!langs) { langs = new Set(); langsByText.set(key, langs); }
      langs.add(w.languageCode);
    }
    return activity.filter((a) => {
      if (a.type === 'system') return true;
      if (a.languageCode) return a.languageCode === langCode;
      const fromId = a.wordId ? langById.get(a.wordId) : undefined;
      if (fromId) return fromId === langCode;
      const langs = langsByText.get((a.detail ?? '').trim());
      if (langs && langs.size === 1) return langs.has(langCode);
      return false;
    });
  }, [activity, words, lang]);
  const targetLevel = access.lessonLevel;
  const levelTarget = settings.levelTargets[targetLevel] ?? 0;

  if (!profile || !lang || !stats) return null;

  // The chip's logic: today's learning against what is still LEFT of the
  // level target — (level target − total words already at the level, the
  // same count the sidebar shows). Reads "today's words / remaining"; when
  // nothing remains, the level shows as met.
  const totalAtLevel = stats.mine.filter((w) => w.cefrLevel === targetLevel).length;
  const todayAtLevel = stats.mine.filter((w) => w.learningDate === today && w.cefrLevel === targetLevel).length;
  const remainingAtLevel = levelTarget > 0 ? Math.max(0, levelTarget - totalAtLevel) : 0;

  const greetingSlot = greetingKey(hourInTZ(profile.timeZone));
  const greeting = t(GREETING_KEYS[greetingSlot].key, GREETING_KEYS[greetingSlot].fallback);

  // Reading practice is strictly TODAY'S lesson: a lesson made yesterday
  // never masquerades as "today". Before today's lesson exists the button
  // stays locked and clicking it tells the learner to build the lesson
  // first; it unlocks while a lesson is being built (words stream into the
  // reader live) and once today has AI-added words (activity proof).
  const readingWords = stats.mine.filter((w) => w.learningDate === today);
  const readingIds = new Set(readingWords.map((w) => w.id));
  const readingTexts = new Set(readingWords.map((w) => w.word));
  // Entries logged before the read-back fix carry wordId: "" — fall back to
  // the word text + today's date for those.
  const lessonMade = activity.some((a) => {
    if (a.type !== 'word_added_ai') return false;
    if (a.wordId && readingIds.has(a.wordId)) return true;
    return a.at.slice(0, 10) === today && readingTexts.has(a.detail);
  });
  const readReady = making || (readingWords.length > 0 && lessonMade);
  const readTodayBtn = (
    <Button
      variant="soft"
      title={readReady
        ? undefined
        : t('read.lockedTitle', 'Make today’s lesson first')}
      onClick={() => {
        if (readReady) {
          setReading(true);
          return;
        }
        setReadLockedOpen(true);
      }}
    >
      {readReady ? <BookOpenText className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      {t('read.button', 'Read today’s words')}
    </Button>
  );

  const continueToday = () => {
    const todays = stats.mine.filter((w) => w.learningDate === today);
    const target = todays[0] ?? stats.mine[0];
    if (!target) return;
    navigate(`/language/${lang.code}/${target.cefrLevel}/${encodeURIComponent(target.letterKey)}`);
  };

  /** Stop claiming new letters; in-flight ones finish (their words stay). */
  const cancelLesson = () => {
    lessonCancelRef.current = true;
    toast(t('overview.cancellingLesson', 'Stopping — words already created will stay.'));
  };

  /** "Make my lesson": every letter page of the active alphabet gets the
   *  Settings "Words per day" count of fresh words, filed under today's
   *  date row, at the working level. One gateway call per letter (the AI
   *  is told the exact letter), three calls in parallel, with live
   *  per-letter progress. Once words exist for today, this button becomes
   *  "Continue today's learning". */
  const makeMyLesson = async () => {
    // The plan gate runs before anything else — an expired trial opens the
    // Plans dialog (the gate there explains itself), it never reaches AI.
    if (!ent.canUseAi) {
      openPlans('trialEnded');
      return;
    }
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    // Gate: yesterday's lesson must be finished (every word learned) and a
    // quick check passed before a new lesson is generated. Once passed for
    // a given day it stays open for the rest of the session.
    const yesterday = addDaysStr(today, -1);
    if (lessonGatePassedRef.current !== yesterday) {
      const lessonWords = stats.mine.filter((w) => w.learningDate === yesterday);
      if (lessonWords.length > 0) {
        const unlearned = lessonWords.filter((w) => w.learningStatus !== 'learned');
        if (unlearned.length > 0) {
          setGate({ variant: 'incomplete', words: unlearned });
          return;
        }
        setGate({ variant: 'quiz', questions: buildGateQuiz(lessonWords, lessonWords) });
        return;
      }
    }
    const goal = settings.dailyGoal;
    setLessonRun({ note: null });
    const todayCount = new Map<string, number>();
    for (const w of stats.mine) {
      if (w.learningDate === today && w.cefrLevel === targetLevel) {
        todayCount.set(w.letterKey, (todayCount.get(w.letterKey) ?? 0) + 1);
      }
    }
    // My words first: captured words are the lesson's raw material. The AI
    // decides which letter page each belongs on, fills any missing details
    // and consumes the entry; leftovers (wrong level, full page) stay in the
    // pool for a later day. Only then does the AI generate whatever is still
    // missing on its own.
    const poolWords = pool.filter((p) => p.languageCode === lang.code);
    // The one-duplicate rule for the whole lesson run: every normalized word
    // already living in the vocabulary or waiting in My words. Both sets are
    // maintained as saves land, so no phase (pool placement or letter
    // workers) can file the same word twice — across every level and letter.
    const vocabKeys = new Set(stats.mine.map((w) => normalizeWordKey(w.word)));
    const poolKeys = new Set(poolWords.map((p) => normalizeWordKey(p.word)));
    let poolAdded = 0;
    if (poolWords.length > 0) {
      setLessonRun({ making: true });
      lessonCancelRef.current = false;
      setLessonRun({ note: t('mywords.poolWorking', 'My words…') });
      try {
        const poolSchema = z.array(z.object({
          word: z.string().min(1),
          letterKey: z.string().min(1),
          meaning: z.string().min(1),
          exampleSentence: z.string(),
          sentenceTranslation: z.string(),
          accept: z.boolean(),
        }));
        const placements = await chatJson(poolSchema, [
          { role: 'system', content: `You build daily vocabulary lessons for a ${lang.name} learner. Support language for meanings and translations: ${support.name}. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
          { role: 'user', content: `Today's lesson is for CEFR level ${targetLevel}. The learner captured these words in their "My words" list: ${poolWords.map((p) => `"${p.word}"${p.meaning.trim() ? ` (meaning: ${p.meaning.trim()})` : ''}`).join('; ')}. For each captured word decide accept=true if it is a real, common ${lang.name} word that fits a level-${targetLevel} learner, otherwise accept=false. For accepted words: letterKey (exactly one character — the letter the word starts with, ignoring articles like der/die/das, from this alphabet: ${lang.alphabet.map((l) => l.key).join('')}), meaning (in ${support.name}), exampleSentence (a SHORT natural sentence in ${lang.name}, max 8 words), sentenceTranslation (of that sentence, in ${support.name}). For accept=false objects give only word and accept. Output ONLY a JSON array, one object per captured word, keys: word, letterKey, meaning, exampleSentence, sentenceTranslation, accept.` },
        ], { maxTokens: 3000, temperature: 0.4, timeoutMs: 90000 });
        const byWord = new Map(poolWords.map((p) => [normalizeWordKey(p.word), p]));
        for (const pl of placements) {
          if (!pl.accept) continue;
          // Match by normalized key — the AI may drop or re-attach articles.
          const entry = byWord.get(normalizeWordKey(pl.word));
          if (!entry) continue;
          const letter = lang.alphabet.find((l) => l.key === pl.letterKey.trim().toUpperCase())
            ?? (entry.letterKey ? lang.alphabet.find((l) => l.key === entry.letterKey.toUpperCase()) : undefined)
            ?? lang.alphabet.find((l) => normalizeWordKey(entry.word).startsWith(l.key.toLowerCase()));
          if (!letter) continue;
          const wordText = pl.word.trim();
          const meaning = pl.meaning.trim();
          if (!wordText || !meaning) continue;
          const dedupeKey = normalizeWordKey(wordText);
          // Pool placement consumes a pool entry — only a word already
          // living in the vocabulary blocks it here (pool keys can't: the
          // entry being placed IS in the pool).
          if (vocabKeys.has(dedupeKey) || (todayCount.get(letter.key) ?? 0) >= goal) continue;
          vocabKeys.add(dedupeKey);
          try {
            await saveWord({
              word: wordText,
              meaning,
              exampleSentence: pl.exampleSentence.trim(),
              sentenceTranslation: pl.sentenceTranslation.trim(),
              notes: '',
              difficulty: 'medium',
              isFrequentlyForgotten: false,
              learningStatus: 'not_learned',
              cefrLevel: targetLevel,
              letterKey: letter.key,
            }, { languageCode: lang.code, level: targetLevel, letterKey: letter.key }, entry.source);
            await removePoolWord(entry.id);
            todayCount.set(letter.key, (todayCount.get(letter.key) ?? 0) + 1);
            poolAdded += 1;
          } catch { /* skip the failing word, keep the lesson going */ }
        }
        if (poolAdded > 0) setLessonRun({ note: t('overview.fromMyWords', '{n} from My words', { n: poolAdded }) });
        else setLessonRun({ note: null });
      } catch (poolErr) {
        console.error('[My words] pool placement failed:', poolErr);
        setLessonRun({ note: null });
        toast(t('overview.poolSkipped', 'My words could not be placed — building the lesson without them'));
      }
    }
    const plan = lang.alphabet
      .map((l) => ({ letter: l.key, need: Math.max(0, goal - (todayCount.get(l.key) ?? 0)) }))
      .filter((p) => p.need > 0);
    if (plan.length === 0) {
      setLessonRun({ making: false });
      setLessonRun({ note: null });
      if (poolAdded > 0) {
        toast.success(t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: poolAdded, level: targetLevel }));
      } else {
        toast(t('overview.lessonComplete', 'Today’s lesson is already complete'));
      }
      return;
    }
    setLessonRun({ making: true });
    lessonCancelRef.current = false;
    lessonStatusRef.current = Object.fromEntries(plan.map((p) => [p.letter, 'queued' as const]));
    setLessonRun({ statuses: lessonStatusRef.current });
    toast.info(t('overview.lessonStarted', 'Building today’s {level} lesson for {n} letter pages — a few minutes…', { n: plan.length, level: targetLevel }));
    const lessonSchema = z.array(z.object({
      word: z.string().min(1),
      meaning: z.string().min(1),
      exampleSentence: z.string(),
      sentenceTranslation: z.string(),
    }));
    let added = 0;
    let failed = 0;
    let emptyLetters = 0;
    const setLetterStatus = (letter: string, st: 'queued' | 'making' | 'done' | 'empty' | 'failed') => {
      lessonStatusRef.current = { ...lessonStatusRef.current, [letter]: st };
      setLessonRun({ statuses: lessonStatusRef.current });
    };
    const worker = async () => {
      for (;;) {
        if (lessonCancelRef.current) return;
        const job = plan.find((p) => lessonStatusRef.current[p.letter] === 'queued');
        if (!job) return;
        setLetterStatus(job.letter, 'making');
        try {
          const alreadyThere = stats.mine
            .filter((w) => w.letterKey === job.letter)
            .slice(0, 12)
            .map((w) => w.word);
          const raw = await chatJson(
            lessonSchema,
            [
              { role: 'system', content: `You build daily vocabulary lessons for a ${lang.name} learner collecting words under CEFR levels and alphabet letters. Support language for meanings and translations: ${support.name}. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
              { role: 'user', content: `Today's lesson is for the letter "${job.letter}" ONLY. Create exactly ${job.need} common, useful ${lang.name} words at CEFR level ${targetLevel}, every word starting with the letter "${job.letter}" (alphabet: ${lang.alphabet.map((l) => l.key).join('')}), no articles like der/die/das/le/la in the word itself. Words already saved under "${job.letter}" — do NOT repeat them or close variants: ${alreadyThere.length > 0 ? alreadyThere.join(', ') : '(none)'}. For each NEW word: word (starts with "${job.letter}"), meaning (in ${support.name}), exampleSentence (a SHORT natural sentence in ${lang.name}, max 8 words), sentenceTranslation (of that sentence, in ${support.name}). JSON array with keys word, meaning, exampleSentence, sentenceTranslation.` },
            ],
            { maxTokens: 2000, temperature: 0.5, timeoutMs: 90000 },
          );
          const fresh: { word: string; meaning: string; example: string; translation: string }[] = [];
          for (const r of raw) {
            const word = r.word.trim();
            const meaning = r.meaning.trim();
            if (!word || !meaning) continue;
            const dedupeKey = normalizeWordKey(word);
            // One-duplicate rule, run-wide: skip anything already in the
            // vocabulary, still waiting in My words, or filed by another
            // worker moments ago.
            if (vocabKeys.has(dedupeKey) || poolKeys.has(dedupeKey)) continue;
            vocabKeys.add(dedupeKey);
            fresh.push({ word, meaning, example: r.exampleSentence.trim(), translation: r.sentenceTranslation.trim() });
            if (fresh.length >= job.need) break;
          }
          if (fresh.length === 0) {
            // Not an error — some letters (Z, Q in German) simply have no
            // common words the model can offer. Shown as a neutral "–".
            // Keep this worker alive — it still has queued letters to do.
            emptyLetters += 1;
            setLetterStatus(job.letter, 'empty');
            continue;
          }
          let savedHere = 0;
          const saveOne = (f: { word: string; meaning: string; example: string; translation: string }) =>
            saveWord({
              word: f.word,
              meaning: f.meaning,
              exampleSentence: f.example,
              sentenceTranslation: f.translation,
              notes: '',
              difficulty: 'medium',
              isFrequentlyForgotten: false,
              learningStatus: 'not_learned',
              cefrLevel: targetLevel,
              letterKey: job.letter,
            }, { languageCode: lang.code, level: targetLevel, letterKey: job.letter }, 'ai');
          for (const f of fresh) {
            try {
              await saveOne(f);
              added += 1;
              savedHere += 1;
            } catch {
              // The gateway's WAF occasionally drops single requests
              // mid-burst (seen live: one word insert and one activity log
              // out of hundreds). One quiet retry after a short pause
              // usually gets it through.
              await new Promise((r) => setTimeout(r, 1500));
              try {
                await saveOne(f);
                added += 1;
                savedHere += 1;
              } catch { /* skip the failing word, keep the lesson going */ }
            }
          }
          if (savedHere === 0) {
            // The AI offered words but not one actually persisted — calling
            // this letter "done" would lie about the workspace's contents.
            failed += 1;
            setLetterStatus(job.letter, 'failed');
          } else {
            setLetterStatus(job.letter, 'done');
          }
        } catch {
          failed += 1;
          setLetterStatus(job.letter, 'failed');
          // One failed letter must not kill this worker — keep going.
          continue;
        }
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
      if (lessonCancelRef.current) {
        toast(t('overview.lessonCancelled', 'Lesson stopped — {n} words added. Run “Make my lesson” again to continue.', { n: added }));
      } else if (added === 0 && failed > 0 && emptyLetters === 0) {
        toast.error(t('overview.lessonNone', 'The AI could not build a lesson — try again'));
      } else {
        toast.success(emptyLetters > 0
          ? `${t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added + poolAdded, level: targetLevel })} · ${emptyLetters} ${t('overview.lettersNoWords', 'letters had no common words')}`
          : t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added + poolAdded, level: targetLevel }));
      }
    } catch (err) {
      toast.error(`${t('review.aiErr', 'AI request failed')} — ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setLessonRun({ making: false });
      // The run logged dozens of activity entries — pull the fresh list so
      // Recent activity tells the real story without a page refresh.
      void refreshActivity();
    }
  };

  /** Live lesson-builder strip (pool note + per-letter chips) — shared by
   *  the empty and non-empty Today's-learning states so streaming progress
   *  is visible on a brand-new workspace too. */
  const progressStrip = (poolNote || Object.keys(lessonStatus).length > 0) ? (
    <div className="flex flex-wrap gap-1" aria-live="polite">
      {poolNote ? (
        <span className={cn(
          'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold',
          poolNote.endsWith('…') ? 'animate-pulse border-accent bg-accent-soft text-accent-strong' : 'border-accent bg-accent-soft text-accent-strong',
        )}>
          {poolNote}
        </span>
      ) : null}
      {lang.alphabet.filter((l) => lessonStatus[l.key]).map((l) => {
        const st = lessonStatus[l.key];
        return (
          <span
            key={l.key}
            title={st === 'empty' ? t('overview.noWordsForLetter', 'No common words available for this letter') : undefined}
            className={cn(
              'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold',
              st === 'making' && 'animate-pulse border-accent bg-accent-soft text-accent-strong',
              st === 'done' && 'border-line bg-surface2 text-success-strong',
              st === 'failed' && 'border-line bg-surface2 text-danger-strong',
              st === 'empty' && 'border-line bg-surface2 text-fg3',
              st === 'queued' && 'border-line bg-surface2 text-fg3',
            )}
          >
            {l.key}
            {st === 'making' ? ' ⟳' : st === 'done' ? ' ✓' : st === 'failed' ? ' !' : st === 'empty' ? ' –' : ''}
          </span>
        );
      })}
    </div>
  ) : null;

  return (
    <section className="animate-page-in">
      <div className="mb-5 flex items-end justify-between gap-4 max-md:flex-col max-md:items-start max-md:gap-2">
        <div>
          <p className="text-[13px] font-semibold text-fg2">
            {formatDateLong(today, uiLanguage)}
          </p>
          <h1 className="mt-0.5 text-[28px] font-bold tracking-tight max-md:text-2xl">
            {greeting}, {profile.displayName.split(' ')[0]}
          </h1>
          <p className="mt-1.5 flex items-center gap-2 text-[14px] text-fg2">
            <LangMark mark={lang.mark} small />
            {t('overview.learning', 'Learning {lang}', { lang: lang.name })} — {t(`overview.enc${(Math.abs(daysSinceEpoch(today)) % ENCOURAGEMENTS.length) + 1}`, ENCOURAGEMENTS[Math.abs(daysSinceEpoch(today)) % ENCOURAGEMENTS.length])}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <LanguageSwitcher />
            <SwitcherHint />
          </div>
        </div>
      </div>

      <TrialStrip />

      <div className="mb-5 grid grid-cols-4 gap-3.5 max-lg:grid-cols-2 max-md:gap-2.5">
        <SummaryCard
          icon={<BookOpen className="h-[18px] w-[18px]" />}
          label={t('overview.wordsSaved', 'Words saved')}
          value={fmt(stats.totalWords)}
          sub={t('overview.markedLearned', '{n} marked as learned', { n: fmt(stats.learnedWords) })}
        />
        <SummaryCard
          icon={<RotateCcw className="h-[18px] w-[18px]" />}
          label={t('overview.toReview', 'To review')}
          value={fmt(stats.queue.length)}
          sub={stats.queue.length === 0
            ? t('overview.allCaughtUp', 'You’re all caught up')
            : t('overview.queueBreakdown', '{forgotten} forgotten · {due} due', {
              forgotten: stats.queue.filter((q) => q.reason === 'forgotten').length,
              due: stats.queue.filter((q) => q.reason === 'due').length,
            })}
        />
        <SummaryCard
          icon={<Flame className="h-[18px] w-[18px]" />}
          label={t('overview.streak', 'Learning streak')}
          value={fmt(stats.streak)}
          sub={stats.streak > 0
            ? t(stats.streak === 1 ? 'overview.streakDay' : 'overview.streakDays', '{n} days in a row', { n: fmt(stats.streak) })
            : t('overview.startStreak', 'Learn or review today to start one')}
        />
        <SummaryCard
          icon={<Clock className="h-[18px] w-[18px]" />}
          label={t('overview.studyTime', 'Study time')}
          value={fmtDuration(stats.studyTodaySec) ?? '0'}
          sub={stats.studyTotalSec > 0
            ? t('overview.studyTotal', '{total} in total', { total: fmtDuration(stats.studyTotalSec) ?? '' })
            : t('overview.studyHint', 'Tracked while Lexio is open')}
        />
      </div>

      <div className="mb-5">
        <AiCoachCard
          words={stats.mine}
          total={stats.totalWords}
          learned={stats.learnedWords}
          wordsToday={stats.wordsToday}
          queueForgotten={stats.queue.filter((q) => q.reason === 'forgotten').length}
          queueDue={stats.queue.filter((q) => q.reason === 'due').length}
          queueHard={stats.queue.filter((q) => q.reason === 'hard').length}
          queueNew={stats.queue.filter((q) => q.reason === 'new').length}
          streak={stats.streak}
          dailyGoal={settings.dailyGoal}
          language={lang}
        />
      </div>

      <div className="flex flex-col gap-4">
      <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {t('overview.todayTitle', 'Today’s learning')}
                <span
                  title={levelTarget > 0
                    ? (remainingAtLevel > 0
                      ? t('overview.todayRemainingProgress', 'Today’s words at this level — {remaining} still to learn toward the target', { remaining: fmt(remainingAtLevel) })
                      : t('overview.levelTargetMet', 'Level target reached — every target word learned'))
                    : t('overview.lessonLevelTitle', 'Today’s lesson level')}
                  className="inline-flex items-center rounded-md bg-accent-soft px-1.5 py-0.5 align-middle text-[11px] font-bold tracking-wide text-accent-strong"
                >
                  {targetLevel}
                  {levelTarget > 0 ? (
                    <span className="font-semibold opacity-80">
                      &nbsp;·&nbsp;{remainingAtLevel > 0 ? `${fmt(todayAtLevel)}/${fmt(remainingAtLevel)}` : '✓'}
                    </span>
                  ) : null}
                </span>
              </CardTitle>
              <span className="flex flex-wrap items-center justify-end gap-x-3 text-[13px] text-fg2">
                {levelTarget > 0 ? (
                  <span title={t('overview.levelTargetTitle', 'The word target set for this level in Settings')}>
                    {t('overview.levelTargetLabel', 'Level Target')}: <strong className="font-semibold text-fg">{fmt(levelTarget)}</strong>
                  </span>
                ) : null}
                <span>{formatDateLong(today, uiLanguage)}</span>
              </span>
            </CardHeader>
            {stats.totalWords === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-[22px] w-[22px]" />}
                title={t('overview.noWordsTitle', 'No words yet')}
                text={t('overview.noWordsText', 'Capture your first words in My words — a lesson builds from them.')}
                action={(
                  <div className="flex flex-col items-center gap-3">
                    {progressStrip ? <div className="flex justify-center">{progressStrip}</div> : null}
                    <div className="flex flex-wrap justify-center gap-2.5">
                      <Button onClick={() => void makeMyLesson()} disabled={making}>
                        <Sparkles className="h-4 w-4" />
                        {making
                          ? t('overview.makingLesson', 'Making {level} lesson… ({completed}/{total})', {
                              level: targetLevel,
                              completed: Object.values(lessonStatus).filter((s) => s === 'done').length,
                              total: Object.keys(lessonStatus).length,
                            })
                          : t('overview.makeMyLessonLevel', 'Make my {level} lesson', { level: targetLevel })}
                      </Button>
                      {making ? (
                        <Button variant="ghost" onClick={cancelLesson}>
                          {t('overview.cancelLesson', 'Cancel')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )}
              />
            ) : (
              <>
                <div className="flex flex-col gap-2 pb-2.5">
                  <div className="flex items-baseline gap-2.5 text-[14.5px]">
                    <strong>
                      {stats.wordsToday === 1
                        ? t('overview.wordTodayOne', '{n} word added today', { n: fmt(stats.wordsToday) })
                        : t('overview.wordTodayMany', '{n} words added today', { n: fmt(stats.wordsToday) })}
                    </strong>
                    <span className="text-fg2">
                      {stats.wordsToday >= settings.dailyGoal
                        ? t('overview.goalReached', 'Daily goal of {n} reached', { n: settings.dailyGoal })
                        : t('overview.goal', 'Daily goal: {n}', { n: settings.dailyGoal })}
                    </span>
                  </div>
                  <Progress value={stats.wordsToday} max={settings.dailyGoal} success={stats.wordsToday >= settings.dailyGoal} />
                </div>
                {progressStrip}
                <div className="flex flex-wrap gap-2.5 border-t border-dashed border-line pt-2.5">
                  {(() => {
                    // The lesson is "made" once every letter page holds its
                    // full "Words per day" count of today's words — counted
                    // at the lesson's own level, not mixed across levels.
                    const todayByLetter = new Map<string, number>();
                    for (const w of stats.mine) {
                      if (w.learningDate === today && w.cefrLevel === targetLevel) {
                        todayByLetter.set(w.letterKey, (todayByLetter.get(w.letterKey) ?? 0) + 1);
                      }
                    }
                    const allAtGoal = lang.alphabet.every((l) => (todayByLetter.get(l.key) ?? 0) >= settings.dailyGoal);
                    const hasFailed = Object.values(lessonStatus).includes('failed');
                    return allAtGoal && !making ? (
                      <Button onClick={continueToday}>
                        <ArrowRight className="h-4 w-4" />
                        {t('overview.continueToday', 'Continue today’s learning')}
                      </Button>
                    ) : (
                      <>
                        <Button onClick={() => void makeMyLesson()} disabled={making}>
                          <Sparkles className="h-4 w-4" />
                          {making
                            ? t('overview.makingLesson', 'Making {level} lesson… ({completed}/{total})', {
                                level: targetLevel,
                                completed: Object.values(lessonStatus).filter((s) => s === 'done').length,
                                total: Object.keys(lessonStatus).length,
                              })
                            : hasFailed
                              ? t('overview.tryAgain', 'Try again')
                              : t('overview.makeMyLessonLevel', 'Make my {level} lesson', { level: targetLevel })}
                        </Button>
                        {making ? (
                          <Button variant="ghost" onClick={cancelLesson}>
                            {t('overview.cancelLesson', 'Cancel')}
                          </Button>
                        ) : null}
                      </>
                    );
                  })()}
                  {readTodayBtn}
                  {/* Compact analytics: the last 14 days of words learned,
                      today's bar in accent, tooltips carry the breakdown. */}
                  <div className="ml-auto self-center hidden md:block">
                    <AnalyticsStrip
                      today={today}
                      dailyGoal={settings.dailyGoal}
                      words={stats.mine}
                      reviews={reviews}
                      studySec={settings.studyTime?.[lang.code] ?? {}}
                      locale={uiLanguage}
                    />
                  </div>
                </div>
              </>
            )}
          </Card>

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)] items-stretch gap-4 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4 [&>*]:h-full [&>*]:min-h-0 [&_>*.rounded-card]:flex [&_>*.rounded-card]:flex-col">
          <Card>
            <CardHeader>
              <CardTitle>{t('overview.byLevel', 'Vocabulary by level')}</CardTitle>
              <Link to="/settings" className="text-[13px] hover:underline">{t('overview.setTargets', 'Set targets')}</Link>
            </CardHeader>
            <div className="grid grid-cols-1 gap-0.5">
              {byLevel.map(({ level, count, learned }) => {
                const meta = getCefrLevel(level);
                const target = settings.levelTargets[level] ?? 0;
                const blocker = access.blockerFor(level);
                return (
                  <Link
                    key={level}
                    to={`/language/${lang.code}/${level}`}
                    className="grid grid-cols-[40px_minmax(0,1fr)_160px_150px] items-center gap-3 rounded-btn px-2.5 py-2 no-underline transition-colors hover:bg-surface2 max-md:grid-cols-[40px_minmax(0,1fr)_auto]"
                  >
                    <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">
                      {level}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      {blocker ? (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-fg3"
                          aria-label={t('overview.lockedHint', '{need} more words at {prev} to unlock {level}', { need: fmt(blocker.need), prev: blocker.level, level })}
                        />
                      ) : null}
                      <span className="truncate text-[13.5px] text-fg2">{t(`level.${level}`, meta?.label ?? level)}</span>
                    </span>
                    <span className="truncate text-[13px] tabular-nums">
                      {count > 0 ? (
                        <><strong>{fmt(count)}</strong><span className="text-fg2"> / {t('overview.learnedCount', '{n} learned', { n: fmt(learned) })}</span></>
                      ) : (
                        <span className="text-fg2">{t('overview.noWordsTitle', 'No words yet')}</span>
                      )}
                    </span>
                    {target > 0 ? (
                      <span className="flex items-center gap-2 max-md:hidden">
                        <Progress value={count} max={target} className="h-1.5 flex-1" />
                        <span className="whitespace-nowrap text-[10.5px] tabular-nums text-fg3">{fmt(count)}/{fmt(target)}</span>
                      </span>
                    ) : (
                      <span className="text-right text-xs text-fg2 max-md:hidden">{t('overview.noTarget', 'No target')}</span>
                    )}
                  </Link>
                );
              })}
            </div>
            <p className="mt-3 border-t border-dashed border-line pt-3 text-[12.5px] text-fg2">
              {t('overview.disclaimer', 'Personal vocabulary progress — word counts, not an official CEFR assessment.')}
            </p>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4 max-lg:order-first [&>*]:h-full [&>*]:min-h-0 [&_>*.rounded-card]:flex [&_>*.rounded-card]:flex-col">
          <Card>
            <CardHeader>
              <CardTitle>{t('overview.queueTitle', 'Review queue')}</CardTitle>
              <Link to="/review" className="text-[13px] hover:underline">{t('overview.viewAll', 'View all')}</Link>
            </CardHeader>
            {stats.queue.length === 0 ? (
              <EmptyState
                small
                tone="success"
                icon={<CheckCircle2 className="h-5 w-5" />}
                title={t('overview.queueEmptyTitle', 'All caught up')}
                text={t('overview.queueEmptyText', 'No forgotten, hard, or due words right now. Add a word or come back tomorrow.')}
              />
            ) : (
              <div className="-mx-2.5 -my-1.5">
                {stats.queue.slice(0, 6).map(({ word, reason }) => (
                  <button
                    key={word.id}
                    type="button"
                    title={t('overview.reviewThis', 'Review this word now')}
                    onClick={() => {
                      // Ratings persist — a lapsed trial opens Plans instead.
                      if (!ent.canCapture) { openPlans('trialEnded'); return; }
                      openReviewSession([word], t('overview.quickReview', 'Quick review'));
                    }}
                    className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left transition-colors hover:bg-surface2"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[14px] font-semibold">{word.word}</span>
                      <span className="truncate text-[12.5px] text-fg2">{word.meaning}</span>
                    </span>
                    <Badge variant={REASON_VARIANT[reason]} className="ml-auto shrink-0">
                      {t(`queue.${reason}`, QUEUE_REASONS[reason])}
                    </Badge>
                    <span className="shrink-0 text-fg3"><RotateCcw className="h-[15px] w-[15px]" /></span>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {gate ? (
        <LessonGateModal
          variant={gate.variant}
          level={targetLevel}
          unlearned={gate.variant === 'incomplete' ? gate.words : undefined}
          questions={gate.variant === 'quiz' ? gate.questions : undefined}
          onAllLearned={() => {
            const yesterday = addDaysStr(today, -1);
            const lessonWords = words.filter((w) => w.languageCode === lang.code && w.learningDate === yesterday);
            setGate({ variant: 'quiz', questions: buildGateQuiz(lessonWords, lessonWords) });
          }}
          onPass={() => {
            lessonGatePassedRef.current = addDaysStr(today, -1);
            setGate(null);
            void makeMyLesson();
          }}
          onClose={() => setGate(null)}
        />
      ) : null}

      {reading ? (
        <DayReading
          open={reading}
          onOpenChange={setReading}
          words={readingWords}
          language={lang}
          title={t('read.title', 'Read today’s words')}
          dateLabel={formatDateLong(today, uiLanguage)}
        />
      ) : null}

      {/* Locked reading: the lesson-first explainer — a quiet modal, not a
          toast, so the rule lands with the weight it deserves. "Got it"
          closes it and the learner is right back in the flow. */}
      {readLockedOpen ? (
        <Dialog open={readLockedOpen} onOpenChange={setReadLockedOpen}>
          <DialogContent size="sm">
            <DialogHeader
              title={t('read.lockedTitle', 'Make today’s lesson first')}
              onClose={() => setReadLockedOpen(false)}
            />
            <DialogBody>
              <div className="flex items-center gap-3.5">
                <LessonFirstCartoon />
                <p className="text-[13.5px] leading-relaxed text-fg2">
                  {t('read.lockedBody', 'The reading page shows today’s lesson words. Once the lesson is built, this button opens straight into them — word by word, with meanings and examples.')}
                </p>
              </div>
            </DialogBody>
            <DialogFooter className="justify-end">
              <Button onClick={() => setReadLockedOpen(false)}>
                {t('action.gotIt', 'Got it')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      <Card>
            <CardHeader>
              <CardTitle>{t('overview.activityTitle', 'Recent activity')}</CardTitle>
            </CardHeader>
            {langActivity.length === 0 ? (
              <EmptyState
                small
                icon={<Clock className="h-5 w-5" />}
                title={t('overview.activityEmptyTitle', 'No activity yet')}
                text={t('overview.activityEmptyText', 'Added words, edits, and reviews will show up here.')}
              />
            ) : (
              <div>
                {langActivity.slice(0, 8).map((a) => {
                  const meta = ACTIVITY_META[a.type] ?? ACTIVITY_META.system;
                  const label = meta.key
                    ? t(meta.key, meta.text ?? a.detail, { word: a.detail })
                    : a.detail;
                  return (
                    <div key={a.id} className="flex items-center gap-2.5 border-b border-line px-1 py-1.5 text-[13.5px] last:border-b-0">
                      <span className="flex shrink-0 text-fg3">{meta.icon}</span>
                      <span className="min-w-0 flex-1">{label}</span>
                      <span className="shrink-0 text-xs text-fg3">{timeAgo(a.at, timeLabels)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
      </div>
    </section>
  );
}

function SummaryCard({ icon, label, value, sub }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="h-full rounded-card border border-line bg-surface p-4 transition-all md:px-[18px]">
      <div className="flex items-center gap-2 text-fg2">
        <span className="flex text-accent-strong">{icon}</span>
        <span className="text-[12.5px] font-semibold">{label}</span>
      </div>
      <p className="mt-2.5 text-[27px] font-bold tabular-nums tracking-tight max-md:text-[22px]">{value}</p>
      <p className="mt-0.5 text-[12.5px] text-fg2">{sub ?? ''}</p>
    </div>
  );
}
