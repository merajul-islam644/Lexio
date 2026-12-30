import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import type { LanguageCatalogEntry, LetterConfig, LevelSummary } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { cn } from '@/utils/cn';

/** Responsive grid of alphabet tiles for one CEFR level. */
export function LetterGrid({ language, level, summary }: {
  language: LanguageCatalogEntry;
  level: string;
  summary: LevelSummary;
}) {
  const { t } = useLocalization();
  return (
    <div>
      {/* The catalog describes how each language files words — for Chinese
          that is pinyin romanization, not an alphabet of its own, and the
          caption is what keeps A–Z tiles from looking like a bug. */}
      <p className="mb-2 text-[11.5px] text-fg3">{language.description}</p>
      <div
        aria-label={t('lettergrid.listAria', '{lang} alphabet, {level}', { lang: language.name, level })}
        className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2.5 max-md:grid-cols-[repeat(auto-fill,minmax(74px,1fr))] max-md:gap-2"
      >
      {language.alphabet.map((letter: LetterConfig) => {
        const entry = summary.letters[letter.key];
        const count = entry?.count ?? 0;
        const complete = count > 0 && (entry?.learned ?? 0) === count;
        // The params ride along on BOTH branches: the stored value is the
        // "{n} word" template, so a param-less call prints the raw "{n}".
        const countLabel = count === 1
          ? t('letter.countOne', '{n} word', { n: count })
          : t('letter.countMany', '{n} words', { n: count });
        return (
          <Link
            key={letter.key}
            to={`/language/${language.code}/${level}/${encodeURIComponent(letter.key)}`}
            aria-label={`${t('lettergrid.letterAria', 'Letter {letter}', { letter: letter.display })} — ${countLabel}${complete ? t('lettergrid.allLearned', ', all learned') : ''}`}
            className={cn(
              'relative flex min-h-[92px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-surface px-2 pb-3 pt-4 no-underline transition-all',
              'hover:-translate-y-px hover:border-accent hover:shadow-panel',
              count > 0 && 'border-line2',
              'max-md:min-h-[78px] max-md:pb-2.5 max-md:pt-3.5',
            )}
          >
            <span className="text-[26px] font-bold leading-[1.1] max-md:text-[21px]">{letter.display}</span>
            <span className={cn('text-[11.5px] tabular-nums', count > 0 ? 'text-fg2' : 'text-fg3')}>
              {count > 0 ? countLabel : '—'}
            </span>
            {complete ? (
              <span className="absolute right-2 top-2 text-success-strong" title={t('lettergrid.allLearnedTitle', 'All words learned')}>
                <CheckCircle2 className="h-[15px] w-[15px]" />
              </span>
            ) : null}
          </Link>
        );
      })}
      </div>
    </div>
  );
}
