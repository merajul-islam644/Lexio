/** Opposite words — AI-drafted antonym pairs for the active language at the
 *  working lesson level. Generating saves every new pair straight into the
 *  learner's own OppositePair collection (no manual step) and the pairs live
 *  ON THIS PAGE in the Saved pairs list — never into My words or the
 *  vocabulary. Saved pairs survive sessions and can be removed. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { ArrowLeftRight, BookOpen, BookOpenText, Sparkles, Trash2 } from 'lucide-react';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { chatJson, useAiConfigured } from '@/lib/ai';
import { computeLevelAccess, normalizeWordKey } from '@/lib/levels';
import { createOppositePair, deleteOppositePair, readOppositePairs } from '@/services/db';
import type { LanguageCatalogEntry, OppositePairRecord } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { PairReading } from '@/components/learning/PairReading';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, EmptyState } from '@/components/ui/card';

/** A pair as the AI drafts it — same shape as the saved record, minus id. */
interface OppositeDraft {
  word: string;
  wordMeaning: string;
  /** One short example sentence per side, with its translation — the same
   *  example+translation pair the rest of the app carries. */
  wordExample: string;
  wordExampleTranslation: string;
  opposite: string;
  oppositeMeaning: string;
  oppositeExample: string;
  oppositeExampleTranslation: string;
}

const pairSchema = z.array(z.object({
  word: z.string().min(1),
  wordMeaning: z.string().min(1),
  wordExample: z.string().optional(),
  wordExampleTranslation: z.string().optional(),
  opposite: z.string().min(1),
  oppositeMeaning: z.string().min(1),
  oppositeExample: z.string().optional(),
  oppositeExampleTranslation: z.string().optional(),
}));

/** Identity of a pair regardless of side order — the dedupe key for saved
 *  opposites: the same two words cannot be saved as two pairs. */
function sortedPairKey(a: string, b: string): string {
  return [normalizeWordKey(a), normalizeWordKey(b)].sort().join('|');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The pair row: the two words sit at the two ENDS of the row, joined by a
 *  connector line that fills the width (the ↔ rides the line's middle) —
 *  the line carries the eye from one word to its opposite in one sweep and
 *  the row uses its full width instead of floating in dead margins. The
 *  meanings line up the same way beneath, and each example sits under its
 *  own side. */
function PairBody({ pair, lang }: {
  pair: OppositePairRecord;
  lang: LanguageCatalogEntry;
}) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-[16px] font-bold text-fg" lang={lang.code}>{pair.word}</span>
        <span aria-hidden="true" className="relative h-px min-w-10 flex-1 bg-line2">
          <ArrowLeftRight className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3" />
        </span>
        <span className="shrink-0 text-[16px] font-bold text-fg" lang={lang.code}>{pair.opposite}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-3 text-[12.5px] text-fg2">
        <span className="min-w-0 truncate">{pair.wordMeaning}</span>
        <span aria-hidden="true" className="relative h-px min-w-10 flex-1 bg-line">
          <ArrowLeftRight className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3 opacity-60" />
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

export default function OppositesPage() {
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
  // Saved pairs of the active language, newest first.
  const saved = useMemo(
    () => allSaved.filter((r) => r.languageCode === (lang?.code ?? '')),
    [allSaved, lang],
  );
  const savedKeys = useMemo(
    () => new Set(saved.map((r) => sortedPairKey(r.word, r.opposite))),
    [saved],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return saved.filter((r) => {
      if (levelFilter && r.cefrLevel !== levelFilter) return false;
      if (!q) return true;
      return [r.word, r.opposite, r.wordMeaning, r.oppositeMeaning, r.wordExample, r.oppositeExample]
        .some((f) => (f || '').toLowerCase().includes(q));
    });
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
      const raw = await chatJson(pairSchema, [
        { role: 'system', content: `You build opposite-word study material for a ${lang.name} learner. Support language for meanings: ${support.name}. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
        { role: 'user', content: `Give exactly 10 common, useful opposite (antonym) word pairs in ${lang.name} at CEFR level ${lessonLevel}. Everyday vocabulary a level-${lessonLevel} learner should know, two clearly opposite words per pair. For each pair: word, wordMeaning (in ${support.name}), wordExample (a SHORT natural sentence in ${lang.name}, max 8 words, using the word), wordExampleTranslation (that sentence in ${support.name}), opposite (the antonym, in ${lang.name}), oppositeMeaning (in ${support.name}), oppositeExample (a SHORT sentence in ${lang.name}, max 8 words, using the opposite), oppositeExampleTranslation (in ${support.name}). JSON array with keys word, wordMeaning, wordExample, wordExampleTranslation, opposite, oppositeMeaning, oppositeExample, oppositeExampleTranslation.` },
      ], { maxTokens: 3500, temperature: 0.4, timeoutMs: 90000 });
      const seen = new Set<string>();
      const clean: OppositeDraft[] = [];
      for (const p of raw) {
        const a = normalizeWordKey(p.word);
        const b = normalizeWordKey(p.opposite);
        // A word cannot be its own opposite, and the same pair must not
        // appear twice in one batch.
        if (!a || !b || a === b || seen.has(`${a}|${b}`)) continue;
        seen.add(`${a}|${b}`);
        clean.push({
          word: p.word.trim(),
          wordMeaning: p.wordMeaning.trim(),
          wordExample: (p.wordExample ?? '').trim(),
          wordExampleTranslation: (p.wordExampleTranslation ?? '').trim(),
          opposite: p.opposite.trim(),
          oppositeMeaning: p.oppositeMeaning.trim(),
          oppositeExample: (p.oppositeExample ?? '').trim(),
          oppositeExampleTranslation: (p.oppositeExampleTranslation ?? '').trim(),
        });
        if (clean.length >= 10) break;
      }
      if (clean.length === 0) {
        setErr(t('opposites.emptyErr', 'The AI found nothing usable — try again.'));
        return;
      }
      // Auto-save: every generated pair persists immediately — no manual
      // step. Sequential with light pacing and one quiet retry per pair,
      // the pattern the gateway's WAF has taught every bulk writer here.
      const known = new Set(savedKeys);
      let created = 0;
      let failed = 0;
      let done = 0;
      for (const p of clean) {
        const key = sortedPairKey(p.word, p.opposite);
        if (!known.has(key)) {
          let savedOk = false;
          for (const delay of [0, 1500]) {
            if (delay) await sleep(delay);
            try {
              const record = await createOppositePair({
                languageCode: lang.code,
                cefrLevel: lessonLevel,
                word: p.word,
                wordMeaning: p.wordMeaning,
                wordExample: p.wordExample,
                wordExampleTranslation: p.wordExampleTranslation,
                opposite: p.opposite,
                oppositeMeaning: p.oppositeMeaning,
                oppositeExample: p.oppositeExample,
                oppositeExampleTranslation: p.oppositeExampleTranslation,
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
      if (created > 0 && failed === 0) toast.success(t('opposites.autoSavedToast', '{n} new pairs saved here', { n: created }));
      else if (created > 0) toast(t('opposites.partialSavedToast', '{n} pairs saved, {m} failed — Regenerate to try again', { n: created, m: failed }));
      else if (failed > 0) toast.error(t('opposites.noneSavedToast', 'Could not save the pairs — try again'));
      else toast(t('opposites.nothingNewToast', 'Every generated pair is already saved'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('review.aiErr', 'AI request failed'));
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
          ? t('opposites.savingProgress', 'Saving {done}/{total}…', { done: progress.done, total: progress.total })
          : t('opposites.generating', 'Thinking…')
        : saved.length > 0
          ? t('opposites.regenerate', 'Regenerate')
          : t('opposites.generate', 'Generate opposites')}
    </Button>
  );

  return (
    <section className="animate-page-in">
      <div className="mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div
            aria-hidden="true"
            className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-card bg-accent-soft text-accent-strong max-md:h-14 max-md:w-14"
          >
            <ArrowLeftRight className="h-8 w-8" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t('nav.opposites', 'Opposite words')}</h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {t('opposites.subtitle', 'Antonym pairs the AI drafts for your level — generated pairs save here automatically as your own collection.')}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <span className="inline-flex h-[26px] items-center rounded-full bg-accent-soft px-2.5 text-[12.5px] font-semibold text-accent-strong">
                {t('opposites.levelChip', 'Level {level}', { level: lessonLevel })}
              </span>
              <span className="inline-flex h-[26px] items-center rounded-full bg-surface2 px-2.5 text-[12.5px] font-semibold text-fg2">
                {t('opposites.savedCount', '{n} saved', { n: saved.length })}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5 self-end max-md:self-stretch">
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
          {generateButton}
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
              ? t('opposites.emptyText', 'Generate a set of opposite pairs — each word with its meaning and a short example sentence — and save the ones worth keeping.')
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
            icon={<ArrowLeftRight className="h-[22px] w-[22px]" />}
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

      {reading ? (
        <PairReading
          open={reading}
          onOpenChange={setReading}
          pairs={visible}
          language={lang}
          title={t('opposites.readTitle', 'Read your opposite pairs')}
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
