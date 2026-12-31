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
import { chat, chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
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
      <Card className="relative overflow-hidden">
        <CoachMascot />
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
        // The insight is plain prose — no JSON needed, so it rides the plain
        // chat surface. Forcing it through chatJson made it the one call a
        // loosely-formatted model could fail ("kept returning malformed
        // JSON") while its sibling suggestions succeeded.
        const raw = await chat(
          [
            { role: 'system', content: 'You are a warm, honest study coach. You only interpret the numbers given to you — never invent data, never exaggerate.' },
            { role: 'user', content: `${dataText}\n\nWrite a short insight: max 3 sentences grounded ONLY in these numbers. No headings, no lists, no quotation marks around the text — just the sentences themselves. Write in ${outLang.name} (${outLang.code}) — the interface language the learner picked.` },
          ],
          { maxTokens: 3000, temperature: 0.4, timeoutMs: 90000 },
        );
        if (cancelRef.current) return;
        // A model occasionally wraps prose in quotes — unwrap before showing.
        setInsight(raw.replace(/^["“”'\s]+|["“”'\s]+$/g, ''));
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
    <Card className="relative overflow-hidden">
      <CoachMascot />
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
        <Button size="sm" disabled={busy} onClick={() => void generate()}>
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

/** A little owl coach — the section's own mascot — drifting in the card's
 *  quiet corner: gentle bob, slow blink, wing flap and twinkling sparkles.
 *  Pure inline SVG riding the theme tokens (light and dark both suit it),
 *  with every animation dropped under prefers-reduced-motion. */
function CoachMascot() {
  return (
    <div
      aria-hidden="true"
      className="coach-mascot pointer-events-none absolute right-5 top-1/2 block -translate-y-1/2 select-none max-sm:top-auto max-sm:bottom-2 max-sm:right-2 max-sm:translate-y-0 max-sm:scale-[0.62] max-sm:origin-bottom-right"
    >
      <style>{`
        @keyframes coach-bob { from { transform: translateY(0); } to { transform: translateY(-6px); } }
        @keyframes coach-blink { 0%, 91%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
        @keyframes coach-flap { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(7deg); } }
        @keyframes coach-twinkle { 0%, 100% { opacity: 0.15; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1.15); } }
        .coach-bob { animation: coach-bob 3.2s ease-in-out infinite alternate; }
        .coach-blink { transform-box: fill-box; transform-origin: center; animation: coach-blink 4.6s ease-in-out infinite; }
        .coach-wing { transform-box: fill-box; transform-origin: top center; animation: coach-flap 2.8s ease-in-out infinite; }
        .coach-twinkle { transform-box: fill-box; transform-origin: center; animation: coach-twinkle 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .coach-mascot, .coach-mascot *, .coach-mascot *::before, .coach-mascot *::after { animation: none !important; }
        }
      `}</style>
      <svg width="112" height="112" viewBox="0 0 120 120" fill="none" role="presentation">
        {/* twinkling sparkles around the coach */}
        <g fill="var(--accent-strong)">
          <path className="coach-twinkle" style={{ animationDelay: '0s' }} transform="translate(16 30)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
          <path className="coach-twinkle" style={{ animationDelay: '0.8s' }} transform="translate(104 22)" d="M0 -4 L1.2 -1.2 L4 0 L1.2 1.2 L0 4 L-1.2 1.2 L-4 0 L-1.2 -1.2 Z" />
          <path className="coach-twinkle" style={{ animationDelay: '1.6s' }} transform="translate(102 86)" d="M0 -5 L1.4 -1.4 L5 0 L1.4 1.4 L0 5 L-1.4 1.4 L-5 0 L-1.4 -1.4 Z" />
          <path className="coach-twinkle" style={{ animationDelay: '2.2s' }} transform="translate(14 88)" d="M0 -4 L1.2 -1.2 L4 0 L1.2 1.2 L0 4 L-1.2 1.2 L-4 0 L-1.2 -1.2 Z" />
        </g>
        <g className="coach-bob" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          {/* wings behind the body — slow mirrored flaps */}
          <ellipse className="coach-wing" style={{ animationDelay: '0s' }} cx="21" cy="74" rx="8" ry="19" fill="var(--accent-strong)" />
          <ellipse className="coach-wing" style={{ animationDelay: '1.4s' }} cx="99" cy="74" rx="8" ry="19" fill="var(--accent-strong)" />
          {/* body + belly */}
          <ellipse cx="60" cy="72" rx="34" ry="36" fill="var(--accent)" />
          <ellipse cx="60" cy="80" rx="21" ry="24" fill="var(--surface)" opacity="0.85" />
          {/* graduation cap — the coach */}
          <g fill="var(--fg)">
            <path d="M60 14 L90 26 L60 38 L30 26 Z" opacity="0.92" />
            <rect x="46" y="38" width="28" height="5" rx="2.5" />
            <path d="M88 26 L88 40" stroke="var(--fg)" strokeWidth="1.6" />
            <circle cx="88" cy="42" r="2.6" />
          </g>
          {/* eyes with the slow blink */}
          <circle cx="48" cy="60" r="12" fill="var(--surface)" />
          <circle cx="72" cy="60" r="12" fill="var(--surface)" />
          <g className="coach-blink">
            <circle cx="48" cy="60" r="5.5" fill="var(--fg)" />
            <circle cx="50" cy="58" r="1.6" fill="var(--surface)" />
          </g>
          <g className="coach-blink" style={{ animationDelay: '0.08s' }}>
            <circle cx="72" cy="60" r="5.5" fill="var(--fg)" />
            <circle cx="74" cy="58" r="1.6" fill="var(--surface)" />
          </g>
          <rect x="39" y="44" width="18" height="3.4" rx="1.7" fill="var(--fg)" opacity="0.85" />
          <rect x="63" y="44" width="18" height="3.4" rx="1.7" fill="var(--fg)" opacity="0.85" />
          <path d="M55 70 L65 70 L60 78 Z" fill="var(--warning-strong)" />
        </g>
      </svg>
    </div>
  );
}
