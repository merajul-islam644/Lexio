import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { EmptyState } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/** Not-found state for invalid language / level / letter routes (spec §13). */
export default function NotFoundPage({ language, level, letter }: {
  language?: string;
  level?: string;
  letter?: string;
}) {
  const navigate = useNavigate();
  const hints: string[] = [];
  if (language) hints.push(`Language “${language}” is not set up`);
  if (level) hints.push(`Level “${level}” is not a CEFR level`);
  if (letter) hints.push(`Letter “${letter}” is not in this language’s alphabet`);

  return (
    <section className="animate-page-in">
      <EmptyState
        icon={<Search className="h-[22px] w-[22px]" />}
        title="This page doesn’t exist"
        text={hints.length > 0
          ? `${hints.join(', and ')}. Check the address or start again from Overview.`
          : 'The address doesn’t match any page. Start again from Overview.'}
        action={<Button onClick={() => navigate('/overview')}>Back to Overview</Button>}
      />
    </section>
  );
}
