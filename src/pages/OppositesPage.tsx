/** Antonym / Synonym — one page, two modes. Pair search over the learner's
 *  OWN vocabulary: the AI only matches words from the learner's saved
 *  lessons (nothing invented — every pair is re-verified against the
 *  vocabulary before saving), and the pair carries the learner's own
 *  meanings and example sentences. Both kinds live in the same OppositePair
 *  collection, separated by the `kind` field. Found pairs save straight
 *  into the collection and live ON THIS PAGE in the Saved pairs list.
 *  Saved pairs survive sessions and can be removed. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { ArrowLeftRight, BookOpen, BookOpenText, Combine, Equal, FlipHorizontal2, Sparkles, Trash2 } from 'lucide-react';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { chatJson, AiGatewayError, useAiConfigured } from '@/lib/ai';
import { computeLevelAccess, normalizeWordKey } from '@/lib/levels';
import { createOppositePair, deleteOppositePair, readOppositePairs } from '@/services/db';
import type { LanguageCatalogEntry, LearningWord, OppositePairRecord, PairKind } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { PairReading } from '@/components/learning/PairReading';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, EmptyState } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';

/** What the AI returns from a vocabulary scan: just the two words of each
 *  pair it found. Meanings, examples and translations are NOT asked for —
 *  they already live in the learner's own word records and travel from
 *  there into the saved pair, so nothing is invented. */
const pairSchema = z.array(z.object({
  word: z.string().min(1),
  opposite: z.string().min(1),
}));

/** Identity of a pair regardless of side order — the dedupe key for saved
 *  opposites: the same two words cannot be saved as two pairs. */
function sortedPairKey(a: string, b: string): string {
  return [normalizeWordKey(a), normalizeWordKey(b)].sort().join('|');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The pair row: the two words sit at the two ENDS of the row, joined by a
 *  connector line that fills the width (the relation glyph rides the line's
 *  middle — ↔ for antonyms, = for synonyms) — the line carries the eye from
 *  one word to the other in one sweep and the row uses its full width
 *  instead of floating in dead margins. The meanings line up the same way
 *  beneath, and each example sits under its own side. */
function PairBody({ pair, lang }: {
  pair: OppositePairRecord;
  lang: LanguageCatalogEntry;
}) {
  const Join = pair.kind === 'synonym' ? Equal : ArrowLeftRight;
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="min-w-0 wrap-break-word text-[16px] font-bold text-fg" lang={lang.code}>{pair.word}</span>
        <span aria-hidden="true" className="relative h-px min-w-10 flex-1 bg-line2">
          <Join className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3" />
        </span>
        <span className="min-w-0 wrap-break-word text-[16px] font-bold text-fg" lang={lang.code}>{pair.opposite}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-3 text-[12.5px] text-fg2">
        <span className="min-w-0 truncate">{pair.wordMeaning}</span>
        <span aria-hidden="true" className="relative h-px min-w-10 flex-1 bg-line">
          <Join className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3 opacity-60" />
        </span>
        <span className="min-w-0 truncate text-right">{pair.oppositeMeaning}</span>
      </div>
      {pair.wordExample || pair.oppositeExample ? (
        <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] leading-snug max-md:grid-cols-1">
          <div className="min-w-0">
            {pair.wordExample ? (
              <p className="italic text-fg" lang={lang.code}>“{pair.wordExample}”</p>
            ) : null}
            {pair.wordExampleTranslation ? (
              <p className="text-fg3">— {pair.wordExampleTranslation}</p>
            ) : null}
          </div>
          <div className="min-w-0 md:text-right">
            {pair.oppositeExample ? (
              <p className="italic text-fg" lang={lang.code}>“{pair.oppositeExample}”</p>
            ) : null}
            {pair.oppositeExampleTranslation ? (
              <p className="text-fg3">— {pair.oppositeExampleTranslation}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function OppositesPage({ mode = 'antonym' }: { mode?: PairKind }) {
  const profile = useAppStore((s) => s.profile);
  const words = useAppStore((s) => s.words);
  const settings = useAppStore((s) => s.settings);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const navigate = useNavigate();
  const { t } = useLocalization();
  const aiOk = useAiConfigured();
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');

  const [allSaved, setAllSaved] = useState<OppositePairRecord[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState('');
  // The "nothing to pair" explainer — a MODAL, not an inline line or a
  // toast: it is the run's whole answer and deserves the weight (and it
  // cannot auto-dismiss). 'vocab' = too few words saved at all; 'none' =
  // words exist but the scan found no pairs of this kind among them.
  const [noneOpen, setNoneOpen] = useState<'' | 'vocab' | 'none'>('');
  const [removing, setRemoving] = useState<OppositePairRecord | null>(null);
  const [reading, setReading] = useState(false);
  // Saved-list filters + pagination — the review queue's pattern.
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const lang = getLanguage(activeLanguageCode);
  // Pairs land at the working lesson level — informational, recorded with
  // the pair at save time.
  const lessonLevel = useMemo(
    () => (lang ? computeLevelAccess(words, lang.code, settings.levelTargets).lessonLevel : 'A1'),
    [words, lang, settings.levelTargets],
  );
  // Saved pairs of the active language AND this page's kind, newest first —
  // one collection holds both kinds, the pages only differ by this filter.
  const saved = useMemo(
    () => allSaved.filter((r) => r.languageCode === (lang?.code ?? '') && r.kind === mode),
    [allSaved, lang, mode],
  );
  const savedKeys = useMemo(
    () => new Set(saved.map((r) => sortedPairKey(r.word, r.opposite))),
    [saved],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = saved.filter((r) => {
      if (levelFilter && r.cefrLevel !== levelFilter) return false;
      if (!q) return true;
      return [r.word, r.opposite, r.wordMeaning, r.oppositeMeaning, r.wordExample, r.oppositeExample]
        .some((f) => (f || '').toLowerCase().includes(q));
    });
    // Dictionary order: alphabetically by the pair's first word, then its
    // opposite — the same A→Z rule the topics rows follow.
    return [...hits].sort((a, b) =>
      a.word.localeCompare(b.word) || a.opposite.localeCompare(b.opposite));
  }, [saved, query, levelFilter]);
  const hasFilters = Boolean(query.trim() || levelFilter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Load the persisted library once — the gateway's RLS already scopes it
  // to this learner.
  useEffect(() => {
    let cancelled = false;
    readOppositePairs()
      .then((rows) => { if (!cancelled) setAllSaved(rows); })
      .catch(() => { if (!cancelled) setAllSaved([]); })
      .finally(() => { if (!cancelled) setLoadingSaved(false); });
    return () => { cancelled = true; };
  }, []);

  if (!profile || !lang) return null;

  const generate = async () => {
    if (busy) return;
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    setErr('');
    setBusy(true);
    try {
      // The learner's own vocabulary IS the source material: the AI only
      // pairs words from this list, and every pair is re-verified against it
      // before saving — nothing invented, nothing off-syllabus. Learning
      // stays on the learner's own track.
      const vocab = words.filter((w) => w.languageCode === lang.code);
      if (vocab.length < 2) {
        setNoneOpen('vocab');
        setBusy(false);
        return;
      }
      const byKey = new Map(vocab.map((w) => [normalizeWordKey(w.word), w] as const));
      const ask = mode === 'synonym'
        ? 'Find EVERY synonym pair among these words — ALL of them, as many as exist: two DIFFERENT words from the list that mean the same or nearly the same. Do not stop at a fixed count; the learner wants the complete set.'
        : 'Find EVERY antonym pair among these words — ALL of them, as many as exist: two DIFFERENT words from the list that are true opposites. Do not stop at a fixed count; the learner wants the complete set.';
      // The scan runs SERIAL over small chunks — the lesson builder's and
      // the topic organizer's proven pattern (a 60-word parallel ask once
      // died at the gateway and surfaced as a raw "Failed to fetch",
      // live-seen). Both status-carrying errors AND statusless network/WAF
      // drops get two short retries; a chunk that still fails is recorded,
      // never silently skipped.
      const CHUNK = 12;
      const chunks: LearningWord[][] = [];
      for (let i = 0; i < vocab.length; i += CHUNK) chunks.push(vocab.slice(i, i + CHUNK));
      const found: { word: string; opposite: string }[] = [];
      let scanError: unknown = null;
      const askScan = async (chunk: LearningWord[]) => {
        const call = () => chatJson(pairSchema, [
          { role: 'system', content: `You match word pairs inside a ${lang.name} learner's own vocabulary list. Only pair words that BOTH appear in the given list — never invent words, never use words outside the list. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
          { role: 'user', content: `The learner's vocabulary in ${lang.name} (word — meaning): ${chunk.map((w) => `"${w.word}" (${w.meaning.trim() || 'no meaning yet'})`).join('; ')}\n\n${ask} If no such pairs exist in the list, reply with an empty array []. Copy each word EXACTLY as written in the list. JSON array of objects with keys word and opposite.` },
        ], { maxTokens: 2500, temperature: 0.3, timeoutMs: 90000 });
        try {
          return await call();
        } catch (err) {
          for (const delay of [2500, 5000]) {
            await sleep(delay);
            try {
              return await call();
            } catch { /* keep the ladder — the last error rethrows */ }
          }
          throw err;
        }
      };
      for (const chunk of chunks) {
        if (scanError) break;
        try {
          found.push(...await askScan(chunk));
        } catch (e) {
          // One bad chunk must not sink the whole scan — record it, keep
          // the other chunks' results.
          scanError = scanError ?? e;
        }
      }
      if (scanError && found.length === 0) throw scanError;
      const raw = found;
      // Fail closed: BOTH sides must exist in the learner's vocabulary —
      // a word the AI invented never becomes a pair.
      const seen = new Set<string>();
      const clean: { a: LearningWord; b: LearningWord }[] = [];
      for (const p of raw) {
        const a = byKey.get(normalizeWordKey(p.word));
        const b = byKey.get(normalizeWordKey(p.opposite));
        if (!a || !b || a.id === b.id) continue;
        const key = sortedPairKey(a.word, b.word);
        if (seen.has(key)) continue;
        seen.add(key);
        clean.push({ a, b });
      }
      if (clean.length === 0) {
        // The honest "there isn't one" answer — no pairs in the learner's
        // own material, so nothing is saved and nothing is pretended.
        setNoneOpen('none');
        return;
      }
      // Auto-save with the learner's OWN meanings and example sentences —
      // the pair is a view over their lessons, not new content. Sequential
      // with light pacing and one quiet retry per pair, the pattern the
      // gateway's WAF has taught every bulk writer here.
      const known = new Set(savedKeys);
      let created = 0;
      let failed = 0;
      let done = 0;
      for (const { a, b } of clean) {
        const key = sortedPairKey(a.word, b.word);
        if (!known.has(key)) {
          let savedOk = false;
          for (const delay of [0, 1500]) {
            if (delay) await sleep(delay);
            try {
              const record = await createOppositePair({
                languageCode: lang.code,
                cefrLevel: a.cefrLevel,
                kind: mode,
                word: a.word,
                wordMeaning: a.meaning,
                wordExample: a.exampleSentence,
                wordExampleTranslation: a.sentenceTranslation,
                opposite: b.word,
                oppositeMeaning: b.meaning,
                oppositeExample: b.exampleSentence,
                oppositeExampleTranslation: b.sentenceTranslation,
              });
              known.add(key);
              setAllSaved((prev) => [record, ...prev]);
              created += 1;
              savedOk = true;
              break;
            } catch { /* one quiet retry, then honest failure */ }
          }
          if (!savedOk) failed += 1;
        }
        done += 1;
        setProgress({ done, total: clean.length });
        await sleep(400);
      }
      if (created > 0 && failed === 0) toast.success(t('opposites.foundToast', '{n} pairs found in your lessons and saved', { n: created }));
      else if (created > 0) toast(t('opposites.partialSavedToast', '{n} pairs saved, {m} failed — search again to retry', { n: created, m: failed }));
      else if (failed > 0) toast.error(t('opposites.noneSavedToast', 'Could not save the pairs — try again'));
      else toast(t('opposites.nothingNewToast', 'All found pairs are already saved'));
    } catch (e) {
      // A statusless gateway drop (WAF/network) reads as a raw
      // "Failed to fetch" — say what actually happened instead.
      setErr(e instanceof AiGatewayError && e.status === undefined
        ? t('opposites.scanFailed', 'The search could not reach the AI gateway — try again in a moment.')
        : e instanceof Error ? e.message : t('review.aiErr', 'AI request failed'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  /** Remove a saved pair from the collection and the list. */
  const removeSaved = async (record: OppositePairRecord) => {
    try {
      await deleteOppositePair(record.id);
      setAllSaved((prev) => prev.filter((r) => r.id !== record.id));
      toast(t('opposites.removedToast', '“{word} ↔ {opposite}” removed', { word: record.word, opposite: record.opposite }));
    } catch {
      toast.error(t('opposites.removeFailed', 'Could not remove the pair — try again'));
    }
  };

  const generateButton = (
    <Button onClick={() => void generate()} disabled={busy} title={aiOk ? undefined : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}>
      <Sparkles className="h-4 w-4" />
      {busy
        ? progress
          ? t('opposites.savingProgressLive', 'Saving… {done}/{total}', { done: progress.done, total: progress.total })
          : t('opposites.generating', 'Thinking…')
        : saved.length > 0
          ? t('opposites.regenerate', 'Regenerate')
          : mode === 'synonym'
            ? t('synonyms.generate', 'Generate synonyms')
            : t('opposites.generate', 'Generate opposites')}
    </Button>
  );

  return (
    <section className="animate-page-in">
      <div className="relative mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
              {mode === 'synonym' ? t('nav.synonyms', 'Synonyms') : t('nav.opposites', 'Antonyms')}
            </h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {mode === 'synonym'
                ? t('synonyms.subtitle', 'Synonym pairs the AI drafts for your level — generated pairs save here automatically as your own collection.')
                : t('opposites.subtitle', 'Antonym pairs the AI drafts for your level — generated pairs save here automatically as your own collection.')}
            </p>
            {/* Phone: the stat chips ride the header's top-right corner (the
                session badge pattern); desktop keeps them under the subtitle. */}
            <div className="mt-2.5 flex flex-wrap gap-2 max-md:absolute max-md:right-0 max-md:top-0 max-md:mt-0">
              <span className="inline-flex h-[26px] items-center rounded-full bg-accent-soft px-2.5 text-[12.5px] font-semibold text-accent-strong">
                {t('opposites.levelChip', 'Level {level}', { level: lessonLevel })}
              </span>
              <span className="inline-flex h-[26px] items-center rounded-full bg-surface2 px-2.5 text-[12.5px] font-semibold text-fg2">
                {t('opposites.savedCount', '{n} saved', { n: saved.length })}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-end max-md:self-stretch [&>button]:max-md:px-2 [&>button]:max-md:text-[12.5px] [&>button]:max-md:whitespace-nowrap">
          {generateButton}
          {/* The reading page: the CURRENT page's pairs as a quiet book —
              whichever slice of the pagination you are on is the one it
              reads (page 1 by default). */}
          <Button
            variant="secondary"
            disabled={visible.length === 0}
            title={visible.length === 0
              ? (saved.length === 0
                ? t('opposites.readEmptyTitle', 'Generate and save some pairs first — then read them here.')
                : t('opposites.readFilteredEmptyTitle', 'No pairs on this page match the filters.'))
              : undefined}
            onClick={() => setReading(true)}
          >
            <BookOpenText className="h-4 w-4" />
            {t('opposites.read', 'Read pairs')}
          </Button>
        </div>
      </div>

      {err ? <p role="alert" className="mb-3 text-[13px] text-danger-strong">{err}</p> : null}

      {saved.length > 0 ? (
        <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 sm:max-w-[280px]">
            <span className="text-[11.5px] font-semibold text-fg2">{t('filter.search', 'Search')}</span>
            <Input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              placeholder={t('opposites.searchPlaceholder', 'Word, meaning or example…')}
              className="px-2.5 py-1.5 text-[13px]"
            />
          </label>
          <ToolbarSelect label={t('filter.level', 'CEFR level')} value={levelFilter} onChange={(v) => { setLevelFilter(v); setPage(1); }}>
            <option value="">{t('filter.allLevels', 'All levels')}</option>
            {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((l) => <option key={l} value={l}>{l}</option>)}
          </ToolbarSelect>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setLevelFilter(''); setPage(1); }}>
              {t('review.clearFilters', 'Clear filters')}
            </Button>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t('opposites.savedListTitle', 'Saved pairs')}</CardTitle>
        </CardHeader>
        {loadingSaved ? (
          <p role="status" className="text-[13px] text-fg2">{t('grammar.loading', 'Loading')}</p>
        ) : saved.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-[22px] w-[22px]" />}
            title={t('opposites.emptyTitle', 'No saved pairs yet')}
            text={aiOk
              ? (mode === 'synonym'
                ? t('synonyms.emptyText', 'Generate a set of synonym pairs — each word with its meaning and a short example sentence — and save the ones worth keeping.')
                : t('opposites.emptyText', 'Generate a set of opposite pairs — each word with its meaning and a short example sentence — and save the ones worth keeping.'))
              : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
            action={(
              <div className="flex flex-col items-center gap-3">
                {generateButton}
                {!aiOk ? (
                  <Button size="sm" variant="secondary" onClick={() => navigate('/settings')}>
                    {t('ai.setup', 'Set up AI Gateway')}
                  </Button>
                ) : null}
              </div>
            )}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            small
            icon={<FlipHorizontal2 className="h-[22px] w-[22px]" />}
            title={t('opposites.noMatchesTitle', 'No pairs match these filters')}
            text={t('opposites.noMatchesText', 'Loosen a filter or clear them to see all saved pairs.')}
          />
        ) : (
          <div className="flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
            {visible.map((record) => (
              <div key={record.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <PairBody pair={record} lang={lang} />
                </div>
                <div className="shrink-0 self-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('opposites.remove', 'Remove')}
                    title={t('opposites.removeTitle', 'Remove this saved pair')}
                    onClick={() => setRemoving(record)}
                  >
                    <Trash2 className="h-4 w-4 text-fg3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        {filtered.length > pageSize ? (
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
      </Card>

      <ConfirmDialog
        open={removing !== null}
        title={t('opposites.removeConfirmTitle', 'Remove this pair?')}
        message={t('opposites.removeConfirm', '“{word} ↔ {opposite}” will be removed from your saved pairs.', { word: removing?.word ?? '', opposite: removing?.opposite ?? '' })}
        confirmLabel={t('opposites.remove', 'Remove')}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        onConfirm={async () => { if (removing) await removeSaved(removing); }}
      />

      {/* The "nothing to pair" modal — honest, heavy, and it cannot
          auto-dismiss like a toast. */}
      {noneOpen ? (
        <Dialog open onOpenChange={(o) => { if (!o) setNoneOpen(''); }}>
          <DialogContent size="sm">
            <DialogHeader
              title={noneOpen === 'vocab'
                ? t('overview.noWordsTitle', 'No words yet')
                : t(mode === 'synonym' ? 'synonyms.noneTitle' : 'opposites.noneTitle',
                    mode === 'synonym' ? 'No synonyms found' : 'No antonyms found')}
              onClose={() => setNoneOpen('')}
            />
            <DialogBody>
              <p className="text-[13.5px] leading-relaxed text-fg2">
                {noneOpen === 'vocab'
                  ? t('opposites.vocabTooSmall', 'Save a few lesson words first — then search your vocabulary for pairs.')
                  : t(mode === 'synonym' ? 'synonyms.noneFound' : 'opposites.noneFound',
                      mode === 'synonym'
                        ? 'No synonym pairs among your lesson words yet — save more words and search again.'
                        : 'No antonym pairs among your lesson words yet — save more words and search again.')}
              </p>
            </DialogBody>
            <DialogFooter className="justify-end">
              <Button onClick={() => setNoneOpen('')}>{t('action.gotIt', 'Got it')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {reading ? (
        <PairReading
          open={reading}
          onOpenChange={setReading}
          pairs={visible}
          language={lang}
          title={mode === 'synonym'
            ? t('synonyms.readTitle', 'Read your synonym pairs')
            : t('opposites.readTitle', 'Read your opposite pairs')}
        />
      ) : null}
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
