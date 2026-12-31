import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, Search as SearchIcon, SlidersHorizontal, X } from 'lucide-react';
import { z } from 'zod';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { formatDateMedium, isValidDateStr } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { cn } from '@/utils/cn';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import type { LearningWord } from '@/types';
import { LangMark, StatChip } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function Snippet({ word, q }: { word: LearningWord; q: string }) {
  const { t } = useLocalization();
  const fields: [string, string][] = [
    [t('search.fieldWord', 'Word'), word.word],
    [t('search.fieldMeaning', 'Meaning'), word.meaning],
    [t('search.fieldExample', 'Example'), word.exampleSentence],
    [t('search.fieldNotes', 'Notes'), word.notes],
  ];
  const needle = q.toLowerCase();
  for (const [label, text] of fields) {
    if (!text) continue;
    const idx = text.toLowerCase().indexOf(needle);
    if (idx === -1) continue;
    const start = Math.max(0, idx - 30);
    const end = Math.min(text.length, idx + q.length + 30);
    return (
      <span className="mt-0.5 block truncate text-xs text-fg2">
        {label}: {start > 0 ? '…' : ''}
        {text.slice(start, idx)}
        <mark>{text.slice(idx, idx + q.length)}</mark>
        {text.slice(idx + q.length, end)}
        {end < text.length ? '…' : ''}
      </span>
    );
  }
  return null;
}

export default function SearchPage() {
  const profile = useAppStore((s) => s.profile);
  const words = useAppStore((s) => s.words);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const { t, language: uiLanguage } = useLocalization();
  const lang = getLanguage(activeLanguageCode);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');

  const [q, setQ] = useState('');
  const [scope, setScope] = useState('active');
  const [level, setLevel] = useState('');
  const [letter, setLetter] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [forgotten, setForgotten] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const aiOk = useAiConfigured();
  const outLang = useAiOutputLanguage();
  const [semantic, setSemantic] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMatches, setAiMatches] = useState<Record<string, string> | null>(null);
  const [aiTruncated, setAiTruncated] = useState(false);
  const [aiErr, setAiErr] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Scope + filters without the text query — the semantic search pool.
  const filtered = useMemo(() => {
    let list = words.filter((w) => (scope === 'all' ? true : w.languageCode === lang?.code));
    if (level) list = list.filter((w) => w.cefrLevel === level);
    if (letter) list = list.filter((w) => w.letterKey === letter);
    if (difficulty) list = list.filter((w) => w.difficulty === difficulty);
    if (forgotten) list = list.filter((w) => w.isFrequentlyForgotten === (forgotten === 'yes'));
    if (status) list = list.filter((w) => w.learningStatus === status);
    if (from && isValidDateStr(from)) list = list.filter((w) => w.learningDate >= from);
    if (to && isValidDateStr(to)) list = list.filter((w) => w.learningDate <= to);
    return list;
  }, [words, lang, scope, level, letter, difficulty, forgotten, status, from, to]);

  // AI semantic match: sends a capped word list, gets back ids + reasons.
  useEffect(() => {
    if (!semantic || !aiOk) return;
    const text = q.trim();
    if (text.length < 3) { setAiMatches(null); return; }
    const timer = setTimeout(async () => {
      setAiBusy(true);
      setAiErr('');
      try {
        const list = filtered.slice(0, 150);
        setAiTruncated(filtered.length > 150);
        if (list.length === 0) { setAiMatches({}); return; }
        // Models sometimes answer with the bare array instead of {matches:[…]}
        // and stringify ids — accept both shapes, coerce ids.
        const matchSchema = z.object({ id: z.coerce.number(), reason: z.string() });
        const res = await chatJson(
          z.union([z.object({ matches: z.array(matchSchema) }), z.array(matchSchema)]),
          [
            { role: 'system', content: `You do semantic matching over a language learner's vocabulary. Be liberal about meaning — "work-related", "feelings", "food" can match across words and notes.` },
            { role: 'user', content: `Query: "${text}"\nVocabulary entries (id|word|meaning):\n${list.map((w, i) => `${i}|${w.word}|${w.meaning.slice(0, 60)}`).join('\n')}\n\nWhich entries match the QUERY by meaning, not just by literal text? Return 3–15 best matches as a JSON array of { id, reason } (or { "matches": [...] }). reason: one short sentence in ${outLang.name} (${outLang.code}) — the learner's interface language.` },
          ],
          { maxTokens: 900, temperature: 0.2 },
        );
        const matches = Array.isArray(res) ? res : res.matches;
        const map: Record<string, string> = {};
        for (const m of matches) {
          const item = list[m.id];
          if (item && Number.isInteger(m.id) && m.id >= 0 && m.id < list.length) map[item.id] = m.reason;
        }
        setAiMatches(map);
      } catch (e) {
        setAiErr(e instanceof Error ? e.message : 'AI request failed');
        setAiMatches(null);
      } finally {
        setAiBusy(false);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [q, semantic, aiOk, filtered]);

  const results = useMemo(() => {
    let list = filtered;
    if (semantic) {
      if (!aiMatches) return [];
      list = list.filter((w) => aiMatches[w.id] !== undefined);
    } else {
      const needle = q.trim().toLowerCase();
      if (needle) {
        list = list.filter((w) =>
          [w.word, w.meaning, w.exampleSentence, w.notes].some((f) => (f || '').toLowerCase().includes(needle)));
      }
    }
    // Dictionary order — alphabetical by word, like every other list.
    return [...list].sort((a, b) => a.word.localeCompare(b.word));
  }, [semantic, aiMatches, filtered, q]);

  // Any change to query/filters/matches/page size sends the reader back to page 1.
  useEffect(() => { setPage(1); }, [q, scope, level, letter, difficulty, forgotten, status, from, to, semantic, aiMatches, pageSize]);

  if (!lang || !profile) return null;

  const totalPages = Math.max(1, Math.ceil(results.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = results.slice((safePage - 1) * pageSize, safePage * pageSize);

  const anyFilter = scope === 'all' || level || letter || difficulty || forgotten || status || from || to;
  const n = fmt(results.length);
  const countText = q.trim()
    ? results.length === 1
      ? t('search.resultsForOne', '{n} result for “{q}”', { n, q: q.trim() })
      : t('search.resultsForMany', '{n} results for “{q}”', { n, q: q.trim() })
    : anyFilter
      ? results.length === 1
        ? t('search.matchFiltersOne', '{n} word matches the filters', { n })
        : t('search.matchFiltersMany', '{n} words match the filters', { n })
      : results.length === 1
        ? t('search.inViewOne', '{n} word in view', { n })
        : t('search.inViewMany', '{n} words in view', { n });

  const reset = () => {
    setQ(''); setScope('active'); setLevel(''); setLetter(''); setDifficulty('');
    setForgotten(''); setStatus(''); setFrom(''); setTo('');
  };

  return (
    <section className="animate-page-in">
      <div className="relative mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t('search.title', 'Word Finder')}</h1>
        <p className="mt-1 text-[14px] text-fg2">{t('search.subtitle', 'Across words, meanings, example sentences and notes.')}</p>
        {/* Phone: the live result count rides top-right of the title — the
            review page's queue-badge pattern. Desktop keeps the in-flow count
            line below the filters card (one aria-live is ever visible, so
            screen readers never hear the count twice). */}
        <p aria-live="polite" className="max-md:absolute max-md:right-0 max-md:top-0 md:hidden">
          <StatChip className="max-w-[230px] text-[12px] wrap-break-word">{countText}</StatChip>
        </p>
      </div>

      {/* Phone: search box and the filters toggle share one row (the review-page
          header pattern); desktop keeps the full-width input, toggle hidden. */}
      <div className="relative mb-3.5 flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg3">
            <SearchIcon className="h-[18px] w-[18px]" />
          </span>
          <Input
            type="search"
            aria-label={t('overview.searchAria', 'Search vocabulary')}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('search.placeholder', 'Search your {lang} vocabulary…', { lang: lang.name })}
            className="rounded-xl py-3 pl-10 text-[15px]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-3 text-[13.5px] font-semibold text-fg2 md:hidden"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {t('search.filters', 'Filters')}
          <ChevronDown className={cn("h-4 w-4 text-fg3 transition-transform", filtersOpen && "rotate-180")} />
        </button>
      </div>
      <Card className={cn('mb-3.5 p-4 max-md:hidden', filtersOpen && 'max-md:block')}>
        {/* Phone-only panel header: title + X — the toggle button sits above
            and scrolls away, so the panel closes from inside too. */}
        <div className="mb-2 flex items-center justify-between md:hidden">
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
        {/* Phone: a 2-column grid — scope on its own full row, selects paired
            (level/letter, difficulty/forgotten, status/per-page, from/to dates),
            Semantic spanning both, Reset bottom-right under a divider. Desktop
            keeps the free-flowing flex wrap; every mobile class is max-md-scoped. */}
        <div className="flex flex-wrap gap-3 max-md:grid max-md:grid-cols-2">
          <Field label={t('search.scope', 'Language scope')} className="max-md:col-span-2">
            <Select value={scope} onChange={(e) => setScope(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="active">{t('search.scopeActive', 'This language ({lang})', { lang: lang.name })}</option>
              <option value="all">{t('search.scopeAll', 'All languages')}</option>
            </Select>
          </Field>
          <Field label={t('filter.level', 'CEFR level')}>
            <Select value={level} onChange={(e) => setLevel(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="">{t('filter.allLevels', 'All levels')}</option>
              {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          </Field>
          <Field label={t('filter.letter', 'Letter')}>
            <Select value={letter} onChange={(e) => setLetter(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="">{t('filter.allLetters', 'All letters')}</option>
              {lang.alphabet.map((l) => <option key={l.key} value={l.key}>{l.display}</option>)}
            </Select>
          </Field>
          <Field label={t('filter.difficulty', 'Difficulty')}>
            <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="">{t('filter.anyDifficulty', 'Any difficulty')}</option>
              <option value="easy">{t('diff.easy', 'Easy')}</option>
              <option value="medium">{t('diff.medium', 'Medium')}</option>
              <option value="hard">{t('diff.hard', 'Hard')}</option>
            </Select>
          </Field>
          <Field label={t('filter.forgotten', 'Forgotten flag')}>
            <Select value={forgotten} onChange={(e) => setForgotten(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="">{t('filter.any', 'Any')}</option>
              <option value="yes">{t('queue.forgotten', 'Forgotten often')}</option>
              <option value="no">{t('filter.notMarked', 'Not marked')}</option>
            </Select>
          </Field>
          <Field label={t('filter.status', 'Learning status')}>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0">
              <option value="">{t('filter.anyStatus', 'Any status')}</option>
              <option value="not_learned">{t('status.notLearned', 'Not learned')}</option>
              <option value="learning">{t('status.learning', 'Learning')}</option>
              <option value="learned">{t('status.learned', 'Learned')}</option>
            </Select>
          </Field>
          {/* Per page is a list setting, not a filter — but on phones the pager
              row has no room for it, so it parks beside Learning status there
              (mobile only; desktop keeps it beside the pager). Both selects
              share the same state. DOM order matters: between status and the
              dates, so the 2-column grid pairs correctly. */}
          <div className="md:hidden">
            <Field label={t('search.perPage', 'Per page')}>
              <Select
                value={String(pageSize)}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="min-h-[44px] py-1.5 text-[13px]"
                aria-label={t('search.perPage', 'Per page')}
              >
                {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={t('search.addedFrom', 'Added from')}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0" />
          </Field>
          <Field label={t('search.addedTo', 'Added to')}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="min-h-[44px] py-1.5 text-[13px] md:min-h-0" />
          </Field>
          <Field label={t('search.semantic', 'Semantic (AI)')} className="max-md:col-span-2">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                className="h-[18px] w-[18px] cursor-pointer accent-accent"
                checked={semantic}
                onChange={(e) => {
                  if (e.target.checked && !aiOk) {
                    toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
                    e.target.checked = false;
                    return;
                  }
                  setSemantic(e.target.checked); setAiMatches(null); setAiErr('');
                }}
              />
              {t('search.semanticOn', 'Match by meaning')}
            </label>
          </Field>
          <div className="flex items-end max-md:col-span-2 max-md:justify-end max-md:border-t max-md:border-line max-md:pt-3">
            <button
              type="button"
              onClick={reset}
              className="min-h-[44px] rounded-btn px-3 py-1.5 text-[13px] font-semibold text-fg2 hover:bg-surface2 hover:text-fg md:min-h-0 md:px-2.5"
            >
              {t('search.reset', 'Reset')}
            </button>
          </div>
        </div>
      </Card>

      <p className="mb-2.5 px-0.5 text-[13px] text-fg2 max-md:hidden" aria-live="polite">{countText}</p>

      {semantic ? (
        aiErr ? (
          <p role="alert" className="mb-2.5 px-0.5 text-[13px] text-danger-strong">{aiErr}</p>
        ) : aiBusy ? (
          <p className="mb-2.5 px-0.5 text-[13px] text-fg2" role="status">✨ {t('search.semanticBusy', 'AI is matching your words by meaning…')}</p>
        ) : aiTruncated ? (
          <p className="mb-2.5 px-0.5 text-[12px] text-fg3">{t('search.semanticCapped', 'Searched the first 150 entries of your vocabulary.')}</p>
        ) : null
      ) : null}

      {results.length === 0 ? (
        <EmptyState
          icon={<SearchIcon className="h-[22px] w-[22px]" />}
          title={q.trim()
            ? t('search.noMatchTitle', 'Nothing matches “{q}”', { q: q.trim() })
            : t('search.noWordsTitle', 'No words match')}
          text={t('search.noMatchText', 'Search covers the word, its meaning, example sentences and notes. Try a shorter query or fewer filters.')}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {pageRows.map((w) => (
            <Link
              key={w.id}
              to={`/language/${w.languageCode}/${w.cefrLevel}/${encodeURIComponent(w.letterKey)}?w=${encodeURIComponent(w.id)}`}
              className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 no-underline transition-colors hover:border-accent"
            >
              <LangMark mark={getLanguage(w.languageCode)?.mark ?? '?'} small className="mt-0.5" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="min-w-0 wrap-break-word text-[15px] font-bold text-fg" lang={w.languageCode}>
                  <Highlight text={w.word} q={q.trim()} />
                </span>
                <span className="wrap-break-word text-[13px] text-fg2 max-md:line-clamp-2">{w.meaning}</span>
                {semantic && aiMatches?.[w.id] ? (
                  <span className="mt-0.5 block truncate text-xs text-accent-strong">✨ {t('search.matchedBy', 'AI match: {reason}', { reason: aiMatches[w.id] })}</span>
                ) : null}
                {q.trim() && !semantic ? <Snippet word={w} q={q.trim()} /> : null}
              </span>
              <span className="whitespace-nowrap pt-0.5 text-xs text-fg2">
                {w.cefrLevel} / {w.letterKey} · {formatDateMedium(w.learningDate, uiLanguage)}
              </span>
            </Link>
          ))}
        </div>
      )}

      {results.length > pageSize ? (
        /* Phone: a real pager — [‹ Previous] [ Page 1 of 9 ] [ Next ›], equal-width
           44px buttons flanking a centered indicator ("Per page" lives in the
           filters card there). Desktop keeps its compact centered row. */
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
            ‹ {t('search.prevPage', 'Previous')}
          </Button>
          <span className="whitespace-nowrap px-1 text-[13px] text-fg2 tabular-nums">{t('search.pageOf', 'Page {page} of {total}', { page: safePage, total: totalPages })}</span>
          <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
            {t('search.nextPage', 'Next')} ›
          </Button>
          <label className="ml-auto flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-fg2 max-md:hidden">
            {t('search.perPage', 'Per page')}
            <Select
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="w-[70px] py-1 text-[12.5px]"
              aria-label={t('search.perPage', 'Per page')}
            >
              {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </label>
        </div>
      ) : null}
    </section>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('flex min-w-[120px] flex-col gap-1', className)}>
      <span className="text-[11.5px] font-semibold text-fg2">{label}</span>
      {children}
    </label>
  );
}
