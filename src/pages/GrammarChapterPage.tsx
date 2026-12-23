import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, PenLine } from 'lucide-react';
import { getGrammarChapter, getGrammarTopic } from '@/config/grammar';
import { readGrammarChapterContent, saveGrammarChapterContent, type GrammarChapterContent } from '@/services/db';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { EmptyState } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { cn } from '@/utils/cn';
import NotFoundPage from './NotFoundPage';

/** One grammar chapter reader (/grammar/:topic/:chapter). The chapter body
 *  lives in Blocks Data, one row per (topic, chapter, UI language) — the
 *  topbar language switcher decides which version renders here. The authoring
 *  panel lets the chapter's text be pasted in per language (markdown, the
 *  grammer.md 13-section format); prev/next keep the reading flow working. */
export default function GrammarChapterPage() {
  const { topic: topicParam, chapter: chapterParam } = useParams();
  const { t, language, languages } = useLocalization();

  const topic = getGrammarTopic(topicParam);
  const chapter = topicParam ? getGrammarChapter(topicParam, chapterParam) : null;

  const [content, setContent] = useState<GrammarChapterContent | null>(null);
  const [loading, setLoading] = useState(true);

  const [authoring, setAuthoring] = useState(false);
  const [contentDraft, setContentDraft] = useState('');
  const [titleBnDraft, setTitleBnDraft] = useState('');
  const [publishedDraft, setPublishedDraft] = useState(true);
  const [saving, setSaving] = useState(false);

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
    return () => { cancelled = true; };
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
      // The gateway's WAF intermittently drops whole bursts of requests
      // (fake CORS errors — verified live), and a full textbook chapter is
      // exactly the kind of payload it eats. Retry up to four attempts with
      // growing backoff so one bad window can't lose the author's work.
      let lastErr: unknown = null;
      for (const delay of [0, 2000, 5000, 9000]) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        try {
          await saveGrammarChapterContent(topic.id, chapter.id, language, input);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) throw lastErr;
      toast.success(t('grammar.savedToast', 'Chapter content saved'));
      const row = await readGrammarChapterContent(topic.id, chapter.id, language);
      setContent(row);
      setAuthoring(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('grammar.saveErr', 'Could not save the content'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="animate-page-in">
      <Link
        to={`/grammar/${topic.id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-fg2 no-underline transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t(`grammar.topic.${topic.id}`, topic.label)}
      </Link>

      <div className="mb-6 flex items-center gap-4 max-md:gap-3">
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
        <Button variant="ghost" onClick={openAuthoring} className="shrink-0">
          <PenLine className="h-4 w-4" />
          {content ? t('grammar.editContent', 'Edit content') : t('grammar.writeContent', 'Write content')}
        </Button>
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
              className="font-mono text-[13px]"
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

      {loading ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('grammar.loading', 'Loading')}>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : hasBody ? (
        <article
          className={cn(
            'max-w-[820px]',
            '[&_a]:text-accent-strong [&_blockquote]:border-l-4 [&_blockquote]:border-line2 [&_blockquote]:pl-3.5 [&_blockquote]:text-fg2',
            '[&_code]:rounded-md [&_code]:bg-surface2 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px]',
            '[&_h2]:mt-7 [&_h2]:border-b [&_h2]:border-line [&_h2]:pb-1.5 [&_h2]:text-[20px] [&_h2]:font-bold',
            '[&_h3]:mt-5 [&_h3]:text-[16.5px] [&_h3]:font-bold [&_h4]:mt-4 [&_h4]:text-[14.5px] [&_h4]:font-bold',
            '[&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_p]:text-[14.5px] [&_p]:leading-relaxed [&_strong]:text-fg',
            '[&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[13.5px]',
            '[&_td]:border [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1.5',
            '[&_th]:border [&_th]:border-line [&_th]:bg-surface2 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left',
            '[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6',
          )}
        >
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
