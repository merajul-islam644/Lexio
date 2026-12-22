import { useParams } from 'react-router-dom';
import { getGrammarTopic } from '@/config/grammar';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { EmptyState } from '@/components/ui/card';
import NotFoundPage from './NotFoundPage';

/** One grammar topic (/grammar/:topic). The section has no landing page of
 *  its own — /grammar redirects to the first topic, so every grammar route
 *  shows a topic; unknown slugs land on the proper not-found page. */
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
        </div>
      </div>
      <EmptyState
        icon={<Icon className="h-[22px] w-[22px]" />}
        title={t('grammar.topicEmptyTitle', 'Nothing here yet')}
        text={t('grammar.topicEmptyText', 'This topic is being set up — its content will live here.')}
      />
    </section>
  );
}
