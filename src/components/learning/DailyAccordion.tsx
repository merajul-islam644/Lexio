import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import type { LearningWord } from '@/types';
import { formatDateLong, formatDateMedium } from '@/utils/dates';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { cn } from '@/utils/cn';

/** Words shown per expanded day panel before its pager kicks in. */
const WORDS_PER_PAGE = 10;

export interface DateGroup {
  date: string;
  words: LearningWord[];
}

export function groupByDate(words: LearningWord[]): DateGroup[] {
  const map = new Map<string, LearningWord[]>();
  for (const w of words) {
    const list = map.get(w.learningDate);
    if (list) list.push(w);
    else map.set(w.learningDate, [w]);
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, ws]) => ({ date, words: ws }));
}

export interface DailyAccordionProps {
  groups: DateGroup[];
  expanded: Set<string>;
  today: string;
  stateKey: string;
  locale: string;
  letterDisplay: string;
  onToggle: (date: string, expanded: boolean) => void;
  renderWord: (word: LearningWord) => React.ReactNode;
  onAddForToday?: () => void;
}

/** The heart of the product: one accordion section per learning day. */
export function DailyAccordion({
  groups, expanded, today, stateKey, locale, letterDisplay, onToggle, renderWord, onAddForToday,
}: DailyAccordionProps) {
  const { t } = useLocalization();
  const yesterday = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, [today]);

  // Words inside an expanded day panel page at WORDS_PER_PAGE per view —
  // one counter per date, clamped when the day's list shrinks. The page
  // size is shared by every open day and selectable in each pager.
  const [wordPages, setWordPages] = useState<Record<string, number>>({});
  const [wordPageSize, setWordPageSize] = useState(WORDS_PER_PAGE);
  const wordPageOf = (date: string, count: number): { page: number; total: number } => {
    const total = Math.max(1, Math.ceil(count / wordPageSize));
    return { total, page: Math.min(wordPages[date] ?? 1, total) };
  };
  const wordsPager = (date: string, count: number) => {
    if (count <= wordPageSize) return null;
    const { page: wPage, total } = wordPageOf(date, count);
    return (
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={wPage <= 1} onClick={() => setWordPages((p) => ({ ...p, [date]: wPage - 1 }))}>
          ‹ {t('search.prevPage', 'Previous')}
        </Button>
        <span className="whitespace-nowrap px-1 text-[12.5px] text-fg2 tabular-nums">{t('search.pageOf', 'Page {page} of {total}', { page: wPage, total })}</span>
        <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={wPage >= total} onClick={() => setWordPages((p) => ({ ...p, [date]: wPage + 1 }))}>
          {t('search.nextPage', 'Next')} ›
        </Button>
        <label className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-fg2 max-md:w-full max-md:justify-center">
          {t('search.perPage', 'Per page')}
          <Select
            value={String(wordPageSize)}
            onChange={(e) => { setWordPageSize(Number(e.target.value)); setWordPages({}); }}
            className="w-[70px] py-1 text-[12.5px]"
            aria-label={t('search.perPage', 'Per page')}
          >
            {[...new Set([WORDS_PER_PAGE, 10, 20, 50, 100])].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3" aria-label={t('letter.daysAria', 'Learning days')}>
      {groups.map((group) => {
        const open = expanded.has(group.date);
        const relative = group.date === today ? t('letter.today', 'Today') : group.date === yesterday ? t('letter.yesterday', 'Yesterday') : null;
        const panelId = `date-panel-${stateKey.replace(/[^a-z0-9]/gi, '-')}-${group.date}`;
        const count = group.words.length;
        const wp = wordPageOf(group.date, count);
        return (
          <section
            key={group.date}
            className={cn(
              'overflow-hidden rounded-card border bg-surface transition-colors',
              open ? 'border-line2' : 'border-line',
            )}
          >
            <h3 className="m-0">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => onToggle(group.date, !open)}
                className="flex min-h-12 w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface2"
              >
                <span className={cn('flex text-fg3 transition-transform duration-150', open && 'rotate-180 text-accent-strong')}>
                  <ChevronDown className="h-4 w-4" />
                </span>
                <span className="text-[14.5px] font-semibold">{formatDateLong(group.date, locale)}</span>
                {relative ? (
                  <Badge variant={group.date === today ? 'accent' : 'neutral'}>{relative}</Badge>
                ) : null}
                {count > 0 ? (
                  <span className="ml-auto shrink-0 text-[12.5px] tabular-nums text-fg2">
                    {count === 1 ? t('letter.countOne', '{n} word', { n: count }) : t('letter.countMany', '{n} words', { n: count })}
                  </span>
                ) : (
                  <span className="ml-auto" />
                )}
              </button>
            </h3>

            <div
              id={panelId}
              role="region"
              aria-label={t('letter.wordsFromAria', 'Words from {date}', { date: formatDateMedium(group.date, locale) })}
              className={cn(
                'grid transition-[grid-template-rows] duration-300 ease-out',
                open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
              )}
            >
              <div className="overflow-hidden">
                <div
                  aria-hidden={!open}
                  className={cn('border-t border-line px-4 pb-3.5 max-md:px-3.5', !open && 'invisible')}
                >
                  {count === 0 && group.date === today ? (
                    <div className="flex items-center gap-3.5 py-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface2 text-fg2">
                        <BookOpen className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold">{t('letter.emptyTodayTitle', 'Nothing logged today yet')}</p>
                        <p className="text-[13px] text-fg2">
                          {t('letter.emptyTodayText', 'This section appears every day automatically — your next lesson fills it in.', { letter: letterDisplay })}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {group.words.slice((wp.page - 1) * wordPageSize, wp.page * wordPageSize).map((w) => renderWord(w))}
                      {wordsPager(group.date, count)}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
