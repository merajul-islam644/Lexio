import { useParams, Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { getGrammarTopic } from '@/config/grammar';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { StatChip } from '@/components/ui/badge';
import NotFoundPage from './NotFoundPage';

/** One grammar topic (/grammar/:topic) — shows the part's chapter list.
 *  The section has no landing page of its own: /grammar redirects to the
 *  first topic, so every grammar route shows a topic; unknown slugs land on
 *  the proper not-found page. Chapter bodies live at /grammar/:topic/:chapter. */
export default function GrammarPage() {
  const { topic: topicParam } = useParams();
  const { t } = useLocalization();

  const topic = getGrammarTopic(topicParam);
  if (!topic) return <NotFoundPage />;

  const Icon = topic.icon;

  return (
    <section className="animate-page-in">
      <div className="mb-6 flex items-center gap-4 max-md:gap-3">
        <div
          aria-hidden="true"
          className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-card bg-accent-soft text-accent-strong max-md:h-14 max-md:w-14"
        >
          <Icon className="h-8 w-8" strokeWidth={1.5} />
        </div>
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">{t(`grammar.topic.${topic.id}`, topic.label)}</h1>
          <p className="mt-0.5 text-[14px] text-fg2">
            {t('grammar.topicSubtitle', 'A grammar topic in the language you are learning.')}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatChip>
              {topic.chapters.length === 1
                ? t('grammar.chapterCountOne', '{n} chapter', { n: topic.chapters.length })
                : t('grammar.chapterCountMany', '{n} chapters', { n: topic.chapters.length })}
            </StatChip>
          </div>
        </div>
      </div>

      <div className="flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
        {topic.chapters.map((chapter) => (
          <Link
            key={chapter.id}
            to={`/grammar/${topic.id}/${chapter.id}`}
            className="flex items-center gap-3 px-3 py-2.5 no-underline transition-colors hover:bg-surface2"
          >
            <span className="inline-flex h-[22px] min-w-8 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tabular-nums text-fg2">
              {String(chapter.number).padStart(2, '0')}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-fg" lang="de">{chapter.de}</span>
              <span className="block truncate text-[12.5px] text-fg2">{t(`grammar.chapter.${topic.id}.${chapter.id}`, chapter.en)}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-fg3" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}
