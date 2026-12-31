/** Words by topic — the learner's own vocabulary, grouped by the topic
 *  labels the AI organizer assigns. The same honest rules as the pair
 *  finder: the scan only labels words that already exist in the lessons
 *  (nothing invented, every assignment re-verified against the vocabulary
 *  before it is written), labels are clamped, and the bulk write paces
 *  itself against the gateway's WAF with one quiet retry per word — and
 *  skips Recent activity, so sorting hundreds of words floods nothing.
 *  Each topic is one accordion row — chevron to expand, the topic's words
 *  inside — the letter pages' date-accordion pattern; reading a topic
 *  reuses the shared book page. */
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { BookOpen, BookOpenText, CheckCircle2, ChevronDown, SlidersHorizontal, Sparkles, Tags, X } from 'lucide-react';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import { normalizeWordKey } from '@/lib/levels';
import { buildTopicGroups, normalizeTopicLabel, topicKey } from '@/lib/topics';
import type { LearningWord } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { DayReading } from '@/components/learning/DayReading';
import { Button } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useUiStore } from '@/store/useUiStore';
import { cn } from '@/utils/cn';

const CHUNK = 25;
/** Words shown per expanded topic panel before its pager kicks in. */
const WORDS_PER_PAGE = 10;
const SAVE_PAUSE_MS = 400;
const RETRY_PAUSE_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A single flat {word: topic} map, not an array of objects — the gateway's
// models misformat long JSON (the AI-coach lesson) and a map is the most
// token-efficient, hardest-to-break shape for N assignments.
const topicSchema = z.record(z.string(), z.string());

/** The word-detail fill: same fields the My words page's "Fill with AI"
 *  generates, plus a memory-aid note and a difficulty verdict — everything
 *  the topic rows display that a saved word may still be missing. */
const detailSchema = z.object({
  meaning: z.string().min(1),
  exampleSentence: z.string().min(1),
  sentenceTranslation: z.string().min(1),
  notes: z.string().min(1),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

/** "Easy" / "Medium" / "Hard" — the My words page's capitalized chip text. */
function difficultyLabel(difficulty: LearningWord['difficulty']): string {
  return difficulty ? difficulty.charAt(0).toUpperCase() + difficulty.slice(1) : '';
}

/** A word the organizer still has work for: meaning, example sentence or
 *  the memory-aid note is missing. */
function needsDetailFill(w: LearningWord): boolean {
  return !w.meaning.trim() || !w.exampleSentence.trim() || !w.notes.trim();
}

/** The compare key for matching AI answers back to vocabulary words:
 *  normalizeWordKey (articles/case/punctuation) plus ß→ss — German models
 *  habitually write "weiss"/"gross", and a strict key would drop every
 *  ß-word from the result. Both sides of the match go through this. */
function keyOf(text: string): string {
  return normalizeWordKey(text).replace(/ß/g, 'ss');
}

export default function TopicsPage() {
  const profile = useAppStore((s) => s.profile);
  const words = useAppStore((s) => s.words);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const editWord = useAppStore((s) => s.editWord);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t } = useLocalization();
  const aiOk = useAiConfigured();
  const uiLang = useAiOutputLanguage();
  const ent = useEntitlements();

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState('');
  const [reading, setReading] = useState<{ topic: string; words: LearningWord[] } | null>(null);
  const cancelRef = useRef(false);
  // Single-open accordion: every row starts collapsed and at most ONE row
  // is open at a time — opening a row closes whichever other row was open
  // (the no-topic tail row competes in the same rule). While a search is
  // active every visible row opens, because the learner is here for
  // specific matches, not for browsing the tree.
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const searching = needle.length > 0;
  const isRowOpen = (key: string) => searching || openTopic === key;
  const toggleTopic = (key: string, open: boolean) => setOpenTopic(open ? key : null);
  // The level dropdown narrows everything — grouping, chips, search and
  // the organizer's targets all read the filtered list, so "filter to A1,
  // then Organize" sorts only A1's unsorted words.
  const [levelFilter, setLevelFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Topic rows paginate like My words — 10 per page by default, the
  // selector growing to 20/50/100. The unsorted tail keeps its place
  // below the rows on every page: it is the organizer's queue.
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  // Words inside an expanded row page at WORDS_PER_PAGE per view — one
  // counter per row key, clamped when the row's list shrinks. The page
  // size is shared by every open row and selectable in each pager.
  const [wordPages, setWordPages] = useState<Record<string, number>>({});
  const [wordPageSize, setWordPageSize] = useState(WORDS_PER_PAGE);

  const lang = getLanguage(activeLanguageCode);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');
  const mine = useMemo(
    () => words.filter((w) => w.languageCode === (lang?.code ?? '')),
    [words, lang],
  );
  const filteredMine = useMemo(
    () => (levelFilter ? mine.filter((w) => w.cefrLevel === levelFilter) : mine),
    [mine, levelFilter],
  );
  const groups = useMemo(
    () => (lang ? buildTopicGroups(filteredMine, lang.code) : []),
    [filteredMine, lang],
  );
  const unorganized = useMemo(
    () => filteredMine.filter((w) => !normalizeTopicLabel(w.topic)),
    [filteredMine],
  );
  const topicCount = groups.length;
  // Search narrowing: a group survives when its NAME matches (all its
  // words shown) or when any word/meaning inside matches (only those
  // words shown). The unsorted tail narrows the same way.
  const filteredGroups = useMemo(() => {
    if (!searching) return groups;
    return groups
      .map((g) => g.topic.toLowerCase().includes(needle)
        ? g
        : { ...g, words: g.words.filter((w) =>
            w.word.toLowerCase().includes(needle) || w.meaning.toLowerCase().includes(needle)) })
      .filter((g) => g.topic.toLowerCase().includes(needle) || g.words.length > 0);
  }, [groups, searching, needle]);
  const filteredUnorganized = useMemo(() => {
    if (!searching) return unorganized;
    return unorganized.filter((w) =>
      w.word.toLowerCase().includes(needle) || w.meaning.toLowerCase().includes(needle));
  }, [unorganized, searching, needle]);
  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleGroups = filteredGroups.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (!profile || !lang) return null;

  /** AI fill for one saved word — the My words "Fill with AI" flow, pointed
   *  at lesson words: fills whatever detail the row is missing (meaning,
   *  example, translation) and always adds a memory-aid note plus a
   *  difficulty verdict for the chips. */
  const aiFillFor = (w: LearningWord) => {
    return chatJson(detailSchema, [
      { role: 'system', content: `You help a ${lang.name} learner. Support language for explanations: ${support.name}.` },
      { role: 'user', content: `For the ${lang.name} word "${w.word}" (CEFR ${w.cefrLevel}) give: meaning (in ${support.name}), exampleSentence (a natural everyday sentence in ${lang.name}), sentenceTranslation (of that sentence, in ${support.name}), notes (a one-line memory aid for the word, in ${support.name}), difficulty (easy, medium or hard for a learner at ${w.cefrLevel}). JSON object.` },
    ], { maxTokens: 900, temperature: 0.4, timeoutMs: 90000 });
  };

  // An empty filtered set has no queue either — but "every word already has
  // a topic" over zero words is a vacuous claim, so the empty state keeps
  // the neutral "Organize by topic" label, enabled, with this tooltip and
  // the same guidance as its click toast.
  const noWordsInFilter = filteredMine.length === 0;
  const emptyQueueTip = mine.length === 0
    ? t('topics.emptyText', 'Save a few lesson words first — then organize them by topic.')
    : t('topics.levelEmptyText', 'Nothing saved at {level} yet — switch the level filter or save words there first.', { level: levelFilter });
  /** The organizer: chunked AI scan (3 parallel workers, the lesson
   *  builder's pattern) proposes a topic per word, every proposal is
   *  re-verified against the vocabulary, then the labels are persisted
   *  with paced writes. Only words WITHOUT a topic are touched — a
   *  re-run keeps filling the unsorted tail. */
  const organize = async () => {
    if (busy) return;
    if (!ent.canUseAi) {
      openPlans('trialEnded');
      return;
    }
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    if (unorganized.length === 0 && !filteredMine.some(needsDetailFill)) {
      toast(noWordsInFilter ? emptyQueueTip : t('topics.noneToSort', 'Every word already has a topic'));
      return;
    }
    setErr('');
    setBusy(true);
    cancelRef.current = false;
    try {
      const byKey = new Map(unorganized.map((w) => [keyOf(w.word), w] as const));
      const chunks: LearningWord[][] = [];
      for (let i = 0; i < unorganized.length; i += CHUNK) chunks.push(unorganized.slice(i, i + CHUNK));
      const found: { word: string; topic: string }[] = [];
      let scanError: unknown = null;
      const scanWorker = async () => {
        for (;;) {
          const chunk = chunks.shift();
          if (!chunk || scanError) return;
          const listText = chunk.map((w) => `"${w.word}" (${w.meaning.trim() || 'no meaning yet'})`).join('; ');
          try {
            const raw = await chatJson(topicSchema, [
              { role: 'system', content: `You organize a ${lang.name} learner's own vocabulary list into topics. Only label words that appear in the given list — never invent words. Topic labels are 1-3 words, written in ${uiLang.name}. Prefer BROAD topics shared by many words over narrow ones. Reply with ONLY one raw JSON object mapping word to topic — no arrays, no prose, no reasoning, no markdown fences.` },
              { role: 'user', content: `Assign each of these ${lang.name} words a short topic label (1-3 words, in ${uiLang.name}) — for example: Food, Travel, Family, Work, Feelings, School, Body, Weather, Money, Sports, Home, Nature. Reuse the SAME label for words about the same subject — and NEVER create two labels that differ only in capitalization or singular/plural form; pick one form and stick to it, so the list forms clean, few, broad groups. The list (word — meaning): ${listText}. If a word truly fits nothing, give it the broadest label that still fits. Reply with ONE JSON object: each key is a word from the list copied EXACTLY as written, each value is its topic label. No other keys, no nesting.` },
            ], { maxTokens: 6000, temperature: 0.3, timeoutMs: 90000 });
            for (const [wordText, label] of Object.entries(raw)) {
              found.push({ word: wordText, topic: label });
            }
          } catch (e) {
            // One bad chunk must not sink the whole scan — record it, keep
            // the other chunks' results.
            scanError = scanError ?? e;
          }
        }
      };
      await Promise.all([scanWorker(), scanWorker(), scanWorker()]);
      if (cancelRef.current) {
        setBusy(false);
        setProgress(null);
        return;
      }
      if (scanError && found.length === 0) throw scanError;
      if (scanError) {
        // Some chunks failed but others produced labels — tell the learner
        // honestly instead of leaving silent holes in the grouping.
        toast(t('topics.someChunksFailed', 'Some batches failed — run Organize again for the rest'));
      }
      // Fail closed: only words that exist in the unsorted list get a
      // label, and the label is clamped before anything is written. The
      // canonical map keeps casing consistent with topics the words
      // ALREADY carry — a proposed "Abstract Concepts" lands as whatever
      // casing the existing "abstract concepts" group uses, so re-runs
      // converge instead of spawning capitalization duplicates.
      const canonical = new Map<string, string>();
      for (const w of mine) {
        const label = normalizeTopicLabel(w.topic ?? '');
        if (label && !canonical.has(topicKey(label))) canonical.set(topicKey(label), label);
      }
      const assignments: { word: LearningWord; topic: string }[] = [];
      const seen = new Set<string>();
      for (const p of found) {
        const w = byKey.get(keyOf(p.word));
        if (!w) continue;
        const label = normalizeTopicLabel(p.topic);
        if (!label || seen.has(w.id)) continue;
        seen.add(w.id);
        const key = topicKey(label);
        const finalLabel = canonical.get(key) ?? label;
        canonical.set(key, finalLabel);
        assignments.push({ word: w, topic: finalLabel });
      }
      if (assignments.length === 0 && !filteredMine.some(needsDetailFill)) {
        setErr(t('topics.noneFound', 'The AI could not sort these words — try again'));
        return;
      }
      // Words that already carry a topic but still miss details join the
      // same pass — one button, one run, nothing left half-done.
      const jobs: { word: LearningWord; topic?: string }[] = assignments.map(
        (a) => ({ word: a.word, topic: a.topic }),
      );
      const jobIds = new Set(jobs.map((j) => j.word.id));
      for (const w of filteredMine) {
        if (!jobIds.has(w.id) && needsDetailFill(w)) jobs.push({ word: w });
      }
      // Persist with light pacing and one quiet retry per word — the
      // gateway's WAF has taught every bulk writer here the same dance.
      // Quiet = no activity log, so sorting 300 words floods nothing.
      // A job missing details makes one extra gateway call first and
      // writes topic + generated details together as a single save.
      let saved = 0;
      let failed = 0;
      let done = 0;
      for (const { word, topic } of jobs) {
        if (!cancelRef.current) {
          const patch: Partial<LearningWord> = {};
          if (topic) patch.topic = topic;
          if (needsDetailFill(word)) {
            try {
              const d = await aiFillFor(word);
              if (!word.meaning.trim()) patch.meaning = d.meaning.trim();
              if (!word.exampleSentence.trim()) patch.exampleSentence = d.exampleSentence.trim();
              if (!word.sentenceTranslation.trim()) patch.sentenceTranslation = d.sentenceTranslation.trim();
              if (!word.notes.trim()) patch.notes = d.notes.trim();
              patch.difficulty = d.difficulty;
            } catch {
              // The fill failed: still save the topic when there is one —
              // only a word with nothing else to write counts as failed.
            }
          }
          if (Object.keys(patch).length > 0) {
            let savedOk = false;
            for (const delay of [0, RETRY_PAUSE_MS]) {
              if (delay) await sleep(delay);
              try {
                await editWord(word.id, patch, { quiet: true });
                saved += 1;
                savedOk = true;
                break;
              } catch { /* one quiet retry, then honest failure */ }
            }
            if (!savedOk) failed += 1;
          }
        }
        done += 1;
        setProgress({ done, total: jobs.length });
        await sleep(SAVE_PAUSE_MS);
      }
      const distinct = new Set(assignments.map((a) => a.topic));
      if (cancelRef.current) {
        toast(t('topics.cancelled', 'Stopped — {n} words were organized', { n: saved }));
      } else if (saved > 0 && failed === 0) {
        toast.success(t('topics.doneToast', '{n} words organized into {m} topics', { n: saved, m: distinct.size }));
      } else if (saved > 0) {
        toast(t('topics.partialToast', '{n} words organized, {m} failed — run Organize again', { n: saved, m: failed }));
      } else {
        toast.error(t('topics.noneSavedToast', 'Could not save the topics — try again'));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('review.aiErr', 'AI request failed'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const nothingPending = unorganized.length === 0 && !filteredMine.some(needsDetailFill);
  const organizeLabel = noWordsInFilter
    ? t('topics.organize', 'Organize by topic')
    : nothingPending
      ? t('topics.noneToSort', 'Every word already has a topic')
      : groups.length > 0
        ? t('topics.organizeRemaining', 'Organize remaining')
        : t('topics.organize', 'Organize by topic');

  const organizeButton = (
    <Button
      onClick={() => void organize()}
      disabled={busy || (nothingPending && !noWordsInFilter)}
      title={aiOk
        ? (noWordsInFilter
          ? emptyQueueTip
          : nothingPending ? t('topics.noneToSort', 'Every word already has a topic') : undefined)
        : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
    >
      <Sparkles className="h-4 w-4" />
      {busy
        ? progress
          ? t('topics.savingProgress', 'Sorting… {done}/{total}', { done: progress.done, total: progress.total })
          : t('opposites.generating', 'Thinking…')
        : organizeLabel}
    </Button>
  );

  /** Current words page for a row key, clamped to its real page count. */
  const wordPageOf = (rowKey: string, count: number): { page: number; total: number } => {
    const total = Math.max(1, Math.ceil(count / wordPageSize));
    return { total, page: Math.min(wordPages[rowKey] ?? 1, total) };
  };

  /** The words-in-row pager — My words' pagination at row scale:
   *  "Page x of y", Previous/Next and a Per page selector under the list. */
  const wordsPager = (rowKey: string, count: number) => {
    if (count <= wordPageSize) return null;
    const { page: wPage, total } = wordPageOf(rowKey, count);
    return (
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={wPage <= 1} onClick={() => setWordPages((p) => ({ ...p, [rowKey]: wPage - 1 }))}>
          ‹ {t('search.prevPage', 'Previous')}
        </Button>
        <span className="whitespace-nowrap px-1 text-[12.5px] text-fg2 tabular-nums">{t('search.pageOf', 'Page {page} of {total}', { page: wPage, total })}</span>
        <Button size="sm" variant="secondary" className="max-md:min-h-[44px] max-md:flex-1" disabled={wPage >= total} onClick={() => setWordPages((p) => ({ ...p, [rowKey]: wPage + 1 }))}>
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

  /** One expandable topic row — the date accordion's exact anatomy:
   *  chevron | name | count on the toggle, the words behind an animated
   *  grid-rows panel, Read sitting outside the toggle so it stays
   *  clickable without expanding. */
  const topicRows = visibleGroups.map((group, gi) => {
    const open = isRowOpen(group.topic);
    const panelId = `topic-panel-${gi}`;
    const count = group.words.length;
    const wp = wordPageOf(group.topic, count);
    return (
      <section
        key={group.topic}
        className={cn(
          'overflow-hidden rounded-card border bg-surface transition-colors',
          open ? 'border-line2' : 'border-line',
        )}
      >
        <div className="flex items-center gap-1.5 pr-2.5 transition-colors hover:bg-surface2">
          <h3 className="m-0 min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggleTopic(group.topic, !open)}
              className="flex min-h-12 w-full items-center gap-3 px-4 py-3.5 text-left"
            >
              <span className={cn('flex shrink-0 text-fg3 transition-transform duration-150', open && 'rotate-180 text-accent-strong')}>
                <ChevronDown className="h-4 w-4" />
              </span>
              <span className="flex shrink-0 text-accent-strong [&_svg]:h-4 [&_svg]:w-4">
                <Tags />
              </span>
              <span className="min-w-0 truncate text-[14.5px] font-semibold">{group.topic}</span>
              <span className="ml-auto shrink-0 text-[12.5px] tabular-nums text-fg2">
                {count === 1
                  ? t('letter.countOne', '{n} word', { n: count })
                  : t('letter.countMany', '{n} words', { n: count })}
              </span>
            </button>
          </h3>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0"
            onClick={() => setReading({ topic: group.topic, words: group.words })}
          >
            <BookOpenText className="h-4 w-4" />
            <span className="max-sm:hidden">{t('topics.read', 'Read words')}</span>
          </Button>
        </div>

        <div
          id={panelId}
          role="region"
          aria-label={group.topic}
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
              {group.words.slice((wp.page - 1) * wordPageSize, wp.page * wordPageSize).map((w) => (
                <div key={w.id} className="flex items-center gap-2.5 py-1.5">
                  <span className="inline-flex h-[20px] min-w-7 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[10.5px] font-bold text-fg2">
                    {w.letterKey}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold" lang={lang.code}>{w.word}</span>
                      <span className="inline-flex h-[18px] items-center rounded bg-accent-soft px-1.5 text-[10.5px] font-bold tracking-wide text-accent-strong">{w.cefrLevel}</span>
                      <span className="inline-flex h-[18px] items-center rounded bg-surface2 px-1.5 text-[10.5px] font-semibold text-fg2">{difficultyLabel(w.difficulty)}</span>
                    </span>
                    <span className="block truncate text-[12px] text-fg2">{w.meaning}</span>
                    {w.notes ? (
                      <span className="block truncate text-[11.5px] text-fg3">{w.notes}</span>
                    ) : null}
                  </span>
                  {w.learningStatus === 'learned' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success-strong" />
                  ) : null}
                </div>
              ))}
              {wordsPager(group.topic, count)}
            </div>
          </div>
        </div>
      </section>
    );
  });

  const noTopicRow = (() => {
    if (unorganized.length === 0) return null;
    if (searching && filteredUnorganized.length === 0) return null;
    const listed = searching ? filteredUnorganized : unorganized;
    const open = isRowOpen('__unorganized__');
    const panelId = 'topic-panel-unorganized';
    const count = listed.length;
    const utPage = wordPageOf('__unorganized__', count);
    return (
      <section
        className={cn(
          'overflow-hidden rounded-card border border-dashed bg-surface transition-colors',
          open ? 'border-line2' : 'border-line',
        )}
      >
        <h3 className="m-0">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => toggleTopic('__unorganized__', !open)}
            className="flex min-h-12 w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface2"
          >            <span className={cn('flex shrink-0 text-fg3 transition-transform duration-150', open && 'rotate-180 text-accent-strong')}>
              <ChevronDown className="h-4 w-4" />
            </span>
            <span className="min-w-0 truncate text-[14.5px] font-semibold text-fg2">
              {t('topics.noTopicGroup', 'No topic yet')}
            </span>
            <span className="ml-auto shrink-0 text-[12.5px] tabular-nums text-fg2">
              {t('letter.countMany', '{n} words', { n: count })}
            </span>
          </button>
        </h3>
        <div
          id={panelId}
          role="region"
          aria-label={t('topics.noTopicGroup', 'No topic yet')}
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
              {listed.slice((utPage.page - 1) * wordPageSize, utPage.page * wordPageSize).map((w) => (
                <div key={w.id} className="flex items-center gap-2.5 py-1.5">
                  <span className="inline-flex h-[20px] min-w-7 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[10.5px] font-bold text-fg2">
                    {w.letterKey}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold" lang={lang.code}>{w.word}</span>
                      <span className="inline-flex h-[18px] items-center rounded bg-accent-soft px-1.5 text-[10.5px] font-bold tracking-wide text-accent-strong">{w.cefrLevel}</span>
                      <span className="inline-flex h-[18px] items-center rounded bg-surface2 px-1.5 text-[10.5px] font-semibold text-fg2">{difficultyLabel(w.difficulty)}</span>
                    </span>
                    <span className="block truncate text-[12px] text-fg2">{w.meaning}</span>
                    {w.notes ? (
                      <span className="block truncate text-[11.5px] text-fg3">{w.notes}</span>
                    ) : null}
                  </span>
                </div>
              ))}
              {wordsPager('__unorganized__', count)}
            </div>
          </div>
        </div>
      </section>
    );
  })();

  return (
    <section className="animate-page-in">
      <div className="mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
              {t('topics.title', 'Words by topic')}
            </h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {t('topics.subtitle', 'Your words, grouped by topic — AI sorts them as you save.')}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <span className="inline-flex h-[26px] items-center rounded-full bg-accent-soft px-2.5 text-[12.5px] font-semibold text-accent-strong">
                {t('topics.wordCountChip', '{n} words', { n: mine.length })}
              </span>
              <span className="inline-flex h-[26px] items-center rounded-full bg-surface2 px-2.5 text-[12.5px] font-semibold text-fg2">
                {t('topics.topicCountChip', '{n} topics', { n: topicCount })}
              </span>
              {unorganized.length > 0 ? (
                <span className="inline-flex h-[26px] items-center rounded-full bg-surface2 px-2.5 text-[12.5px] font-semibold text-fg2">
                  {t('topics.unsortedChip', '{n} unsorted', { n: unorganized.length })}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-end max-md:self-stretch max-md:w-full max-md:justify-between">
          {busy ? (
            <Button variant="ghostDanger" onClick={() => { cancelRef.current = true; }}>
              {t('overview.cancelLesson', 'Cancel')}
            </Button>
          ) : null}
          {organizeButton}
          {/* Phone: the filters toggle rides this row's right edge — the card
              below stays collapsed until it's tapped. */}
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13.5px] font-semibold text-fg2 md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {t('search.filters', 'Filters')}
            <ChevronDown className={cn('h-4 w-4 text-fg3 transition-transform', filtersOpen && 'rotate-180')} />
          </button>
        </div>
      </div>

      {err ? <p role="alert" className="mb-3 text-[13px] text-danger-strong">{err}</p> : null}

      {mine.length > 0 ? (
        <Card className={cn('mb-4 p-4 max-md:hidden', filtersOpen && 'max-md:block')}>
          {/* Phone-only panel header — the toggle sits up beside the organizer. */}
          <div className="mb-1 flex items-center justify-between md:hidden">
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
          <div className="flex flex-wrap items-end gap-3 max-md:grid max-md:grid-cols-2 max-md:gap-x-1.5 max-md:gap-y-2">
          <label className="flex min-w-[160px] flex-1 flex-col gap-1 max-md:min-w-0 sm:max-w-[280px]">
            <span className="text-[11.5px] font-semibold text-fg2">{t('filter.search', 'Search')}</span>
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('topics.searchPlaceholder', 'Topic or word…')}
              className="px-2.5 py-1.5 text-[16px] md:text-[13px]"
            />
          </label>
          <label className="flex min-w-[130px] flex-col gap-1">
            <span className="text-[11.5px] font-semibold text-fg2">{t('filter.level', 'CEFR level')}</span>
            <Select
              className="px-2.5 py-1.5 text-[13px]"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
            >
              <option value="">{t('filter.allLevels', 'All levels')}</option>
              {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          </label>
          {searching || levelFilter ? (
            <Button variant="ghost" size="sm" className="max-md:col-span-2" onClick={() => { setQuery(''); setLevelFilter(''); }}>
              {t('review.clearFilters', 'Clear filters')}
            </Button>
          ) : null}
          </div>
        </Card>
      ) : null}

      {mine.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen className="h-[22px] w-[22px]" />}
            title={t('overview.noWordsTitle', 'No words yet')}
            text={t('topics.emptyText', 'Save a few lesson words first — then organize them by topic.')}
            action={!aiOk ? (
              <span className="text-[13px] text-fg2">{t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}</span>
            ) : undefined}
          />
        </Card>
      ) : filteredMine.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Tags className="h-[22px] w-[22px]" />}
            title={t('topics.levelEmptyTitle', 'No words at this level')}
            text={t('topics.levelEmptyText', 'Nothing saved at {level} yet — switch the level filter or save words there first.', { level: levelFilter })}
          />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Tags className="h-[22px] w-[22px]" />}
            title={t('topics.noneTitle', 'No topics yet')}
            text={t('topics.noneText', 'Run Organize by topic — the AI groups your saved words into themes like Food, Travel or Family.')}
            action={organizeButton}
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3" aria-label={t('topics.title', 'Words by topic')}>
            {topicRows}
            {noTopicRow}
          </div>
          {filteredGroups.length > pageSize ? (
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
        </>
      )}

      {reading ? (
        <DayReading
          open
          onOpenChange={(o) => { if (!o) setReading(null); }}
          words={reading.words}
          language={lang}
          title={reading.topic}
          dateLabel={t('topics.readMeta', 'Topic')}
          showMarkLearned={false}
        />
      ) : null}
    </section>
  );
}
