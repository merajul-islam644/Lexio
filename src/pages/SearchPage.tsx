import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Search as SearchIcon } from 'lucide-react';
import { z } from 'zod';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { formatDateMedium, isValidDateStr } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import type { LearningWord } from '@/types';
import { LangMark } from '@/components/ui/badge';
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
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t('search.title', 'Word Finder')}</h1>
        <p className="mt-1 text-[14px] text-fg2">{t('search.subtitle', 'Across words, meanings, example sentences and notes.')}</p>
      </div>

      <div className="relative mb-3.5">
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

      <Card className="mb-3.5 p-4">
        <div className="flex flex-wrap gap-3">
          <Field label={t('search.scope', 'Language scope')}>
            <Select value={scope} onChange={(e) => setScope(e.target.value)} className="py-1.5 text-[13px]">
              <option value="active">{t('search.scopeActive', 'This language ({lang})', { lang: lang.name })}</option>
              <option value="all">{t('search.scopeAll', 'All languages')}</option>
            </Select>
          </Field>
          <Field label={t('filter.level', 'CEFR level')}>
            <Select value={level} onChange={(e) => setLevel(e.target.value)} className="py-1.5 text-[13px]">
              <option value="">{t('filter.allLevels', 'All levels')}</option>
              {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          </Field>
          <Field label={t('filter.letter', 'Letter')}>
            <Select value={letter} onChange={(e) => setLetter(e.target.value)} className="py-1.5 text-[13px]">
              <option value="">{t('filter.allLetters', 'All letters')}</option>
              {lang.alphabet.map((l) => <option key={l.key} value={l.key}>{l.display}</option>)}
            </Select>
          </Field>
          <Field label={t('filter.difficulty', 'Difficulty')}>
            <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="py-1.5 text-[13px]">
              <option value="">{t('filter.anyDifficulty', 'Any difficulty')}</option>
              <option value="easy">{t('diff.easy', 'Easy')}</option>
              <option value="medium">{t('diff.medium', 'Medium')}</option>
              <option value="hard">{t('diff.hard', 'Hard')}</option>
            </Select>
          </Field>
          <Field label={t('filter.forgotten', 'Forgotten flag')}>
            <Select value={forgotten} onChange={(e) => setForgotten(e.target.value)} className="py-1.5 text-[13px]">
              <option value="">{t('filter.any', 'Any')}</option>
              <option value="yes">{t('queue.forgotten', 'Forgotten often')}</option>
              <option value="no">{t('filter.notMarked', 'Not marked')}</option>
            </Select>
          </Field>
          <Field label={t('filter.status', 'Learning status')}>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="py-1.5 text-[13px]">
              <option value="">{t('filter.anyStatus', 'Any status')}</option>
              <option value="not_learned">{t('status.notLearned', 'Not learned')}</option>
              <option value="learning">{t('status.learning', 'Learning')}</option>
              <option value="learned">{t('status.learned', 'Learned')}</option>
            </Select>
          </Field>
          <Field label={t('search.addedFrom', 'Added from')}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="py-1.5 text-[13px]" />
          </Field>
          <Field label={t('search.addedTo', 'Added to')}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="py-1.5 text-[13px]" />
          </Field>
          <Field label={t('search.semantic', 'Semantic (AI)')}>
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
          <div className="flex items-end">
            <button
              type="button"
              onClick={reset}
              className="rounded-btn px-2.5 py-1.5 text-[13px] font-semibold text-fg2 hover:bg-surface2 hover:text-fg"
            >
              {t('search.reset', 'Reset')}
            </button>
          </div>
        </div>
      </Card>

      <p className="mb-2.5 px-0.5 text-[13px] text-fg2" aria-live="polite">{countText}</p>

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
                <span className="text-[15px] font-bold text-fg" lang={w.languageCode}>
                  <Highlight text={w.word} q={q.trim()} />
                </span>
                <span className="text-[13px] text-fg2">{w.meaning}</span>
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
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
          <span className="text-[13px] text-fg2">{t('search.pageOf', 'Page {page} of {total}', { page: safePage, total: totalPages })}</span>
          <Button size="sm" variant="secondary" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
            ‹ {t('search.prevPage', 'Previous')}
          </Button>
          <Button size="sm" variant="secondary" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
            {t('search.nextPage', 'Next')} ›
          </Button>
          <label className="ml-2 flex items-center gap-1.5 text-[12.5px] text-fg2">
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-[120px] flex-col gap-1">
      <span className="text-[11.5px] font-semibold text-fg2">{label}</span>
      {children}
    </label>
  );
}
