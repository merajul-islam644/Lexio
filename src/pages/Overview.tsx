import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BookOpen, CheckCircle2, Clock, Flame, Lock, NotebookPen, Pencil, Plus, RotateCcw, Sparkles, Trash2,
} from 'lucide-react';
import { getCefrLevel, getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { blockerHint, blockerStory, computeLevelAccess, type LevelBlocker } from '@/lib/levels';
import { latestReviewMap } from '@/services/db';
import { computeStreak, daysSinceEpoch, formatDateLong, greetingKey, hourInTZ, todayInTZ } from '@/utils/dates';
import { fmt, fmtDuration, timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import type { ActivityType, CefrLevel, QueueReason } from '@/types';
import { Badge, LangMark } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, EmptyState, Progress } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { LevelStepsCartoon } from '@/components/common/ModalCartoons';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { AiCoachCard } from '@/components/common/AiCoachCard';
import { SwitcherHint } from '@/components/common/SwitcherHint';
import { TrialStrip } from '@/components/subscription/TrialStrip';
import { LevelTargetsDialog } from '@/components/learning/LevelTargetsDialog';
import { useEntitlements } from '@/hooks/useEntitlements';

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
  // Internal lesson-run state row — filtered out of the feed above; this
  // entry only satisfies the record.
  lesson_run_state: { icon: <Clock className="h-3.5 w-3.5" /> },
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
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const { t, language: uiLanguage } = useLocalization();
  const openPlans = useUiStore((s) => s.openPlans);
  const ent = useEntitlements();
  const [targetsInfoOpen, setTargetsInfoOpen] = useState(false);
  // Clicking a LOCKED level row never navigates — it opens the same
  // explainer the sidebar shows (cartoon + what is still missing).
  const [lockedModal, setLockedModal] = useState<{ level: CefrLevel; blocker: LevelBlocker } | null>(null);
  const timeLabels = {
    justNow: t('time.justNow', 'just now'),
    minAgo: t('time.minAgo', '{n}m ago'),
    hourAgo: t('time.hourAgo', '{n}h ago'),
    yesterday: t('time.yesterday', 'yesterday'),
  };

  const lang = getLanguage(activeLanguageCode);
  const today = profile ? todayInTZ(profile.timeZone) : '';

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
      // The lesson run's own state row is plumbing, not activity — it feeds
      // the reload-restore, never the feed.
      if (a.type === 'lesson_run_state') return false;
      if (a.type === 'system') return true;
      if (a.languageCode) return a.languageCode === langCode;
      const fromId = a.wordId ? langById.get(a.wordId) : undefined;
      if (fromId) return fromId === langCode;
      const langs = langsByText.get((a.detail ?? '').trim());
      if (langs && langs.size === 1) return langs.has(langCode);
      return false;
    });
  }, [activity, words, lang]);
  if (!profile || !lang || !stats) return null;

  const greetingSlot = greetingKey(hourInTZ(profile.timeZone));
  const greeting = t(GREETING_KEYS[greetingSlot].key, GREETING_KEYS[greetingSlot].fallback);

  return (
    <section className="animate-page-in">
      <div className="relative mb-5 flex items-end justify-between gap-4 max-md:flex-col max-md:items-start max-md:gap-2">
        <div>
          <p className="text-[13px] font-semibold text-fg2 max-md:flex max-md:min-h-[30px] max-md:items-center">
            {formatDateLong(today, uiLanguage)}
          </p>
          <h1 className="mt-0.5 text-[28px] font-bold tracking-tight max-md:text-2xl">
            {greeting}, {profile.displayName.split(' ')[0]}
          </h1>
          <p className="mt-1.5 flex items-center gap-2 text-[14px] text-fg2">
            <span className="max-md:hidden"><LangMark mark={lang.mark} small /></span>
            {t('overview.learning', 'Learning {lang}', { lang: lang.name })} — {t(`overview.enc${(Math.abs(daysSinceEpoch(today)) % ENCOURAGEMENTS.length) + 1}`, ENCOURAGEMENTS[Math.abs(daysSinceEpoch(today)) % ENCOURAGEMENTS.length])}
          </p>
        </div>
        {/* Desktop: parks bottom-right of the greeting block. On phones the
            block stacks, so the switcher anchors to the date row's right
            edge, lifted a touch so its taller pill never touches the
            greeting line below. */}
        <div className="flex items-center gap-1.5 max-md:absolute max-md:-top-1.5 max-md:right-0">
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

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)] items-stretch gap-4 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4 [&>*]:h-full [&>*]:min-h-0 [&_>*.rounded-card]:flex [&_>*.rounded-card]:flex-col">
          <Card>
            <CardHeader>
              <CardTitle>{t('overview.byLevel', 'Vocabulary by level')}</CardTitle>
              <button
                type="button"
                onClick={() => setTargetsInfoOpen(true)}
                className="text-[13px] text-fg2 hover:text-fg hover:underline"
              >
                {t('targets.aboutLink', 'About these targets')}
              </button>
            </CardHeader>
            <div className="grid grid-cols-1 gap-0.5">
              {byLevel.map(({ level, count, learned }) => {
                const meta = getCefrLevel(level);
                const target = settings.levelTargets[level] ?? 0;
                const blocker = access.blockerFor(level);
                const row = (
                  <>
                    <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">
                      {level}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      {blocker ? (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-fg3"
                          aria-label={blockerHint(blocker, t)}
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
                  </>
                );
                // A locked row never navigates — the click opens the same
                // explainer modal the sidebar shows; unlocked rows Link.
                return blocker ? (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setLockedModal({ level, blocker })}
                    className="grid w-full grid-cols-[40px_minmax(0,1fr)_160px_150px] items-center gap-3 rounded-btn px-2.5 py-2 text-left transition-colors hover:bg-surface2 max-md:grid-cols-[40px_minmax(0,1fr)_auto]"
                  >
                    {row}
                  </button>
                ) : (
                  <Link
                    key={level}
                    to={`/language/${lang.code}/${level}`}
                    className="grid grid-cols-[40px_minmax(0,1fr)_160px_150px] items-center gap-3 rounded-btn px-2.5 py-2 no-underline transition-colors hover:bg-surface2 max-md:grid-cols-[40px_minmax(0,1fr)_auto]"
                  >
                    {row}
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
                      <span className="min-w-0 flex-1 wrap-break-word">{label}</span>
                      <span className="shrink-0 text-xs text-fg3">{timeAgo(a.at, timeLabels)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
      </div>

      {targetsInfoOpen ? (
        <LevelTargetsDialog onClose={() => setTargetsInfoOpen(false)} />
      ) : null}

      {lockedModal ? (
        <Dialog
          open
          onOpenChange={(o) => {
            if (!o) setLockedModal(null);
          }}
        >
          <DialogContent size="sm">
            <DialogHeader
              title={t('sidebar.lockedModalTitle', 'Complete {level} first', { level: lockedModal.blocker.level })}
              onClose={() => setLockedModal(null)}
            />
            <DialogBody>
              <div className="flex items-center gap-3.5">
                <LevelStepsCartoon />
                <p className="text-[13.5px] leading-relaxed text-fg2">
                  {blockerStory(lockedModal.blocker, lockedModal.level, t)}
                </p>
              </div>
            </DialogBody>
            <DialogFooter className="justify-end">
              <Button onClick={() => setLockedModal(null)}>
                {t('action.gotIt', 'Got it')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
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
