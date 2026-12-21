import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { EmptyState } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/** Not-found state for invalid language / level / letter routes (spec §13). */
export default function NotFoundPage({ language, level, letter }: {
  language?: string;
  level?: string;
  letter?: string;
}) {
  const navigate = useNavigate();
  const { t } = useLocalization();
  const hints: string[] = [];
  if (language) hints.push(t('notFound.hintLanguage', 'Language “{lang}” is not set up', { lang: language }));
  if (level) hints.push(t('notFound.hintLevel', 'Level “{level}” is not a CEFR level', { level }));
  if (letter) hints.push(t('notFound.hintLetter', 'Letter “{letter}” is not in this language’s alphabet', { letter }));

  return (
    <section className="animate-page-in">
      <EmptyState
        icon={<Search className="h-[22px] w-[22px]" />}
        title={t('notFound.title', 'This page doesn’t exist')}
        text={hints.length > 0
          ? t('notFound.withHints', '{hints}. Check the address or start again from Overview.', { hints: hints.join(t('notFound.joiner', ', and ')) })
          : t('notFound.plain', 'The address doesn’t match any page. Start again from Overview.')}
        action={<Button onClick={() => navigate('/overview')}>{t('notFound.backOverview', 'Back to Overview')}</Button>}
      />
    </section>
  );
}
