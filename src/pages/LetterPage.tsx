import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { getLanguage, isCefrLevel, isValidLetter } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { formatDateLong, todayInTZ } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import type { CefrLevel, LearningWord } from '@/types';
import { StatChip } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { DailyAccordion, groupByDate } from '@/components/learning/DailyAccordion';
import { WordCard } from '@/components/learning/WordCard';
import NotFoundPage from './NotFoundPage';

const INITIAL_DATES = 10;

export default function LetterPage() {
  const { language: langParam, level: levelParam, letter: letterParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const setDateSectionExpanded = useAppStore((s) => s.setDateSectionExpanded);
  const openWordForm = useAppStore((s) => s.openWordForm);
  const words = useAppStore((s) => s.words);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const openReviewSession = useUiStore((s) => s.openReviewSession);
  const { t, language: uiLanguage } = useLocalization();

  // The date rows paginate like the topics rows — 10 rows per page by
  // default, with a Per page selector under the list.
  const [pageSize, setPageSize] = useState(INITIAL_DATES);
  const [page, setPage] = useState(1);
  const [flashId, setFlashId] = useState<string | null>(null);
  const wordRefs = useRef(new Map<string, HTMLDivElement>());

  const lang = getLanguage(langParam);
  const letterKey = letterParam ? decodeURIComponent(letterParam) : '';
  const letterDisplay = lang?.alphabet.find((l) => l.key === letterKey)?.display ?? letterKey;

  const valid = Boolean(
    profile && lang && levelParam && isCefrLevel(levelParam) &&
    activeLanguageCode === langParam && isValidLetter(lang, letterKey),
  );
  const today = profile ? todayInTZ(profile.timeZone) : '';

  const letterWords = useMemo(() => {
    if (!lang || !levelParam) return [];
    return words.filter((w) =>
      w.languageCode === lang.code && w.cefrLevel === levelParam && w.letterKey === letterKey);
  }, [words, lang, levelParam, letterKey]);

  const groups = useMemo(() => {
    const g = groupByDate(letterWords);
    if (!g.some((x) => x.date === today)) g.unshift({ date: today, words: [] as LearningWord[] });
    return g;
  }, [letterWords, today]);
  const totalPages = Math.max(1, Math.ceil(groups.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleGroups = groups.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Deep link: /language/de/A1/A?w=<id> — expand that day, scroll, flash,
  // then consume the param so refreshes don't yank the scroll around.
  const deepLinkId = searchParams.get('w');
  useEffect(() => {
    if (!valid || !deepLinkId || groups.length === 0) return;
    const target = letterWords.find((w) => w.id === deepLinkId);
    if (!target) return;
    // The target day's row must sit on the rendered page — jump there first.
    const rowIndex = groups.findIndex((g) => g.date === target.learningDate);
    if (rowIndex >= 0) setPage(Math.floor(rowIndex / pageSize) + 1);
    const key = `${lang?.code}|${levelParam}|${letterKey}`;
    void setDateSectionExpanded(key, target.learningDate, true);
    setSearchParams({}, { replace: true });
    setFlashId(deepLinkId);
    requestAnimationFrame(() => {
      wordRefs.current.get(deepLinkId)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    const t = setTimeout(() => setFlashId(null), 2400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkId, valid, groups.length]);

  if (!valid || !profile || !lang || !levelParam) {
    return <NotFoundPage language={langParam} level={levelParam} letter={letterKey} />;
  }

  const stateKey = `${lang.code}|${levelParam}|${letterKey}`;
  // Single-open accordion, same rule as the topics rows: all dates start
  // collapsed and only the MOST RECENTLY opened date stays open — the
  // stored list keeps its entries in open order, so the last one is the
  // visible row and opening another date closes this one. Adding a word
  // still auto-opens today's row (the store appends it), and deep links
  // expand their target the same way.
  const storedDates = settings.expandedDates[stateKey] ?? [];
  const expandedSet = new Set(storedDates.length ? [storedDates[storedDates.length - 1]] : []);
  const learnedCount = letterWords.filter((w) => w.learningStatus === 'learned').length;

  const locale = uiLanguage;

  return (
    <section className="animate-page-in">
      <div className="relative mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{letterKey} — {levelParam}</h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {t('letter.subtitle', 'Words beginning with {letter} · {lang}', { letter: letterDisplay, lang: lang.name })}
            </p>
            {/* Phone: the two stat chips ride the header's top-right corner
                (the session badge pattern); desktop keeps them under the
                subtitle. */}
            <div className="mt-2.5 flex flex-wrap gap-2.5 max-md:absolute max-md:right-0 max-md:top-0 max-md:mt-0">
              <StatChip><strong>{fmt(letterWords.length)}</strong>&nbsp;{letterWords.length === 1 ? t('letter.savedCountOne', 'word saved') : t('letter.savedCountMany', 'words saved')}</StatChip>
              {letterWords.length > 0 ? (
                <StatChip><strong>{fmt(learnedCount)}</strong>&nbsp;{t('letter.learnedTail', 'learned')}</StatChip>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {letterWords.length === 0 && groups.length === 1 ? (
        <EmptyState
          icon={<BookOpen className="h-[22px] w-[22px]" />}
          title={t('letter.emptyTitle', 'No words under {letter} yet', { letter: letterDisplay })}
          text={t('letter.emptyText', 'The AI picks which words belong here — each lesson files them under the day you learn them. Capture words you meet in My words.', { letter: letterDisplay })}
        />
      ) : (
        <>
          <DailyAccordion
            groups={visibleGroups}
            expanded={expandedSet}
            today={today}
            stateKey={stateKey}
            locale={locale}
            letterDisplay={letterDisplay}
            onToggle={(date, open) => void setDateSectionExpanded(stateKey, date, open)}
            renderWord={(w) => (
              <div
                key={w.id}
                ref={(node) => {
                  if (node) wordRefs.current.set(w.id, node);
                  else wordRefs.current.delete(w.id);
                }}
              >
                <WordCard
                  word={w}
                  language={lang}
                  flash={flashId === w.id}
                  onEdit={(word) => openWordForm({ languageCode: lang.code, level: levelParam as CefrLevel, letterKey, word })}
                  onReview={(word) => openReviewSession([word], t('overview.quickReview', 'Quick review'))}
                />
              </div>
            )}
          />
          {groups.length > pageSize ? (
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
                  {[...new Set([INITIAL_DATES, 10, 20, 50, 100])].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </label>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
