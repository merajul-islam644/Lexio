/** Overview "AI coach": one gateway call over the learner's real numbers —
 *  never invents data, only interprets it. On-demand, never automatic. */
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { z } from 'zod';
import type { LanguageCatalogEntry, LearningWord } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export interface AiCoachCardProps {
  words: LearningWord[];
  total: number;
  learned: number;
  wordsToday: number;
  queueForgotten: number;
  queueDue: number;
  queueHard: number;
  queueNew: number;
  streak: number;
  dailyGoal: number;
  language: LanguageCatalogEntry | null;
}

export function AiCoachCard(props: AiCoachCardProps) {
  const { t } = useLocalization();
  const aiOk = useAiConfigured();
  const outLang = useAiOutputLanguage();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<{ insight: string; focus: string[] } | null>(null);

  if (!aiOk) return null;

  const generate = async () => {
    setBusy(true);
    setErr('');
    try {
      const payload = {
        language: props.language?.name ?? '',
        totals: { words: props.total, learned: props.learned, wordsToday: props.wordsToday, streak: props.streak, dailyGoal: props.dailyGoal },
        queue: { forgotten: props.queueForgotten, due: props.queueDue, hard: props.queueHard, new: props.queueNew },
        hardestWords: props.words
          .filter((w) => w.isFrequentlyForgotten || w.difficulty === 'hard')
          .slice(0, 12)
          .map((w) => ({ word: w.word, level: w.cefrLevel, forgotten: w.isFrequentlyForgotten ? 'yes' : 'no' })),
      };
      const res = await chatJson(
        z.object({ insight: z.string().min(1), focus: z.array(z.string()).min(1) }),
        [
          { role: 'system', content: 'You are a warm, honest study coach. You only interpret the numbers given to you — never invent data, never exaggerate.' },
          { role: 'user', content: `Learner's ${props.language?.name ?? ''} data: ${JSON.stringify(payload)}\n\nReturn JSON with keys insight and focus. insight: max 3 sentences grounded ONLY in these numbers. focus: exactly 3 short actionable suggestions, each one sentence. Write BOTH insight and focus in ${outLang.name} (${outLang.code}) — the interface language the learner picked.` },
        ],
        { maxTokens: 2500, temperature: 0.4 },
      );
      setResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI request failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="mb-1.5">
        <CardTitle>{t('coach.title', 'AI coach')}</CardTitle>
      </CardHeader>
      {err ? <p role="alert" className="mb-2.5 text-[13px] text-danger-strong">{err}</p> : null}
      {result ? (
        <div className="flex flex-col gap-2">
          <p className="text-[13.5px]">{result.insight}</p>
          <ul className="mt-1 list-disc pl-5 text-[13.5px]">
            {result.focus.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </div>
      ) : (
        <p className="text-[13px] text-fg2">
          {t('coach.hint', 'Interprets your real numbers — totals, queue, hardest words — and suggests what to do next.')}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void generate()}>
          <Sparkles className="h-3.5 w-3.5" />
          {busy ? t('ai.thinking', 'Thinking…') : (result ? t('coach.regenerate', 'Regenerate') : t('coach.get', 'Get insight'))}
        </Button>
      </div>
    </Card>
  );
}
