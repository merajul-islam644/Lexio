/** My words — the capture pool. Words collected here are raw material: the
 *  next generated lesson picks fitting entries up, decides which letter page
 *  each belongs on, fills any missing details and removes it from the pool.
 *  Nothing here is placed directly into a letter page — that ordering is the
 *  AI's decision, not the user's. */
import { useMemo, useState } from 'react';
import { NotebookPen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { chatJson, useAiConfigured } from '@/lib/ai';
import { computeLevelAccess } from '@/lib/levels';
import { timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { AiWordImport } from '@/components/learning/AiWordImport';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

const detailSchema = z.object({
  meaning: z.string().min(1),
  exampleSentence: z.string().min(1),
  sentenceTranslation: z.string().min(1),
});

export default function MyWordsPage() {
  const profile = useAppStore((s) => s.profile);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const words = useAppStore((s) => s.words);
  const settings = useAppStore((s) => s.settings);
  const pool = useAppStore((s) => s.pool);
  const updatePoolWord = useAppStore((s) => s.updatePoolWord);
  const removePoolWord = useAppStore((s) => s.removePoolWord);
  const openWordForm = useAppStore((s) => s.openWordForm);
  const { t } = useLocalization();
  const aiOk = useAiConfigured();

  const [fillingId, setFillingId] = useState<string | null>(null);
  const [topicOpen, setTopicOpen] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; word: string } | null>(null);
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const lang = getLanguage(activeLanguageCode);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');
  const lessonLevel = useMemo(
    () => (lang ? computeLevelAccess(words, lang.code, settings.levelTargets).lessonLevel : 'A1'),
    [words, lang, settings.levelTargets],
  );
  const timeLabels = {
    justNow: t('time.justNow', 'just now'),
    minAgo: t('time.minAgo', '{n}m ago'),
    hourAgo: t('time.hourAgo', '{n}h ago'),
    yesterday: t('time.yesterday', 'yesterday'),
  };
  const mine = useMemo(
    () => pool
      .filter((p) => p.languageCode === (lang?.code ?? ''))
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    [pool, lang],
  );
  const totalPages = Math.max(1, Math.ceil(mine.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = mine.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (!profile || !lang) return null;

  const aiFillFor = (text: string) => {
    return chatJson(detailSchema, [
      { role: 'system', content: `You help a ${lang.name} learner. Support language for explanations: ${support.name}.` },
      { role: 'user', content: `For the ${lang.name} word "${text}" give: meaning (in ${support.name}), exampleSentence (a natural everyday sentence in ${lang.name}), sentenceTranslation (of that sentence, in ${support.name}). JSON object.` },
    ], { maxTokens: 900, temperature: 0.4, timeoutMs: 90000 });
  };

  const fillEntry = async (id: string) => {
    const entry = mine.find((p) => p.id === id);
    if (!entry) return;
    setFillingId(id);
    try {
      const d = await aiFillFor(entry.word);
      await updatePoolWord(id, {
        meaning: d.meaning.trim(),
        exampleSentence: d.exampleSentence.trim(),
        sentenceTranslation: d.sentenceTranslation.trim(),
        source: 'ai',
      });
      toast(t('mywords.fillDone', 'Details filled'));
    } catch {
      toast.error(t('review.aiErr', 'AI request failed'));
    } finally {
      setFillingId(null);
    }
  };

  const drop = async () => {
    if (!removing) return;
    try {
      await removePoolWord(removing.id);
      toast(t('mywords.removedToast', '“{word}” removed', { word: removing.word }));
      setRemoving(null);
    } catch {
      toast.error(t('mywords.removeFailed', 'Could not remove the word — try again'));
    }
  };

  return (
    <section className="animate-page-in">
      <div className="relative mb-6 flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div className="flex min-w-0 items-center gap-4 max-md:gap-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t('mywords.title', 'My words')}</h1>
            <p className="mt-0.5 text-[14px] text-fg2">
              {t('mywords.subtitle', 'Words you captured — your next lesson places them into your letter pages.')}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2.5 max-md:hidden">
              <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-surface2 px-2.5 text-[12.5px] font-semibold text-fg2">
                {t('mywords.waiting', '{n} waiting', { n: mine.length })}
              </span>
            </div>
          </div>
        </div>
        {/* Phone: the waiting count rides the header's top-right corner (the
            session badge pattern); desktop keeps it under the subtitle. */}
        <span className="absolute right-0 top-1.5 inline-flex h-[24px] items-center rounded-full bg-surface2 px-2.5 text-[11.5px] font-semibold text-fg2 md:hidden">
          {t('mywords.waiting', '{n} waiting', { n: mine.length })}
        </span>
        <div className="flex flex-wrap items-center gap-2.5 self-end max-md:self-stretch max-md:justify-between">
          <Button
            onClick={() => openWordForm({
              languageCode: lang.code,
              level: lessonLevel,
              letterKey: lang.alphabet[0]?.key ?? 'A',
              pool: true,
            })}
          >
            <Plus className="h-4 w-4" />
            {t('letter.addWord', 'Add word')}
          </Button>
          <Button
            variant="secondary"
            title={aiOk ? undefined : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
            onClick={() => {
              if (!aiOk) {
                toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
                return;
              }
              setTopicOpen(true);
            }}
          >
            <Sparkles className="h-4 w-4" />
            {t('mywords.topicPack', 'Topic pack')}
          </Button>
        </div>
      </div>

      <Card>
        {mine.length === 0 ? (
          <EmptyState
            icon={<NotebookPen className="h-[22px] w-[22px]" />}
            title={t('mywords.emptyTitle', 'No words waiting')}
            text={t('mywords.emptyText', 'Capture a word whenever you meet one — your next lesson will pick it up.')}
          />
        ) : (
          <>
          <div className="flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
            {visible.map((p) => {
              const pending = !p.meaning.trim();
              const difficultyLabel = p.difficulty
                ? p.difficulty.charAt(0).toUpperCase() + p.difficulty.slice(1)
                : '';
              return (
                <div key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className={cn(
                    'inline-flex h-[22px] min-w-8 shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-bold tracking-wide',
                    p.source === 'ai' ? 'bg-accent-soft text-accent-strong' : 'bg-surface2 text-fg2',
                  )}>
                    {p.source === 'ai' ? <Sparkles className="h-3 w-3" /> : <NotebookPen className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    {/* Word + CEFR on line one (the word truncates, so the
                        chips can never wrap onto the meaning); letter +
                        difficulty park beside the meaning line below. */}
                    <span className="flex items-center gap-1.5">
                      <span className="min-w-0 truncate text-[14px] font-semibold">{p.word}</span>
                      {p.cefrLevel ? (
                        <span className="inline-flex h-[18px] shrink-0 items-center rounded bg-accent-soft px-1.5 text-[10.5px] font-bold tracking-wide text-accent-strong">{p.cefrLevel}</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg2">
                        {pending ? t('mywords.pendingMeaning', 'Meaning pending — the lesson fills it in') : p.meaning}
                      </span>
                      {p.letterKey ? (
                        <span className="inline-flex h-[18px] shrink-0 items-center rounded bg-surface2 px-1.5 text-[10.5px] font-bold tracking-wide text-fg2">{p.letterKey}</span>
                      ) : null}
                      {difficultyLabel ? (
                        <span className="inline-flex h-[18px] shrink-0 items-center rounded bg-surface2 px-1.5 text-[10.5px] font-semibold text-fg2">{difficultyLabel}</span>
                      ) : null}
                    </span>
                    {p.notes ? (
                      <span className="block truncate text-[11.5px] text-fg3">{p.notes}</span>
                    ) : null}
                  </span>
                  <span className="hidden shrink-0 text-[11.5px] text-fg3 md:inline">{timeAgo(p.addedAt, timeLabels)}</span>
                  {aiOk && pending ? (
                    <Button size="sm" variant="secondary" onClick={() => void fillEntry(p.id)} disabled={fillingId !== null}>
                      <Sparkles className="h-3.5 w-3.5" />
                      {fillingId === p.id ? t('mywords.aiBusy', 'Thinking…') : t('mywords.fillAi', 'Fill with AI')}
                    </Button>
                  ) : null}
                  <Button variant="ghost" aria-label={t('mywords.remove', 'Remove')} onClick={() => setRemoving({ id: p.id, word: p.word })}>
                    <Trash2 className="h-4 w-4 text-fg3" />
                  </Button>
                </div>
              );
            })}
          </div>
          {mine.length > pageSize ? (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {/* Word-finder pager: the buttons flank the indicator with real
                  tap targets; Per page (no filters card on this page to host
                  it) drops to its own centered row on phones. Desktop keeps
                  everything in one centered line. */}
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
      </Card>

      <AiWordImport
        open={topicOpen}
        onOpenChange={setTopicOpen}
        languageCode={lang.code}
        level={lessonLevel}
        mode="topic"
        pool
      />

      <ConfirmDialog
        open={removing !== null}
        title={t('mywords.removeTitle', 'Remove from My words?')}
        message={t('mywords.removeConfirm', '“{word}” will be removed from My words. It is not on any letter page yet.', { word: removing?.word ?? '' })}
        confirmLabel={t('mywords.remove', 'Remove')}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        onConfirm={async () => { await drop(); }}
      />
    </section>
  );
}
