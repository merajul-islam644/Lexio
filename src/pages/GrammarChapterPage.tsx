import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, PenLine, Sparkles, Square } from 'lucide-react';
import { getGrammarChapter, getGrammarTopic, TOPIC_LEVEL_HINT } from '@/config/grammar';
import { readGrammarChapterContent, saveGrammarChapterContent, type GrammarChapterContent } from '@/services/db';
import { chatStream, type ChatMessage } from '@/lib/ai';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { useAiConfigured } from '@/lib/ai';
import { EmptyState, Skeleton } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { cn } from '@/utils/cn';
import NotFoundPage from './NotFoundPage';

const MD_CLASS = cn(
  'max-w-[820px]',
  '[&_a]:text-accent-strong [&_blockquote]:border-l-4 [&_blockquote]:border-line2 [&_blockquote]:pl-3.5 [&_blockquote]:text-fg2',
  '[&_code]:rounded-md [&_code]:bg-surface2 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px]',
  '[&_h2]:mt-7 [&_h2]:border-b [&_h2]:border-line [&_h2]:pb-1.5 [&_h2]:text-[20px] [&_h2]:font-bold',
  '[&_h3]:mt-5 [&_h3]:text-[16.5px] [&_h3]:font-bold [&_h4]:mt-4 [&_h4]:text-[14.5px] [&_h4]:font-bold',
  '[&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_p]:text-[14.5px] [&_p]:leading-relaxed [&_strong]:text-fg',
  '[&_table]:my-4 [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_table]:text-[13.5px]',
  '[&_td]:border [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1.5',
  '[&_th]:border [&_th]:border-line [&_th]:bg-surface2 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left',
  '[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6',
);

/** The fixed 13-section chapter pattern every generated chapter follows
 *  (distilled from grammer.md — the textbook authoring spec). */
const CHAPTER_PATTERN_PROMPT = [
  'You write one chapter of a professional German grammar textbook for Bengali-speaking learners.',
  'Output ONLY markdown — no code fences, no commentary before or after.',
  'Follow this EXACT 13-section chapter pattern; every section in this order, none skipped:',
  '1. "## পরিচিতি" — chapter number, the German topic name, its English and Bengali names, the approximate CEFR level, learning objectives as a bullet list, and a short intro on why the topic matters.',
  '2. "## বিস্তারিত ব্যাখ্যা" — thorough, beginner-friendly explanation of the concept (assume the learner knows no grammatical terminology yet).',
  '3. "## ব্যাকরণের নিয়ম" — every important rule as a numbered list with the conditions it applies to, exceptions, and irregular forms.',
  '4. "## বাক্য গঠন" — sentence structure formulas (e.g. Subjekt + konjugiertes Verb + Objekt), each component explained.',
  '5. "## উদাহরণ" — a markdown table with exactly these columns: German | English | Bengali | Grammar Explanation; rows progress from simple to complex.',
  '6. "## রূপভেদ ও ছক" — complete conjugation/declension tables where relevant; never omit important forms.',
  '7. "## সাধারণ ভুল" — mistakes Bengali-speaking learners commonly make, each as: Incorrect German / Correct German / English meaning / Bengali explanation / Reason for the mistake.',
  '8. "## ইংরেজি ও বাংলার সাথে তুলনা" — similarities and differences with English and Bengali grammar, and what the learner should watch out for.',
  '9. "## বাস্তব ব্যবহার" — how the topic shows up in real conversations, writing and everyday situations.',
  '10. "## অনুশীলন" — at least 10 exercises covering: fill in the blanks, multiple choice, correct the mistake, Bengali→German translation, German→Bengali translation, sentence construction, short writing.',
  '11. "## উত্তরপত্র" — the answer key; every answer WITH a short explanation of why it is correct.',
  '12. "## সারসংক্ষেপ" — summary of the rules, structures and learning points.',
  '13. "## রিভিশন চেকলিস্ট" — what the learner must master before moving to the next chapter.',
  'Hard rules: standard contemporary German (Hochdeutsch); German words, sentences and examples always in German with correct spelling, capitalization and umlauts (ä ö ü ß); never fabricate grammar rules; never skip or merge sections; complete tables; beginner-friendly progression from simple to complex.',
].join('\n');

/** One grammar chapter reader (/grammar/:topic/:chapter). The chapter body
 *  lives in Blocks Data as ordered chunks per (topic, chapter, UI language)
 *  — the topbar language switcher decides which version renders here. The
 *  AI Fill button streams a full pattern-following chapter from the user's
 *  AI gateway and stores it chunk by chunk. */
export default function GrammarChapterPage() {
  const { topic: topicParam, chapter: chapterParam } = useParams();
  const { t, language, languages } = useLocalization();
  const aiOk = useAiConfigured();

  const topic = getGrammarTopic(topicParam);
  const chapter = topicParam ? getGrammarChapter(topicParam, chapterParam) : null;

  const [content, setContent] = useState<GrammarChapterContent | null>(null);
  const [loading, setLoading] = useState(true);

  const [authoring, setAuthoring] = useState(false);
  const [contentDraft, setContentDraft] = useState('');
  const [titleBnDraft, setTitleBnDraft] = useState('');
  const [publishedDraft, setPublishedDraft] = useState(true);
  const [saving, setSaving] = useState(false);

  const [aiStreaming, setAiStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [aiNote, setAiNote] = useState<string | null>(null);
  const streamRef = useRef('');
  const aiAbort = useRef<AbortController | null>(null);

  const grammarLanguage = topic && chapter ? language : '';
  useEffect(() => {
    if (!topic || !chapter) return;
    let cancelled = false;
    setLoading(true);
    setContent(null);
    setAuthoring(false);
    readGrammarChapterContent(topic.id, chapter.id, language)
      .then((row) => { if (!cancelled) setContent(row); })
      .catch(() => { if (!cancelled) setContent(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; aiAbort.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grammarLanguage, chapter?.id, topic?.id]);

  if (!topic || !chapter) return <NotFoundPage />;

  const index = topic.chapters.findIndex((ch) => ch.id === chapter.id);
  const prev = index > 0 ? topic.chapters[index - 1] : null;
  const next = index >= 0 && index < topic.chapters.length - 1 ? topic.chapters[index + 1] : null;
  const number = String(chapter.number).padStart(2, '0');
  const Icon = topic.icon;
  const languageName = languages.find((l) => l.code === language)?.name ?? language;
  const localizedTitle = content
    ? (language.startsWith('bn') && content.titleBn ? content.titleBn : content.titleEn)
    : chapter.en;
  const hasBody = Boolean(content?.isPublished && content.contentMd.trim());

  const openAuthoring = () => {
    setContentDraft(content?.contentMd ?? '');
    setTitleBnDraft(content?.titleBn ?? '');
    setPublishedDraft(content ? content.isPublished : true);
    setAuthoring(true);
  };

  const saveContent = async () => {
    if (saving) return;
    setSaving(true);
    const input = {
      chapterNumber: chapter.number,
      titleDe: chapter.de,
      titleEn: chapter.en,
      titleBn: titleBnDraft.trim(),
      contentMd: contentDraft,
      isPublished: publishedDraft,
    };
    try {
      let partsWritten = 0;
      let lastErr: unknown = null;
      for (const delay of [0, 2000, 5000, 9000]) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        try {
          partsWritten = await saveGrammarChapterContent(topic.id, chapter.id, language, input);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) throw lastErr;
      toast.success(t('grammar.savedToast', 'Chapter content saved — {parts} parts', { parts: partsWritten }));
      const row = await readGrammarChapterContent(topic.id, chapter.id, language);
      setContent(row);
      setAuthoring(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('grammar.saveErr', 'Could not save the content'));
    } finally {
      setSaving(false);
    }
  };

  /** AI Fill: stream a full pattern-following chapter from the user's AI
   *  gateway, then store it in chunked parts. A "failed" save can actually
   *  have landed (the WAF eats responses) — the refetch after saving is the
   *  source of truth, and partial text is never lost on error (it moves
   *  into the editor). */
  const aiFill = async () => {
    if (!topic || !chapter || aiStreaming || saving) return;
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    const controller = new AbortController();
    aiAbort.current = controller;
    streamRef.current = '';
    setStreamText('');
    setAiStreaming(true);
    setAiNote(t('grammar.aiStarting', 'AI is writing your chapter…'));

    const levelHint = TOPIC_LEVEL_HINT[topic.id] ?? 'A1';
    const topicLabel = t(`grammar.topic.${topic.id}`, topic.label);
    const system = CHAPTER_PATTERN_PROMPT;
    const user = [
      'Write the FULL chapter now.',
      `Textbook part: "${topicLabel}" (German grammar), approximately CEFR ${levelHint}.`,
      `Chapter ${chapter.number}: German topic "${chapter.de}" — English name "${chapter.en}".`,
      `Output language: ${languageName} (${language}) — ALL explanations, section headings, tables and exercises in this language; German terms, words and example sentences stay in German.`,
      'Length: a complete, rich, long-form textbook chapter — not a summary.',
    ].join('\n');
    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];

    try {
      const full = await chatStream(
        messages,
        { maxTokens: 12000, temperature: 0.4, timeoutMs: 600000, signal: controller.signal },
        (delta) => {
          streamRef.current += delta;
          setStreamText(streamRef.current);
        },
      );
      setAiNote(t('grammar.aiSaving', 'Saving to your workspace…'));
      let partsWritten = 0;
      let lastErr: unknown = null;
      for (const delay of [0, 2000, 5000, 9000]) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        try {
          partsWritten = await saveGrammarChapterContent(topic.id, chapter.id, language, {
            chapterNumber: chapter.number,
            titleDe: chapter.de,
            titleEn: chapter.en,
            titleBn: '',
            contentMd: full,
            isPublished: true,
          }, (written, total) => setAiNote(t('grammar.aiSavingParts', 'Saving part {w}/{total}…', { w: written, total })));
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) throw lastErr;
      const row = await readGrammarChapterContent(topic.id, chapter.id, language);
      setContent(row);
      setStreamText('');
      toast.success(t('grammar.aiSavedToast', 'AI chapter saved — {parts} parts', { parts: partsWritten }));
    } catch (err) {
      const aborted = controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError');
      if (aborted) {
        toast(t('grammar.aiCancelledToast', 'Generation cancelled — the text so far is kept in the editor'));
      } else {
        toast.error(err instanceof Error ? err.message : t('grammar.aiErr', 'AI generation failed'));
      }
      // Nothing the model wrote is lost: hand the partial text to the editor.
      if (streamRef.current.trim()) {
        setContentDraft(streamRef.current);
        setTitleBnDraft('');
        setPublishedDraft(true);
        setAuthoring(true);
        setStreamText('');
      }
    } finally {
      setAiStreaming(false);
      setAiNote(null);
      aiAbort.current = null;
    }
  };

  const cancelAi = () => aiAbort.current?.abort();

  return (
    <section className="animate-page-in">
      <Link
        to={`/grammar/${topic.id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-fg2 no-underline transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t(`grammar.topic.${topic.id}`, topic.label)}
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-4 max-md:gap-3">
        <div
          aria-hidden="true"
          className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-card bg-accent-soft text-[30px] font-bold tabular-nums text-accent-strong max-md:h-14 max-md:w-14 max-md:text-[24px]"
        >
          {number}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]" lang="de">{chapter.de}</h1>
          <p className="mt-0.5 text-[14px] text-fg2">{localizedTitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {aiStreaming ? (
            <Button variant="ghost" onClick={cancelAi}>
              <Square className="h-4 w-4" />
              {t('grammar.aiStop', 'Stop')}
            </Button>
          ) : (
            <Button
              variant={hasBody ? 'secondary' : 'default'}
              onClick={aiFill}
              disabled={loading || saving}
              title={aiOk ? undefined : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
            >
              <Sparkles className="h-4 w-4" />
              AI Fill
            </Button>
          )}
          {!aiStreaming ? (
            <Button variant="ghost" onClick={openAuthoring} disabled={saving || loading}>
              <PenLine className="h-4 w-4" />
              {content ? t('grammar.editContent', 'Edit content') : t('grammar.writeContent', 'Write content')}
            </Button>
          ) : null}
        </div>
      </div>

      {authoring ? (
        <div className="mb-5 flex flex-col gap-3.5 rounded-card border border-line bg-surface p-5">
          <p className="text-[12.5px] font-semibold text-fg2">
            {t('grammar.authoringFor', 'Content language: {language} ({code})', { language: languageName, code: language })}
            {' · '}
            {t('grammar.authoringFormat', 'Markdown — the grammer.md chapter format (rules, tables, examples, exercises).')}
          </p>
          <div className="flex max-w-[520px] flex-col gap-1.5">
            <Label htmlFor="grammar-title-bn">{t('grammar.titleLabel', 'Chapter title in this language (optional)')}</Label>
            <Input id="grammar-title-bn" value={titleBnDraft} onChange={(e) => setTitleBnDraft(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grammar-content-md">{t('grammar.contentLabel', 'Content (markdown)')}</Label>
            <Textarea
              id="grammar-content-md"
              rows={16}
              className="font-mono text-[16px] md:text-[13px]"
              value={contentDraft}
              onChange={(e) => setContentDraft(e.target.value)}
              placeholder={t('grammar.contentPlaceholder', '## ব্যাখ্যা\n…')}
            />
          </div>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-[13.5px] font-medium">
            <input
              type="checkbox"
              checked={publishedDraft}
              onChange={(e) => setPublishedDraft(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            {t('grammar.publishedLabel', 'Published — visible to learners')}
          </label>
          <div className="flex gap-2.5">
            <Button onClick={saveContent} disabled={saving}>
              {saving ? t('words.saving', 'Saving…') : t('grammar.saveContent', 'Save content')}
            </Button>
            <Button variant="secondary" onClick={() => setAuthoring(false)} disabled={saving}>
              {t('action.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      {aiStreaming ? (
        <div>
          <div className="mb-3 flex items-center gap-2.5 rounded-btn border border-line bg-surface px-3.5 py-2.5" role="status" aria-live="polite">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
            <span className="text-[13px] font-semibold text-fg2">{aiNote}</span>
          </div>
          {streamText ? (
            <article className={MD_CLASS} aria-live="polite">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
            </article>
          ) : (
            <div className="flex flex-col gap-3" aria-hidden="true">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('grammar.loading', 'Loading')}>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : hasBody ? (
        <article className={MD_CLASS}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{content!.contentMd}</ReactMarkdown>
        </article>
      ) : (
        <EmptyState
          icon={<Icon className="h-[22px] w-[22px]" />}
          title={t('grammar.chapterEmptyTitle', 'This chapter is being written')}
          text={t(
            'grammar.chapterEmptyText',
            'The full {language} lesson for “{chapter}” will appear here — rules, examples, tables, common mistakes and exercises.',
            { language: languageName, chapter: chapter.de },
          )}
        />
      )}

      {prev || next ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          {prev ? (
            <Link
              to={`/grammar/${topic.id}/${prev.id}`}
              className="flex items-center gap-1.5 rounded-btn border border-line bg-surface px-3.5 py-2 no-underline transition-colors hover:bg-surface2"
            >
              <ArrowLeft className="h-4 w-4 shrink-0 text-fg2" aria-hidden="true" />
              <span className="min-w-0 text-left">
                <span className="block text-[10.5px] font-bold uppercase tracking-wide text-fg3">
                  {t('grammar.prevChapter', 'Previous')}
                </span>
                <span className="block truncate text-[13px] font-semibold text-fg" lang="de">{prev.de}</span>
              </span>
            </Link>
          ) : <span />}
          {next ? (
            <Link
              to={`/grammar/${topic.id}/${next.id}`}
              className="ml-auto flex items-center gap-1.5 rounded-btn border border-line bg-surface px-3.5 py-2 no-underline transition-colors hover:bg-surface2"
            >
              <span className="min-w-0 text-right">
                <span className="block text-[10.5px] font-bold uppercase tracking-wide text-fg3">
                  {t('grammar.nextChapter', 'Next')}
                </span>
                <span className="block truncate text-[13px] font-semibold text-fg" lang="de">{next.de}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-fg2" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
