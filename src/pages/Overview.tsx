import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  ArrowRight, BookOpen, CheckCircle2, Clock, Flame, Pencil, Plus, RotateCcw, Trash2,
} from 'lucide-react';
import { getCefrLevel, getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { latestReviewMap } from '@/services/db';
import { computeStreak, daysSinceEpoch, formatDateLong, greetingKey, hourInTZ, todayInTZ } from '@/utils/dates';
import { fmt, fmtDuration, timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import type { ActivityType, QueueReason } from '@/types';
import { Badge, LangMark } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, EmptyState, Progress } from '@/components/ui/card';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { AiCoachCard } from '@/components/common/AiCoachCard';

const ENCOURAGEMENTS = [
  'A few words a day quietly add up.',
  'Today’s words are tomorrow’s easy recall.',
  'Short and steady beats long and rare.',
  'Every review makes the next one light.',
  'Write it once, meet it again soon.',
];

const ACTIVITY_META: Record<ActivityType, { icon: React.ReactNode; key?: string; text?: string }> = {
  word_added: { icon: <Plus className="h-3.5 w-3.5" />, key: 'activity.added', text: 'Added “{word}”' },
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
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const navigate = useNavigate();
  const { t } = useLocalization();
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

  if (!profile || !lang || !stats) return null;

  const greetingSlot = greetingKey(hourInTZ(profile.timeZone));
  const greeting = t(GREETING_KEYS[greetingSlot].key, GREETING_KEYS[greetingSlot].fallback);

  const continueToday = () => {
    const todays = stats.mine.filter((w) => w.learningDate === today);
    const target = todays[0] ?? stats.mine[0];
    if (!target) return;
    navigate(`/language/${lang.code}/${target.cefrLevel}/${encodeURIComponent(target.letterKey)}`);
  };

  const openDefaultWordForm = () => {
    openWordForm({
      languageCode: lang.code,
      level: 'A1',
      letterKey: lang.alphabet[0]?.key ?? 'A',
    });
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
          <LanguageSwitcher />
        </div>
      </div>

      <div className="mb-5 grid grid-cols-4 gap-3.5 max-lg:grid-cols-2 max-md:gap-2.5">
        <SummaryCard
          to={`/language/${lang.code}/A1`}
          icon={<BookOpen className="h-[18px] w-[18px]" />}
          label={t('overview.wordsSaved', 'Words saved')}
          value={fmt(stats.totalWords)}
          sub={t('overview.markedLearned', '{n} marked as learned', { n: fmt(stats.learnedWords) })}
        />
        <SummaryCard
          to="/review"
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
              <CardTitle>{t('overview.todayTitle', 'Today’s learning')}</CardTitle>
              <span className="text-[13px] text-fg2">{formatDateLong(today, support.code)}</span>
            </CardHeader>
            {stats.totalWords === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-[22px] w-[22px]" />}
                title={t('overview.noWordsTitle', 'No words yet')}
                text={t('overview.noWordsText', 'Add your first word — it takes under a minute and starts today’s log.')}
                action={<Button onClick={openDefaultWordForm}>{t('overview.addFirstWord', 'Add your first word')}</Button>}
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
                <div className="flex flex-wrap gap-2.5 border-t border-dashed border-line pt-2.5">
                  <Button onClick={continueToday}>
                    <ArrowRight className="h-4 w-4" />
                    {t('overview.continueToday', 'Continue today’s learning')}
                  </Button>
                  <Button variant="secondary" onClick={openDefaultWordForm}>
                    <Plus className="h-4 w-4" />
                    {t('overview.addWord', 'Add a word')}
                  </Button>
                </div>
              </>
            )}
          </Card>
      </Card>

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)] items-start gap-4 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('overview.byLevel', 'Vocabulary by level')}</CardTitle>
              <Link to="/settings" className="text-[13px] hover:underline">{t('overview.setTargets', 'Set targets')}</Link>
            </CardHeader>
            <div className="grid grid-cols-1 gap-0.5">
              {byLevel.map(({ level, count, learned }) => {
                const meta = getCefrLevel(level);
                const target = settings.levelTargets[level] ?? 0;
                return (
                  <Link
                    key={level}
                    to={`/language/${lang.code}/${level}`}
                    className="grid grid-cols-[40px_minmax(0,1fr)_auto_minmax(90px,150px)] items-center gap-3 rounded-btn px-2.5 py-2 no-underline transition-colors hover:bg-surface2 max-md:grid-cols-[40px_minmax(0,1fr)_auto]"
                  >
                    <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">
                      {level}
                    </span>
                    <span className="truncate text-[13.5px] text-fg2">{t(`level.${level}`, meta?.label ?? level)}</span>
                    <span className="whitespace-nowrap text-[13px] tabular-nums">
                      {count > 0 ? (
                        <><strong>{fmt(count)}</strong><span className="text-fg2"> / {t('overview.learnedCount', '{n} learned', { n: fmt(learned) })}</span></>
                      ) : (
                        <span className="text-fg2">{t('overview.noWordsTitle', 'No words yet')}</span>
                      )}
                    </span>
                    {target > 0 ? (
                      <Progress value={count} max={target} className="h-1.5" />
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

        <div className="flex min-w-0 flex-col gap-4 max-lg:order-first">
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

function SummaryCard({ to, icon, label, value, sub }: {
  to?: string;
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  const body = (
    <div className="h-full rounded-card border border-line bg-surface p-4 transition-all md:px-[18px]">
      <div className="flex items-center gap-2 text-fg2">
        <span className="flex text-accent-strong">{icon}</span>
        <span className="text-[12.5px] font-semibold">{label}</span>
      </div>
      <p className="mt-2.5 text-[27px] font-bold tabular-nums tracking-tight max-md:text-[22px]">{value}</p>
      <p className="mt-0.5 text-[12.5px] text-fg2">{sub ?? ''}</p>
    </div>
  );
  return to ? (
    <Link to={to} className="block no-underline transition-transform hover:-translate-y-px">{body}</Link>
  ) : (
    body
  );
}
