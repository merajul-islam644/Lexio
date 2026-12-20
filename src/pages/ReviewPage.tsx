import { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { buildQueue, QUEUE_REASONS } from '@/utils/srs';
import { latestReviewMap } from '@/services/db';
import { formatDateMedium, todayInTZ } from '@/utils/dates';
import { fmt } from '@/utils/format';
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

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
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

  if (!lang || !profile) return null;
  const hasFilters = Object.values(filters).some(Boolean);

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => {
      const next = { ...f, [key]: value };
      if (key === 'level') next.letter = '';
      return next;
    });
  };

  return (
    <section className="animate-page-in">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">Review</h1>
          <p className="mt-1 text-[14px] text-fg2">
            Words that need attention in {lang.name}, ranked by why they need it.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatChip className="text-[12.5px]">{fmt(queue.length)} in queue</StatChip>
          <Button disabled={queue.length === 0} onClick={() => openReviewSession(queue.map((q) => q.word))}>
            <RotateCcw className="h-4 w-4" />
            Review {queue.length} word{queue.length === 1 ? '' : 's'}
          </Button>
        </div>
      </div>

      <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <ToolbarSelect label="CEFR level" value={filters.level} onChange={(v) => set('level', v as Filters['level'])}>
          <option value="">All levels</option>
          {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((l) => <option key={l} value={l}>{l}</option>)}
        </ToolbarSelect>
        <ToolbarSelect label="Letter" value={filters.letter} onChange={(v) => set('letter', v)}>
          <option value="">All letters</option>
          {(filters.level ? lang.alphabet : []).map((l) => <option key={l.key} value={l.key}>{l.display}</option>)}
        </ToolbarSelect>
        <ToolbarSelect label="Difficulty" value={filters.difficulty} onChange={(v) => set('difficulty', v as Filters['difficulty'])}>
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </ToolbarSelect>
        <ToolbarSelect label="Learning status" value={filters.status} onChange={(v) => set('status', v as Filters['status'])}>
          <option value="">Any status</option>
          <option value="not_learned">Not learned</option>
          <option value="learning">Learning</option>
          <option value="learned">Learned</option>
        </ToolbarSelect>
        <ToolbarSelect label="Forgotten flag" value={filters.forgotten} onChange={(v) => set('forgotten', v as Filters['forgotten'])}>
          <option value="">Any</option>
          <option value="yes">Forgotten often</option>
          <option value="no">Not marked</option>
        </ToolbarSelect>
        <ToolbarSelect label="Queue reason" value={filters.reason} onChange={(v) => set('reason', v as Filters['reason'])}>
          <option value="">All reasons</option>
          {Object.entries(QUEUE_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </ToolbarSelect>
        {hasFilters ? (
          <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</Button>
        ) : null}
      </Card>

      {queue.length === 0 ? (
        <EmptyState
          tone={hasFilters ? 'accent' : 'success'}
          icon={hasFilters
            ? <RotateCcw className="h-[22px] w-[22px]" />
            : <CheckCircle2 className="h-[22px] w-[22px]" />}
          title={hasFilters ? 'No words match these filters' : 'All caught up'}
          text={hasFilters
            ? 'Loosen a filter or clear them all to see the full queue.'
            : 'Nothing is due right now. Words join the queue when they come due or slip.'}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {queue.map(({ word, reason }) => (
            <div
              key={word.id}
              className="grid grid-cols-[minmax(0,1.4fr)_auto_auto_auto] items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3 max-md:grid-cols-1 max-md:gap-2"
            >
              <div className="min-w-0">
                <p className="text-[15.5px] font-bold" lang={lang.code}>{word.word}</p>
                <p className="mt-0.5 truncate text-[13px] text-fg2">{word.meaning}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={REASON_VARIANT[reason]}>{QUEUE_REASONS[reason]}</Badge>
                <DifficultyBadge difficulty={word.difficulty} />
                {word.isFrequentlyForgotten ? <ForgottenBadge /> : null}
              </div>
              <p className="whitespace-nowrap text-[12px] text-fg2 max-md:whitespace-normal">
                {word.cefrLevel} / {word.letterKey} · added {formatDateMedium(word.learningDate)}
              </p>
              <Button size="sm" variant="secondary" aria-label={`Review ${word.word}`} onClick={() => openReviewSession([word], 'Quick review')}>
                <RotateCcw className="h-[15px] w-[15px]" />
                Review
              </Button>
            </div>
          ))}
        </div>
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
      <Select className="px-2.5 py-1.5 text-[13px]" value={value} onChange={(e) => onChange(e.target.value)}>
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
  return <Badge variant={variant[difficulty]}>{difficulty}</Badge>;
}

function ForgottenBadge() {
  return <Badge variant="warning">Forgotten often</Badge>;
}
