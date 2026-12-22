import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { getCefrLevel, getLanguage, getSupportLanguage, isCefrLevel } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useLevelSummaries } from '@/hooks/useLetterCounts';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { formatDateLong, formatDateMedium, todayInTZ } from '@/utils/dates';
import { LangMark, StatChip } from '@/components/ui/badge';
import { DayReading } from '@/components/learning/DayReading';
import { LetterGrid } from '@/components/learning/LetterGrid';
import { Progress } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import NotFoundPage from './NotFoundPage';
import type { CefrLevel } from '@/types';

/** One learning day of this level, for the day-picker list. */
interface DayOption {
  date: string;
  count: number;
}

export default function LevelPage() {
  const { language: langParam, level: levelParam } = useParams();
  const words = useAppStore((s) => s.words);
  const profile = useAppStore((s) => s.profile);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const settings = useAppStore((s) => s.settings);
  const { t } = useLocalization();
  const [readingDate, setReadingDate] = useState<string | null>(null);

  // Hooks must run unconditionally — validate after.
  const summaries = useLevelSummaries(words, langParam ?? '');

  // Learning days of this level, newest first, with per-day counts.
  const dayOptions = useMemo<DayOption[]>(() => {
    const counts = new Map<string, number>();
    for (const w of words) {
      if (w.languageCode !== langParam || w.cefrLevel !== levelParam) continue;
      counts.set(w.learningDate, (counts.get(w.learningDate) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [words, langParam, levelParam]);

  const lang = getLanguage(langParam);
  const valid = Boolean(
    lang && levelParam && isCefrLevel(levelParam) && activeLanguageCode === langParam,
  );

  if (!valid || !lang || !levelParam) {
    return <NotFoundPage language={langParam} level={levelParam} />;
  }

  const level = levelParam as CefrLevel;
  const levelMeta = getCefrLevel(level);
  const summary = summaries[level];
  const target = settings.levelTargets[level] ?? 0;
  const pct = target > 0 ? Math.min(100, Math.round((summary.total / target) * 100)) : null;
  const locale = profile ? getSupportLanguage(profile.preferredSupportLanguage).code : 'en';
  const today = profile ? todayInTZ(profile.timeZone) : '';

  const readingWords = readingDate
    ? words.filter((w) => w.languageCode === lang.code && w.cefrLevel === level && w.learningDate === readingDate)
    : [];
  const readingLabel = readingDate ? formatDateLong(readingDate, locale) : '';

  return (
    <section className="animate-page-in">
      <div className="mb-6">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-fg2">
          <LangMark mark={lang.mark} small />
          {t('levelPage.personal', '{lang} · personal vocabulary', { lang: lang.name })}
        </p>
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {level} — {t(`level.${level}`, levelMeta?.label ?? level)}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">{t(`levelDesc.${level}`, levelMeta?.description ?? '')}</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <StatChip><strong>{summary.total}</strong>&nbsp;{summary.total === 1 ? t('letter.savedCountOne', 'word saved') : t('letter.savedCountMany', 'words saved')}</StatChip>
          <StatChip><strong>{summary.learned}</strong>&nbsp;{t('letter.learnedTail', 'learned')}</StatChip>
          {target > 0 && pct !== null ? (
            <StatChip className="min-w-[180px] max-md:min-w-0">
              <Progress value={summary.total} max={target} className="inline-block h-1.5 w-[90px]" />
              {t('levelPage.targetPct', '{pct}% of {target} target', { pct, target })}
            </StatChip>
          ) : null}
          {dayOptions.length > 0 ? (
            <div className="ml-auto">
              <DayPicker dates={dayOptions} locale={locale} onPick={setReadingDate} />
            </div>
          ) : null}
        </div>
      </div>

      <LetterGrid language={lang} level={level} summary={summary} />

      {readingDate ? (
        <DayReading
          open
          onOpenChange={(o) => { if (!o) setReadingDate(null); }}
          words={readingWords}
          language={lang}
          title={readingDate === today
            ? t('read.title', 'Read today’s words')
            : t('read.titleDate', 'Words from {date}', { date: readingLabel })}
          dateLabel={readingLabel}
        />
      ) : null}
    </section>
  );
}

/** Searchable dropdown of the level's learning days — pick one to read that
 *  day's words in the book-page dialog. */
function DayPicker({ dates, locale, onPick }: {
  dates: DayOption[];
  locale: string;
  onPick: (date: string) => void;
}) {
  const { t } = useLocalization();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const filtered = dates.filter((d) =>
    !needle ||
    d.date.includes(needle) ||
    formatDateMedium(d.date, locale).toLowerCase().includes(needle) ||
    formatDateLong(d.date, locale).toLowerCase().includes(needle));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('read.pickDate', 'Read a past day')}
          title={t('read.pickDate', 'Read a past day')}
          className="inline-flex h-[38px] items-center gap-2 rounded-btn border border-line bg-surface px-3 text-[13.5px] font-medium text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
        >
          <CalendarDays className="h-4 w-4" />
          <span className="hidden md:inline">{t('read.pickDate', 'Read a past day')}</span>
          <ChevronDown className="h-3.5 w-3.5 text-fg3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[280px] p-0">
        <div className="border-b border-line p-2">
          <Input
            type="search"
            autoFocus
            aria-label={t('read.searchDates', 'Search dates')}
            placeholder={t('read.searchDates', 'Search dates')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full py-1.5 text-[13px]"
          />
        </div>
        <div role="listbox" aria-label={t('read.pickDate', 'Read a past day')} className="max-h-[300px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-2.5 py-3 text-center text-[13px] text-fg2">
              {t('read.noDates', 'No matching dates')}
            </p>
          ) : (
            filtered.map((d) => (
              <button
                key={d.date}
                type="button"
                role="option"
                aria-selected={false}
                className="flex w-full items-center justify-between gap-2 rounded-btn px-2.5 py-2 text-left text-[13.5px] transition-colors hover:bg-surface2"
                onClick={() => { onPick(d.date); setOpen(false); }}
              >
                <span>{formatDateMedium(d.date, locale)}</span>
                <span className="shrink-0 text-[11.5px] tabular-nums text-fg3">
                  {d.count === 1
                    ? t('letter.countOne', '{n} word', { n: d.count })
                    : t('letter.countMany', '{n} words', { n: d.count })}
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
