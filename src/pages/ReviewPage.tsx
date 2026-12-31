import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { latestReviewMap } from '@/services/db';
import { formatDateMedium, todayInTZ } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { cn } from '@/utils/cn';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import type { CefrLevel, Difficulty, LearningStatus, QueueReason } from '@/types';
import { Badge, StatChip } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Card, EmptyState } from '@/components/ui/card';

interface Filters {
  level: CefrLevel | '';
  letter: string;
  difficulty: Difficulty | '';
  status: LearningStatus | '';
  forgotten: '' | 'yes' | 'no';
  reason: QueueReason | '';
}

const EMPTY_FILTERS: Filters = { level: '', letter: '', difficulty: '', status: '', forgotten: '', reason: '' };

export default function ReviewPage() {
  const profile = useAppStore((s) => s.profile);
  const words = useAppStore((s) => s.words);
  const reviews = useAppStore((s) => s.reviews);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const { t } = useLocalization();

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const lang = getLanguage(activeLanguageCode);
  const today = profile ? todayInTZ(profile.timeZone) : '';

  const queue = useMemo(() => {
    if (!lang) return [];
    const mine = words.filter((w) => w.languageCode === lang.code);
    const latest = latestReviewMap(reviews);
    const full = buildQueue(mine, latest, today);
    let out = full;
    if (filters.level) out = out.filter((q) => q.word.cefrLevel === filters.level);
    if (filters.letter) out = out.filter((q) => q.word.letterKey === filters.letter);
    if (filters.difficulty) out = out.filter((q) => q.word.difficulty === filters.difficulty);
    if (filters.status) out = out.filter((q) => q.word.learningStatus === filters.status);
    if (filters.forgotten) out = out.filter((q) => q.word.isFrequentlyForgotten === (filters.forgotten === 'yes'));
    if (filters.reason) out = out.filter((q) => q.reason === filters.reason);
    return out;
  }, [lang, words, reviews, today, filters]);

  const totalPages = Math.max(1, Math.ceil(queue.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = queue.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (!lang || !profile) return null;
  const hasFilters = Object.values(filters).some(Boolean);

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setPage(1);
    setFilters((f) => {
      const next = { ...f, [key]: value };
      if (key === 'level') next.letter = '';
      return next;
    });
  };

  return (
    <section className="animate-page-in">
      <div className="relative mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t('review.title', 'Review')}</h1>
          <p className="mt-1 text-[14px] text-fg2">
            {t('review.subtitle', 'Words that need attention in {lang}, ranked by why they need it.', { lang: lang.name })}
          </p>
        </div>
        <div className="flex items-center gap-3 max-md:w-full max-md:justify-between">
          {/* Phone: parks top-right beside the title (Overview-header pattern);
              desktop keeps it left of the start button. */}
          <StatChip className="text-[12.5px] max-md:absolute max-md:right-0 max-md:top-0">{t('review.inQueue', '{n} in queue', { n: fmt(queue.length) })}</StatChip>
          <Button disabled={queue.length === 0} onClick={() => openReviewSession(queue.map((q) => q.word))}>
            <RotateCcw className="h-4 w-4" />
            {queue.length === 1
              ? t('review.startOne', 'Review {n} word', { n: fmt(queue.length) })
              : t('review.startMany', 'Review {n} words', { n: fmt(queue.length) })}
          </Button>
          {/* The collapsible-filters toggle rides the same line as the start
              button on phones; desktop hides it (the toolbar card is always
              open there). */}
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-2.5 text-[13.5px] font-semibold text-fg2 md:hidden"
          >
            <span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" />{t('search.filters', 'Filters')}</span>
            <ChevronDown className={cn('h-4 w-4 text-fg3 transition-transform', filtersOpen && 'rotate-180')} />
          </button>
        </div>
      </div>

      {/* Collapsible on phones (toggle lives up in the header, beside the start
          button; X closes from inside); desktop keeps the always-open toolbar. */}
      <Card className={cn('mb-4 p-4 max-md:hidden', filtersOpen && 'max-md:block')}>
        <div className="mb-1 flex items-center justify-between md:hidden">
          <span className="text-[11.5px] font-bold uppercase tracking-[0.05em] text-fg3">
            {t('search.filters', 'Filters')}
          </span>
          <button
            type="button"
            aria-label={t('action.close', 'Close')}
            title={t('action.close', 'Close')}
            onClick={() => setFiltersOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-btn text-fg3 transition-colors hover:bg-surface2 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-end gap-3 max-md:grid max-md:grid-cols-2">
          <ToolbarSelect label={t('filter.level', 'CEFR level')} value={filters.level} onChange={(v) => set('level', v as Filters['level'])}>
            <option value="">{t('filter.allLevels', 'All levels')}</option>
            {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((l) => <option key={l} value={l}>{l}</option>)}
          </ToolbarSelect>
          <ToolbarSelect label={t('filter.letter', 'Letter')} value={filters.letter} onChange={(v) => set('letter', v)}>
            <option value="">{t('filter.allLetters', 'All letters')}</option>
            {(filters.level ? lang.alphabet : []).map((l) => <option key={l.key} value={l.key}>{l.display}</option>)}
          </ToolbarSelect>
          <ToolbarSelect label={t('filter.difficulty', 'Difficulty')} value={filters.difficulty} onChange={(v) => set('difficulty', v as Filters['difficulty'])}>
            <option value="">{t('filter.anyDifficulty', 'Any difficulty')}</option>
            <option value="easy">{t('diff.easy', 'Easy')}</option>
            <option value="medium">{t('diff.medium', 'Medium')}</option>
            <option value="hard">{t('diff.hard', 'Hard')}</option>
          </ToolbarSelect>
          <ToolbarSelect label={t('filter.status', 'Learning status')} value={filters.status} onChange={(v) => set('status', v as Filters['status'])}>
            <option value="">{t('filter.anyStatus', 'Any status')}</option>
            <option value="not_learned">{t('status.notLearned', 'Not learned')}</option>
            <option value="learning">{t('status.learning', 'Learning')}</option>
            <option value="learned">{t('status.learned', 'Learned')}</option>
          </ToolbarSelect>
          <ToolbarSelect label={t('filter.forgotten', 'Forgotten flag')} value={filters.forgotten} onChange={(v) => set('forgotten', v as Filters['forgotten'])}>
            <option value="">{t('filter.any', 'Any')}</option>
            <option value="yes">{t('queue.forgotten', 'Forgotten often')}</option>
            <option value="no">{t('filter.notMarked', 'Not marked')}</option>
          </ToolbarSelect>
          <ToolbarSelect label={t('filter.reason', 'Queue reason')} value={filters.reason} onChange={(v) => set('reason', v as Filters['reason'])}>
            <option value="">{t('filter.allReasons', 'All reasons')}</option>
            {Object.entries(QUEUE_REASONS).map(([k, label]) => <option key={k} value={k}>{t(`queue.${k}`, label)}</option>)}
          </ToolbarSelect>
          {hasFilters ? (
            <Button variant="ghost" size="sm" className="max-md:col-span-2" onClick={() => setFilters(EMPTY_FILTERS)}>{t('review.clearFilters', 'Clear filters')}</Button>
          ) : null}
        </div>
      </Card>

      {queue.length === 0 ? (
        <EmptyState
          tone={hasFilters ? 'accent' : 'success'}
          icon={hasFilters
            ? <RotateCcw className="h-[22px] w-[22px]" />
            : <CheckCircle2 className="h-[22px] w-[22px]" />}
          title={hasFilters
            ? t('review.emptyFilteredTitle', 'No words match these filters')
            : t('overview.queueEmptyTitle', 'All caught up')}
          text={hasFilters
            ? t('review.emptyFilteredText', 'Loosen a filter or clear them all to see the full queue.')
            : t('review.emptyText', 'Nothing is due right now. Words join the queue when they come due or slip.')}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2.5">
            {visible.map(({ word, reason }) => (
              <div
                key={word.id}
                className="grid grid-cols-[minmax(0,1.4fr)_auto_auto_auto] items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3 max-md:grid-cols-1 max-md:gap-2"
              >
                <div className="min-w-0">
                  <p className="wrap-break-word text-[15.5px] font-bold" lang={lang.code}>{word.word}</p>
                  <p className="mt-0.5 truncate text-[13px] text-fg2">{word.meaning}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={REASON_VARIANT[reason]}>{t(`queue.${reason}`, QUEUE_REASONS[reason])}</Badge>
                  <DifficultyBadge difficulty={word.difficulty} />
                  {word.isFrequentlyForgotten ? <ForgottenBadge /> : null}
                </div>
                <p className="whitespace-nowrap text-[12px] text-fg2 max-md:whitespace-normal">
                  {word.cefrLevel} / {word.letterKey} · {t('review.addedOn', 'added {date}', { date: formatDateMedium(word.learningDate) })}
                </p>
                <Button size="sm" variant="secondary" aria-label={t('review.reviewAria', 'Review {word}', { word: word.word })} onClick={() => openReviewSession([word], t('overview.quickReview', 'Quick review'))}>
                  <RotateCcw className="h-[15px] w-[15px]" />
                  {t('review.reviewBtn', 'Review')}
                </Button>
              </div>
            ))}
          </div>
          {queue.length > pageSize ? (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {/* Word-finder pager — buttons flank the indicator; Per page drops
                  to its own centered row on phones. */}
              <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
                ‹ {t('search.prevPage', 'Previous')}
              </Button>
              <span className="whitespace-nowrap px-1 text-[13px] text-fg2 tabular-nums">{t('search.pageOf', 'Page {page} of {total}', { page: safePage, total: totalPages })}</span>
              <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
                {t('search.nextPage', 'Next')} ›
              </Button>
              <label className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-fg2 max-md:w-full max-md:justify-center">
                {t('search.perPage', 'Per page')}
                <Select
                  value={String(pageSize)}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="w-[70px] py-1 text-[12.5px]"
                  aria-label={t('search.perPage', 'Per page')}
                >
                  {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </label>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function ToolbarSelect({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-[130px] flex-col gap-1">
      <span className="text-[11.5px] font-semibold text-fg2">{label}</span>
      <Select className="min-h-[44px] px-2.5 py-1.5 text-[13px] md:min-h-0" value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </Select>
    </label>
  );
}

const REASON_VARIANT: Record<QueueReason, 'reasonForgotten' | 'reasonDue' | 'reasonHard' | 'reasonNew'> = {
  forgotten: 'reasonForgotten',
  due: 'reasonDue',
  hard: 'reasonHard',
  new: 'reasonNew',
};

function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const variant = { easy: 'easy', medium: 'medium', hard: 'hard' } as const;
  const { t } = useLocalization();
  return <Badge variant={variant[difficulty]}>{t(`diff.${difficulty}`, difficulty)}</Badge>;
}

function ForgottenBadge() {
  const { t } = useLocalization();
  return <Badge variant="warning">{t('queue.forgotten', 'Forgotten often')}</Badge>;
}
