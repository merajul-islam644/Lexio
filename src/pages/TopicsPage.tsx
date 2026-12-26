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
import { BookOpen, BookOpenText, CheckCircle2, ChevronDown, Sparkles, Tags } from 'lucide-react';
import { getLanguage } from '@/config/languages';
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
const SAVE_PAUSE_MS = 400;
const RETRY_PAUSE_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A single flat {word: topic} map, not an array of objects — the gateway's
// models misformat long JSON (the AI-coach lesson) and a map is the most
// token-efficient, hardest-to-break shape for N assignments.
const topicSchema = z.record(z.string(), z.string());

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

  const lang = getLanguage(activeLanguageCode);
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

  if (!profile || !lang) return null;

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
    if (unorganized.length === 0) {
      toast(t('topics.noneToSort', 'Every word already has a topic'));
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
      if (assignments.length === 0) {
        setErr(t('topics.noneFound', 'The AI could not sort these words — try again'));
        return;
      }
      // Persist with light pacing and one quiet retry per word — the
      // gateway's WAF has taught every bulk writer here the same dance.
      // Quiet = no activity log, so sorting 300 words floods nothing.
      let saved = 0;
      let failed = 0;
      let done = 0;
      for (const { word, topic } of assignments) {
        if (!cancelRef.current) {
          let savedOk = false;
          for (const delay of [0, RETRY_PAUSE_MS]) {
            if (delay) await sleep(delay);
            try {
              await editWord(word.id, { topic }, { quiet: true });
              saved += 1;
              savedOk = true;
              break;
            } catch { /* one quiet retry, then honest failure */ }
          }
          if (!savedOk) failed += 1;
        }
        done += 1;
        setProgress({ done, total: assignments.length });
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

  const organizeLabel = unorganized.length === 0
    ? t('topics.noneToSort', 'Every word already has a topic')
    : groups.length > 0
      ? t('topics.organizeRemaining', 'Organize remaining')
      : t('topics.organize', 'Organize by topic');

  const organizeButton = (
    <Button
      onClick={() => void organize()}
      disabled={busy || unorganized.length === 0}
      title={aiOk
        ? (unorganized.length === 0 ? t('topics.noneToSort', 'Every word already has a topic') : undefined)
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

  /** One expandable topic row — the date accordion's exact anatomy:
   *  chevron | name | count on the toggle, the words behind an animated
   *  grid-rows panel, Read sitting outside the toggle so it stays
   *  clickable without expanding. */
  const topicRows = filteredGroups.map((group, gi) => {
    const open = isRowOpen(group.topic);
    const panelId = `topic-panel-${gi}`;
    const count = group.words.length;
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
              {group.words.map((w) => (
                <div key={w.id} className="flex items-center gap-2.5 py-1.5">
                  <span className="inline-flex h-[20px] min-w-7 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[10.5px] font-bold text-fg2">
                    {w.letterKey}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold" lang={lang.code}>{w.word}</span>
                    <span className="block truncate text-[12px] text-fg2">{w.meaning}</span>
                  </span>
                  {w.learningStatus === 'learned' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success-strong" />
                  ) : null}
                </div>
              ))}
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
              {listed.slice(0, 30).map((w) => (
                <div key={w.id} className="flex items-center gap-2.5 py-1.5">
                  <span className="inline-flex h-[20px] min-w-7 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[10.5px] font-bold text-fg2">
                    {w.letterKey}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold" lang={lang.code}>{w.word}</span>
                    <span className="block truncate text-[12px] text-fg2">{w.meaning}</span>
                  </span>
                </div>
              ))}
              {count > 30 ? (
                <p className="py-2 text-[12.5px] text-fg3">
                  {t('topics.moreUnsorted', '+ {n} more unsorted words', { n: count - 30 })}
                </p>
              ) : null}            </div>
          </div>
        </div>
      </section>
    );
  })();

  return (
    <section className="animate-page-in">
      <div className="mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div
            aria-hidden="true"
            className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-card bg-accent-soft text-accent-strong max-md:h-14 max-md:w-14"
          >
            <Tags className="h-8 w-8" strokeWidth={1.5} />
          </div>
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
        <div className="flex items-center gap-2.5 self-end max-md:self-stretch">
          {busy ? (
            <Button variant="ghostDanger" onClick={() => { cancelRef.current = true; }}>
              {t('overview.cancelLesson', 'Cancel')}
            </Button>
          ) : null}
          {organizeButton}
        </div>
      </div>

      {err ? <p role="alert" className="mb-3 text-[13px] text-danger-strong">{err}</p> : null}

      {mine.length > 0 ? (
        <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 sm:max-w-[280px]">
            <span className="text-[11.5px] font-semibold text-fg2">{t('filter.search', 'Search')}</span>
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('topics.searchPlaceholder', 'Topic or word…')}
              className="px-2.5 py-1.5 text-[13px]"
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
            <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setLevelFilter(''); }}>
              {t('review.clearFilters', 'Clear filters')}
            </Button>
          ) : null}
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
        <div className="flex flex-col gap-3" aria-label={t('topics.title', 'Words by topic')}>
          {topicRows}
          {noTopicRow}
        </div>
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
