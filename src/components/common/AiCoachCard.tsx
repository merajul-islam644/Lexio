/** Overview "AI coach": parallel gateway calls over the learner's real
 *  numbers — never invents data, only interprets it. Streams progressively:
 *  the insight renders the moment it lands, suggestions right after, each
 *  stage shown as a live chip. On-demand, never automatic. */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { z } from 'zod';
import type { LanguageCatalogEntry, LearningWord } from '@/types';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/utils/cn';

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

type Stage = 'idle' | 'making' | 'done' | 'failed';

export function AiCoachCard(props: AiCoachCardProps) {
  const { t } = useLocalization();
  const navigate = useNavigate();
  const aiOk = useAiConfigured();
  const outLang = useAiOutputLanguage();
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef(false);
  const [insightStage, setInsightStage] = useState<Stage>('idle');
  const [focusStage, setFocusStage] = useState<Stage>('idle');
  const [insight, setInsight] = useState('');
  const [focus, setFocus] = useState<string[]>([]);
  const [err, setErr] = useState('');

  // Never hidden: without a gateway the card explains itself and offers the
  // one-click way to set it up.
  if (!aiOk) {
    return (
      <Card>
        <CardHeader className="mb-1.5">
          <CardTitle>{t('coach.title', 'AI coach')}</CardTitle>
        </CardHeader>
        <p className="text-[13px] text-fg2">
          {t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
        </p>
        <div className="mt-2.5">
          <Button size="sm" variant="secondary" onClick={() => navigate('/settings')}>
            {t('ai.setup', 'Set up AI Gateway')}
          </Button>
        </div>
      </Card>
    );
  }

  const generate = async () => {
    setBusy(true);
    cancelRef.current = false;
    setErr('');
    setInsight('');
    setFocus([]);
    setInsightStage('making');
    setFocusStage('making');
    const payload = {
      language: props.language?.name ?? '',
      totals: { words: props.total, learned: props.learned, wordsToday: props.wordsToday, streak: props.streak, dailyGoal: props.dailyGoal },
      queue: { forgotten: props.queueForgotten, due: props.queueDue, hard: props.queueHard, new: props.queueNew },
      hardestWords: props.words
        .filter((w) => w.isFrequentlyForgotten || w.difficulty === 'hard')
        .slice(0, 12)
        .map((w) => ({ word: w.word, level: w.cefrLevel, forgotten: w.isFrequentlyForgotten ? 'yes' : 'no' })),
    };
    const dataText = `Learner's ${props.language?.name ?? ''} data: ${JSON.stringify(payload)}`;
    const insightJob = (async () => {
      try {
        const res = await chatJson(
          z.object({ insight: z.string().min(1) }),
          [
            { role: 'system', content: 'You are a warm, honest study coach. You only interpret the numbers given to you — never invent data, never exaggerate.' },
            { role: 'user', content: `${dataText}\n\nReturn JSON with key insight: max 3 sentences grounded ONLY in these numbers. Write in ${outLang.name} (${outLang.code}) — the interface language the learner picked.` },
          ],
          { maxTokens: 3000, temperature: 0.4, timeoutMs: 90000 },
        );
        if (cancelRef.current) return;
        setInsight(res.insight);
        setInsightStage('done');
      } catch (e) {
        if (cancelRef.current) return;
        setInsightStage('failed');
        setErr(e instanceof Error ? e.message : 'AI request failed');
      }
    })();
    const focusJob = (async () => {
      try {
        const res = await chatJson(
          z.object({ focus: z.array(z.string()).min(1) }),
          [
            { role: 'system', content: 'You are a warm, honest study coach. You only interpret the numbers given to you — never invent data, never exaggerate.' },
            { role: 'user', content: `${dataText}\n\nReturn JSON with key focus: exactly 3 short actionable suggestions, each one sentence, grounded ONLY in these numbers. Write them in ${outLang.name} (${outLang.code}) — the interface language the learner picked.` },
          ],
          { maxTokens: 2000, temperature: 0.4, timeoutMs: 90000 },
        );
        if (cancelRef.current) return;
        setFocus(res.focus);
        setFocusStage('done');
      } catch (e) {
        if (cancelRef.current) return;
        setFocusStage('failed');
        setErr(e instanceof Error ? e.message : 'AI request failed');
      }
    })();
    await Promise.allSettled([insightJob, focusJob]);
    setBusy(false);
  };

  const cancel = () => {
    cancelRef.current = true;
    setBusy(false);
    setInsightStage((s) => (s === 'making' ? 'idle' : s));
    setFocusStage((s) => (s === 'making' ? 'idle' : s));
  };

  const stageChip = (label: string, st: Stage) => (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold',
        st === 'making' && 'animate-pulse border-accent bg-accent-soft text-accent-strong',
        st === 'done' && 'border-line bg-surface2 text-success-strong',
        st === 'failed' && 'border-line bg-surface2 text-danger-strong',
        st === 'idle' && 'border-line bg-surface2 text-fg3',
      )}
      aria-live="polite"
    >
      {label}
      {st === 'making' ? ' ⟳' : st === 'done' ? ' ✓' : st === 'failed' ? ' !' : ''}
    </span>
  );

  const doneCount = (insightStage === 'done' ? 1 : 0) + (focusStage === 'done' ? 1 : 0);
  const stagesStarted = insightStage !== 'idle' || focusStage !== 'idle';
  const failedAny = insightStage === 'failed' || focusStage === 'failed';
  const showInsight = insight.length > 0 || insightStage === 'done';
  const showFocus = focus.length > 0 || focusStage === 'done';

  return (
    <Card>
      <CardHeader className="mb-1.5">
        <CardTitle>{t('coach.title', 'AI coach')}</CardTitle>
      </CardHeader>
      {err ? <p role="alert" className="mb-2.5 text-[13px] text-danger-strong">{err}</p> : null}
      {stagesStarted ? (
        <div className="mb-2.5 flex flex-wrap gap-1" aria-live="polite">
          {stageChip(t('coach.stageInsight', 'Insight'), insightStage)}
          {stageChip(t('coach.stageFocus', 'Suggestions'), focusStage)}
        </div>
      ) : null}
      {showInsight ? (
        <p className="mb-1.5 text-[13.5px]">{insight || t('coach.emptyInsight', 'The model returned no insight — try Regenerate.')}</p>
      ) : !stagesStarted ? (
        <p className="text-[13px] text-fg2">
          {t('coach.hint', 'Interprets your real numbers — totals, queue, hardest words — and suggests what to do next.')}
        </p>
      ) : null}
      {showFocus && focus.length > 0 ? (
        <ul className="list-disc pl-5 text-[13.5px]">
          {focus.map((f) => <li key={f}>{f}</li>)}
        </ul>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void generate()}>
          <Sparkles className="h-3.5 w-3.5" />
          {busy
            ? t('coach.generating', 'Generating… ({completed}/{total})', { completed: doneCount, total: 2 })
            : (insight || focus.length ? t('coach.regenerate', 'Regenerate') : t('coach.get', 'Get insight'))}
        </Button>
        {busy ? (
          <Button size="sm" variant="ghost" onClick={cancel}>
            {t('overview.cancelLesson', 'Cancel')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
