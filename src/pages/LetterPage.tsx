import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Lock, Plus, Sparkles } from 'lucide-react';
import { getLanguage, getSupportLanguage, isCefrLevel, isValidLetter } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { computeLevelAccess } from '@/lib/levels';
import { formatDateLong, todayInTZ } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { useAiConfigured } from '@/lib/ai';
import { AiWordImport } from '@/components/learning/AiWordImport';
import type { CefrLevel, LearningWord } from '@/types';
import { StatChip } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogHeader } from '@/components/ui/dialog';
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
  const { t } = useLocalization();

  const [visibleCount, setVisibleCount] = useState(INITIAL_DATES);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [booted, setBooted] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const aiOk = useAiConfigured();
  const [aiImport, setAiImport] = useState<'suggest' | 'paste' | null>(null);
  const wordRefs = useRef(new Map<string, HTMLDivElement>());
  const navigate = useNavigate();

  const lang = getLanguage(langParam);
  const letterKey = letterParam ? decodeURIComponent(letterParam) : '';
  const letterDisplay = lang?.alphabet.find((l) => l.key === letterKey)?.display ?? letterKey;

  // Level ladder: on a locked level the AI words button explains the blocker
  // and offers the jump back to the level that still needs words.
  const blocker = useMemo(
    () => (lang && levelParam && isCefrLevel(levelParam)
      ? computeLevelAccess(words, lang.code, settings.levelTargets).blockerFor(levelParam)
      : null),
    [words, lang, levelParam, settings.levelTargets],
  );
  const openAiImport = () => {
    if (blocker) setLockOpen(true);
    else setAiImport('suggest');
  };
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

  // Deep link: /language/de/A1/A?w=<id> — expand that day, scroll, flash,
  // then consume the param so refreshes don't yank the scroll around.
  const deepLinkId = searchParams.get('w');
  useEffect(() => {
    if (!valid || !deepLinkId || groups.length === 0) return;
    const target = letterWords.find((w) => w.id === deepLinkId);
    if (!target) return;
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

  // Ensure today's section is expanded on first visit (persisted afterwards).
  useEffect(() => {
    if (!valid || !profile || booted) return;
    const key = `${lang?.code}|${levelParam}|${letterKey}`;
    if (!(key in settings.expandedDates)) {
      const initial = groups.some((g) => g.date === today) ? [today] : [];
      void setDateSectionExpanded(key, today, initial.includes(today)).then(() => setBooted(true));
    } else {
      setBooted(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid, profile, groups.length]);

  if (!valid || !profile || !lang || !levelParam) {
    return <NotFoundPage language={langParam} level={levelParam} letter={letterKey} />;
  }

  const stateKey = `${lang.code}|${levelParam}|${letterKey}`;
  const expandedSet = new Set(settings.expandedDates[stateKey] ?? (groups.some((g) => g.date === today) ? [today] : []));
  const learnedCount = letterWords.filter((w) => w.learningStatus === 'learned').length;

  const openAdd = () => {
    openWordForm({ languageCode: lang.code, level: levelParam as CefrLevel, letterKey });
  };

  const locale = getSupportLanguage(profile.preferredSupportLanguage).code;

  return (
    <section className="animate-page-in">
      <div className="mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div
            aria-hidden="true"
            className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-card bg-accent-soft text-[36px] font-bold text-accent-strong max-md:h-14 max-md:w-14 max-md:text-[26px]"
          >
            {letterDisplay}
          </div>
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{letterKey} — {levelParam}</h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {t('letter.subtitle', 'Words beginning with {letter} · {lang}', { letter: letterDisplay, lang: lang.name })}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2.5">
              <StatChip><strong>{fmt(letterWords.length)}</strong>&nbsp;{letterWords.length === 1 ? t('letter.savedCountOne', 'word saved') : t('letter.savedCountMany', 'words saved')}</StatChip>
              {letterWords.length > 0 ? (
                <StatChip><strong>{fmt(learnedCount)}</strong>&nbsp;{t('letter.learnedTail', 'learned')}</StatChip>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5 self-end max-md:self-stretch">
          {aiOk ? (
            <Button variant="secondary" onClick={openAiImport}>
              <Sparkles className="h-4 w-4" />
              {t('ai.letterBtn', 'AI words')}
            </Button>
          ) : null}
          <Button onClick={openAdd}>
            <Plus className="h-4 w-4" />
            {t('letter.addWord', 'Add word')}
          </Button>
        </div>
      </div>

      {!booted ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('letter.loading', 'Loading')}>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : letterWords.length === 0 && groups.length === 1 ? (
        <EmptyState
          icon={<BookOpen className="h-[22px] w-[22px]" />}
          title={t('letter.emptyTitle', 'No words under {letter} yet', { letter: letterDisplay })}
          text={t('letter.emptyText', 'Add your first “{letter}” word — it will be filed under today’s date.', { letter: letterDisplay })}
          action={(
            <div className="flex flex-wrap justify-center gap-2.5">
              {aiOk ? (
                <Button variant="secondary" onClick={openAiImport}>
                  <Sparkles className="h-4 w-4" />
                  {t('ai.letterBtn', 'AI words')}
                </Button>
              ) : null}
              <Button onClick={openAdd}><Plus className="h-4 w-4" /> {t('letter.addWord', 'Add word')}</Button>
            </div>
          )}
        />
      ) : (
        <>
          <DailyAccordion
            groups={groups.slice(0, visibleCount)}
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
            onAddForToday={openAdd}
          />
          {groups.length > visibleCount ? (
            <div className="mt-3 text-center">
              <Button variant="ghost" onClick={() => setVisibleCount((c) => c + 10)}>
                {groups.length - visibleCount === 1
                  ? t('letter.showOlderOne', 'Show {n} older date', { n: fmt(groups.length - visibleCount) })
                  : t('letter.showOlderMany', 'Show {n} older dates', { n: fmt(groups.length - visibleCount) })}
              </Button>
            </div>
          ) : null}
        </>
      )}

      {aiImport ? (
        <AiWordImport
          open
          onOpenChange={(o) => { if (!o) setAiImport(null); }}
          languageCode={lang.code}
          level={levelParam as CefrLevel}
          letter={letterKey}
          mode={aiImport}
          onAdded={() => setVisibleCount((c) => Math.max(c, INITIAL_DATES))}
        />
      ) : null}

      {blocker ? (
        <Dialog open={lockOpen} onOpenChange={setLockOpen}>
          <DialogContent size="sm">
            <DialogHeader title={t('overview.lockedTitle', '{level} is locked', { level: levelParam })} />
            <DialogBody>
              <div className="flex items-start gap-2.5 rounded-btn border border-line bg-surface2 px-3 py-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-fg3" />
                <p className="text-[13.5px] text-fg2">
                  {t('overview.lockedText', 'Add {need} more words at {prev} to unlock {level}.', { need: fmt(blocker.need), prev: blocker.level, level: levelParam })}
                </p>
              </div>
              <div className="mt-3 flex gap-2.5">
                <Button onClick={() => { setLockOpen(false); void navigate(`/language/${lang.code}/${blocker.level}`); }}>
                  {t('overview.goToLevel', 'Go to {level}', { level: blocker.level })}
                </Button>
                <Button variant="secondary" onClick={() => setLockOpen(false)}>
                  {t('overview.gateClose', 'Close')}
                </Button>
              </div>
            </DialogBody>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
