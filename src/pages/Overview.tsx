import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Search,
  ArrowRight, BookOpen, CheckCircle2, Clock, Flame, Lock, Pencil, Plus, RotateCcw, Sparkles, Trash2,
} from 'lucide-react';
import { z } from 'zod';
import { getCefrLevel, getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { computeLevelAccess } from '@/lib/levels';
import { latestReviewMap } from '@/services/db';
import { addDaysStr, computeStreak, daysSinceEpoch, formatDateLong, greetingKey, hourInTZ, todayInTZ } from '@/utils/dates';
import { fmt, fmtDuration, timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured } from '@/lib/ai';
import type { ActivityType, CefrLevel, LearningWord, QueueReason } from '@/types';
import { Badge, LangMark } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, EmptyState, Progress } from '@/components/ui/card';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { AiCoachCard } from '@/components/common/AiCoachCard';
import { SwitcherHint } from '@/components/common/SwitcherHint';
import { LessonGateModal, buildGateQuiz, type GateQuestion } from '@/components/learning/LessonGateModal';

import { cn } from '@/utils/cn';

const ENCOURAGEMENTS = [
  'A few words a day quietly add up.',
  'Today’s words are tomorrow’s easy recall.',
  'Short and steady beats long and rare.',
  'Every review makes the next one light.',
  'Write it once, meet it again soon.',
];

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
  const openWordForm = useAppStore((s) => s.openWordForm);
  const saveWord = useAppStore((s) => s.saveWord);
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const navigate = useNavigate();
  const { t } = useLocalization();
  const aiOk = useAiConfigured();
  const [making, setMaking] = useState(false);
  const cancelRef = useRef(false);
  const [gate, setGate] = useState<null | { variant: 'incomplete'; words: LearningWord[] } | { variant: 'quiz'; questions: GateQuestion[] }>(null);
  const gatePassedRef = useRef<string | null>(null);
  const lessonStatusRef = useRef<Record<string, 'queued' | 'making' | 'done' | 'empty' | 'failed'>>({});
  const [lessonStatus, setLessonStatus] = useState<Record<string, 'queued' | 'making' | 'done' | 'empty' | 'failed'>>({});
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
      studyTodaySec: settings.studyTime?.[today] || 0,
      studyTotalSec: Object.values(settings.studyTime ?? {}).reduce((sum, v) => sum + (v || 0), 0),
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
  const targetLevel = access.lessonLevel;
  const levelTarget = settings.levelTargets[targetLevel] ?? 0;
  const levelCount = byLevel.find((b) => b.level === targetLevel)?.count ?? 0;

  if (!profile || !lang || !stats) return null;

  const greetingSlot = greetingKey(hourInTZ(profile.timeZone));
  const greeting = t(GREETING_KEYS[greetingSlot].key, GREETING_KEYS[greetingSlot].fallback);

  const continueToday = () => {
    const todays = stats.mine.filter((w) => w.learningDate === today);
    const target = todays[0] ?? stats.mine[0];
    if (!target) return;
    navigate(`/language/${lang.code}/${target.cefrLevel}/${encodeURIComponent(target.letterKey)}`);
  };

  /** Stop claiming new letters; in-flight ones finish (their words stay). */
  const cancelLesson = () => {
    cancelRef.current = true;
    toast(t('overview.cancellingLesson', 'Stopping — words already created will stay.'));
  };

  const openDefaultWordForm = () => {
    openWordForm({
      languageCode: lang.code,
      level: 'A1',
      letterKey: lang.alphabet[0]?.key ?? 'A',
    });
  };

  /** "Make my lesson": every letter page of the active alphabet gets the
   *  Settings "Words per day" count of fresh words, filed under today's
   *  date row, at the working level. One gateway call per letter (the AI
   *  is told the exact letter), three calls in parallel, with live
   *  per-letter progress. Once words exist for today, this button becomes
   *  "Continue today's learning". */
  const makeMyLesson = async () => {
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    // Gate: yesterday's lesson must be finished (every word learned) and a
    // quick check passed before a new lesson is generated. Once passed for
    // a given day it stays open for the rest of the session.
    const yesterday = addDaysStr(today, -1);
    if (gatePassedRef.current !== yesterday) {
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
    const todayCount = new Map<string, number>();
    for (const w of stats.mine) {
      if (w.learningDate === today && w.cefrLevel === targetLevel) {
        todayCount.set(w.letterKey, (todayCount.get(w.letterKey) ?? 0) + 1);
      }
    }
    const plan = lang.alphabet
      .map((l) => ({ letter: l.key, need: Math.max(0, goal - (todayCount.get(l.key) ?? 0)) }))
      .filter((p) => p.need > 0);
    if (plan.length === 0) {
      toast(t('overview.lessonComplete', 'Today’s lesson is already complete'));
      return;
    }
    setMaking(true);
    cancelRef.current = false;
    lessonStatusRef.current = Object.fromEntries(plan.map((p) => [p.letter, 'queued' as const]));
    setLessonStatus(lessonStatusRef.current);
    toast.info(t('overview.lessonStarted', 'Building today’s {level} lesson for {n} letter pages — a few minutes…', { n: plan.length, level: targetLevel }));
    const existing = new Set(stats.mine.map((w) => `${w.cefrLevel}|${w.letterKey}|${w.word.toLowerCase()}`));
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
      setLessonStatus(lessonStatusRef.current);
    };
    const worker = async () => {
      for (;;) {
        if (cancelRef.current) return;
        const job = plan.find((p) => lessonStatusRef.current[p.letter] === 'queued');
        if (!job) return;
        setLetterStatus(job.letter, 'making');
        try {
          const raw = await chatJson(
            lessonSchema,
            [
              { role: 'system', content: `You build daily vocabulary lessons for a ${lang.name} learner collecting words under CEFR levels and alphabet letters. Support language for meanings and translations: ${support.name}.` },
              { role: 'user', content: `Today's lesson is for the letter "${job.letter}" ONLY. Create exactly ${job.need} common, useful ${lang.name} words at CEFR level ${targetLevel}, every word starting with the letter "${job.letter}" (alphabet: ${lang.alphabet.map((l) => l.key).join('')}), no articles like der/die/das/le/la in the word itself, no duplicates. For each: word (starts with "${job.letter}"), meaning (in ${support.name}), exampleSentence (natural everyday sentence in ${lang.name}), sentenceTranslation (of that sentence, in ${support.name}). JSON array with keys word, meaning, exampleSentence, sentenceTranslation.` },
            ],
            { maxTokens: 1500, temperature: 0.5, timeoutMs: 90000 },
          );
          const fresh: { word: string; meaning: string; example: string; translation: string }[] = [];
          for (const r of raw) {
            const word = r.word.trim();
            const meaning = r.meaning.trim();
            if (!word || !meaning) continue;
            const dedupeKey = `${targetLevel}|${job.letter}|${word.toLowerCase()}`;
            if (existing.has(dedupeKey)) continue;
            existing.add(dedupeKey);
            fresh.push({ word, meaning, example: r.exampleSentence.trim(), translation: r.sentenceTranslation.trim() });
            if (fresh.length >= job.need) break;
          }
          if (fresh.length === 0) {
            // Not an error — some letters (Z, Q in German) simply have no
            // common words the model can offer. Shown as a neutral "–".
            emptyLetters += 1;
            setLetterStatus(job.letter, 'empty');
            return;
          }
          for (const f of fresh) {
            try {
              await saveWord({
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
              added += 1;
            } catch { /* skip the failing word, keep the lesson going */ }
          }
          setLetterStatus(job.letter, 'done');
        } catch {
          failed += 1;
          setLetterStatus(job.letter, 'failed');
        }
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
      if (cancelRef.current) {
        toast(t('overview.lessonCancelled', 'Lesson stopped — {n} words added. Run “Make my lesson” again to continue.', { n: added }));
      } else if (added === 0 && failed > 0 && emptyLetters === 0) {
        toast.error(t('overview.lessonNone', 'The AI could not build a lesson — try again'));
      } else {
        toast.success(emptyLetters > 0
          ? `${t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added, level: targetLevel })} · ${emptyLetters} ${t('overview.lettersNoWords', 'letters had no common words')}`
          : t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added, level: targetLevel }));
      }
    } catch (err) {
      toast.error(`${t('review.aiErr', 'AI request failed')} — ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setMaking(false);
    }
  };

  return (
    <section className="animate-page-in">
      <div className="mb-5 flex items-end justify-between gap-4 max-md:flex-col max-md:items-start max-md:gap-2">
        <div>
          <p className="text-[13px] font-semibold text-fg2">
            {formatDateLong(today, profile.preferredSupportLanguage)}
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
          <Link to="/search" aria-label={t('overview.searchAria', 'Search vocabulary')} title={t('overview.searchTitle', 'Search words')} className="inline-flex h-[38px] items-center gap-2 rounded-btn border border-line bg-surface px-3.5 text-[13.5px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg">
            <Search className="h-4 w-4" />
            {t('nav.search', 'Search')}
          </Link>
          <div className="relative">
            <LanguageSwitcher />
            <SwitcherHint />
          </div>
        </div>
      </div>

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
          value={fmtDuration(stats.studyTodaySec) ?? '—'}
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
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {t('overview.todayTitle', 'Today’s learning')}
                <span
                  title={levelTarget > 0
                    ? t('overview.lessonLevelProgress', '{count} of {target} words at this level', { count: fmt(levelCount), target: fmt(levelTarget) })
                    : t('overview.lessonLevelTitle', 'Today’s lesson level')}
                  className="inline-flex items-center rounded-md bg-accent-soft px-1.5 py-0.5 align-middle text-[11px] font-bold tracking-wide text-accent-strong"
                >
                  {targetLevel}{levelTarget > 0 ? <span className="font-semibold opacity-80">&nbsp;·&nbsp;{fmt(levelCount)}/{fmt(levelTarget)}</span> : null}
                </span>
              </CardTitle>
              <span className="text-[13px] text-fg2">{formatDateLong(today, support.code)}</span>
            </CardHeader>
            {stats.totalWords === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-[22px] w-[22px]" />}
                title={t('overview.noWordsTitle', 'No words yet')}
                text={t('overview.noWordsText', 'Add your first word — it takes under a minute and starts today’s log.')}
                action={(
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Button onClick={() => void makeMyLesson()} disabled={making}>
                      <Sparkles className="h-4 w-4" />
                      {making
                        ? t('overview.makingLesson', 'Making {level} lesson… ({done}/{total})', { level: targetLevel, done: 0, total: 0 })
                        : t('overview.makeMyLessonLevel', 'Make my {level} lesson', { level: targetLevel })}
                    </Button>
                    <Button variant="secondary" onClick={openDefaultWordForm}>{t('overview.addFirstWord', 'Add your first word')}</Button>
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
                {Object.keys(lessonStatus).length > 0 ? (
                  <div className="flex flex-wrap gap-1" aria-live="polite">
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
                ) : null}
                <div className="flex flex-wrap gap-2.5 border-t border-dashed border-line pt-2.5">
                  {(() => {
                    // The lesson is only "made" once every letter page of the
                    // alphabet holds at least one of today's words — counted
                    // at the lesson's own level, not mixed across levels.
                    const todayByLetter = new Map<string, number>();
                    for (const w of stats.mine) {
                      if (w.learningDate === today && w.cefrLevel === targetLevel) {
                        todayByLetter.set(w.letterKey, (todayByLetter.get(w.letterKey) ?? 0) + 1);
                      }
                    }
                    const lessonComplete = lang.alphabet.every((l) => (todayByLetter.get(l.key) ?? 0) >= 1);
                    const hasFailed = Object.values(lessonStatus).includes('failed');
                    return lessonComplete && !making ? (
                      <Button onClick={continueToday}>
                        <ArrowRight className="h-4 w-4" />
                        {t('overview.continueToday', 'Continue today’s learning')}
                      </Button>
                    ) : (
                      <>
                        <Button onClick={() => void makeMyLesson()} disabled={making}>
                          <Sparkles className="h-4 w-4" />
                          {making
                            ? t('overview.makingLesson', 'Making {level} lesson… ({done}/{total})', {
                                level: targetLevel,
                                done: Object.values(lessonStatus).filter((s) => s === 'done').length,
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
                  <Button variant="secondary" onClick={openDefaultWordForm}>
                    <Plus className="h-4 w-4" />
                    {t('overview.addWord', 'Add a word')}
                  </Button>
                </div>
              </>
            )}
          </Card>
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
                    className="grid grid-cols-[40px_minmax(0,1fr)_auto_minmax(90px,150px)] items-center gap-3 rounded-btn px-2.5 py-2 no-underline transition-colors hover:bg-surface2 max-md:grid-cols-[40px_minmax(0,1fr)_auto]"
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
                    <span className="whitespace-nowrap text-[13px] tabular-nums">
                      {count > 0 ? (
                        <><strong>{fmt(count)}</strong><span className="text-fg2"> / {t('overview.learnedCount', '{n} learned', { n: fmt(learned) })}</span></>
                      ) : (
                        <span className="text-fg2">{t('overview.noWordsTitle', 'No words yet')}</span>
                      )}
                    </span>
                    {target > 0 ? (
                      <span className="flex items-center gap-2">
                        <Progress value={count} max={target} className="h-1.5" />
                        <span className="text-[10.5px] tabular-nums text-fg3">{fmt(count)}/{fmt(target)}</span>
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
                    onClick={() => openReviewSession([word], t('overview.quickReview', 'Quick review'))}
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
            gatePassedRef.current = addDaysStr(today, -1);
            setGate(null);
            void makeMyLesson();
          }}
          onClose={() => setGate(null)}
        />
      ) : null}

      <Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('overview.activityTitle', 'Recent activity')}</CardTitle>
            </CardHeader>
            {activity.length === 0 ? (
              <EmptyState
                small
                icon={<Clock className="h-5 w-5" />}
                title={t('overview.activityEmptyTitle', 'No activity yet')}
                text={t('overview.activityEmptyText', 'Added words, edits, and reviews will show up here.')}
              />
            ) : (
              <div>
                {activity.slice(0, 8).map((a) => {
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
