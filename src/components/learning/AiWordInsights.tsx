/** Per-word AI extras: quick facts (etymology, collocations, related words,
 *  register) and a memory tip — streamed as parallel stages, each rendered
 *  the moment it lands, with an "add to notes" escape hatch. AI suggests,
 *  human saves. */
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import type { LanguageCatalogEntry, LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiOutputLanguage } from '@/lib/ai';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/utils/cn';

export interface AiWordInsightsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  word: LearningWord;
  language: LanguageCatalogEntry | null;
  mode: 'details' | 'tip';
}

type Stage = 'idle' | 'making' | 'done' | 'failed';

export function AiWordInsights({ open, onOpenChange, word, language, mode }: AiWordInsightsProps) {
  const editWord = useAppStore((s) => s.editWord);
  const { t } = useLocalization();
  const outLang = useAiOutputLanguage();
  const cancelRef = useRef(false);
  const [tipStage, setTipStage] = useState<Stage>('idle');
  const [factsStage, setFactsStage] = useState<Stage>('idle');
  const [usageStage, setUsageStage] = useState<Stage>('idle');
  const [tip, setTip] = useState('');
  const [facts, setFacts] = useState<{ meaning: string; etymology: string } | null>(null);
  const [usage, setUsage] = useState<{ collocations: string[]; related: string[]; register: string } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) {
      cancelRef.current = true;
      setTip('');
      setFacts(null);
      setUsage(null);
      setErr('');
      setTipStage('idle');
      setFactsStage('idle');
      setUsageStage('idle');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    cancelRef.current = false;
    const jobs: Promise<void>[] = [];
    if (mode === 'tip') {
      setTipStage('making');
      jobs.push((async () => {
        try {
          const res = await chatJson(
            z.object({ tip: z.string().min(1) }),
            [
              { role: 'system', content: `You write memory hooks for language learners, in ${outLang.name} (${outLang.code}) — the learner's interface language. Short, vivid, personal — never longer than two sentences.` },
              { role: 'user', content: `Target language: ${language?.name ?? ''}. Word: "${word.word}" (meaning: ${word.meaning}). Write one memorable mnemonic that connects its sound/shape to its meaning, written in ${outLang.name} (${outLang.code}). JSON key: tip.` },
            ],
            { maxTokens: 1500, temperature: 0.7, timeoutMs: 90000 },
          );
          if (cancelRef.current) return;
          setTip(res.tip);
          setTipStage('done');
        } catch (e) {
          if (cancelRef.current) return;
          setTipStage('failed');
          setErr(e instanceof Error ? e.message : 'AI request failed');
        }
      })());
    } else {
      setFactsStage('making');
      setUsageStage('making');
      jobs.push((async () => {
        try {
          const res = await chatJson(
            z.object({ meaning: z.string().min(1), etymology: z.string().min(1) }),
            [
              { role: 'system', content: `You explain vocabulary to a learner whose interface language is ${outLang.name} (${outLang.code}) — write all explanations in it. Answers must be compact.` },
              { role: 'user', content: `Target language: ${language?.name ?? ''}. Word: "${word.word}" (${word.cefrLevel}). Provide: meaning (nuance in ${outLang.name}, 1–2 sentences), etymology (2 sentences max, in ${outLang.name}). JSON keys: meaning, etymology.` },
            ],
            { maxTokens: 1200, temperature: 0.3, timeoutMs: 90000 },
          );
          if (cancelRef.current) return;
          setFacts({ meaning: res.meaning, etymology: res.etymology });
          setFactsStage('done');
        } catch (e) {
          if (cancelRef.current) return;
          setFactsStage('failed');
          setErr(e instanceof Error ? e.message : 'AI request failed');
        }
      })());
      jobs.push((async () => {
        try {
          const res = await chatJson(
            z.object({ collocations: z.array(z.string()).min(1), related: z.array(z.string()).min(1), register: z.string().min(1) }),
            [
              { role: 'system', content: `You explain vocabulary for a ${language?.name ?? ''} learner. Lists stay in the target language; the register note is written in ${outLang.name} (${outLang.code}). Be compact.` },
              { role: 'user', content: `Word: "${word.word}" (${word.cefrLevel}, ${language?.name ?? ''}). Provide: collocations (3–5 common phrases with this word, in ${language?.name ?? 'the target language'}), related (4–6 related words, target language), register (formal/neutral/informal + one line on when to use it, in ${outLang.name}). JSON keys: collocations, related, register.` },
            ],
            { maxTokens: 1200, temperature: 0.3, timeoutMs: 90000 },
          );
          if (cancelRef.current) return;
          setUsage({ collocations: res.collocations, related: res.related, register: res.register });
          setUsageStage('done');
        } catch (e) {
          if (cancelRef.current) return;
          setUsageStage('failed');
          setErr(e instanceof Error ? e.message : 'AI request failed');
        }
      })());
    }
    return () => { cancelRef.current = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, word.id]);

  const appendToNotes = async (text: string) => {
    try {
      await editWord(word.id, { notes: [word.notes, text].filter(Boolean).join('\n') });
      toast(t('word.addedToNotesToast', 'Added to the word’s notes'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('word.aiErr', 'AI request failed'));
    }
  };

  const stageChip = (label: string, st: Stage) => (
    <span
      key={label}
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title={mode === 'tip'
            ? t('word.tipTitle', 'Remember tip — {word}', { word: word.word })
            : t('word.insightsTitle', 'Insights — {word}', { word: word.word })}
          onClose={() => onOpenChange(false)}
        />
        <DialogBody>
          {(mode === 'tip' ? tipStage !== 'idle' : factsStage !== 'idle' || usageStage !== 'idle') ? (
            <div className="mb-2.5 flex flex-wrap gap-1" aria-live="polite">
              {mode === 'tip'
                ? stageChip(t('insights.stageTip', 'Remember tip'), tipStage)
                : (
                  <>
                    {stageChip(t('insights.stageFacts', 'Meaning & origin'), factsStage)}
                    {stageChip(t('insights.stageUsage', 'Phrases & usage'), usageStage)}
                  </>
                )}
            </div>
          ) : null}
          {err ? <p role="alert" className="mb-2 text-[13px] text-danger-strong">{err}</p> : null}
          {tip ? (
            <p className="rounded-btn bg-accent-soft px-3.5 py-2.5 text-[14px]">{tip}</p>
          ) : null}
          {facts ? (
            <div className="mt-2 flex flex-col gap-3">
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.meaning', 'Meaning nuance')}</h4>
                <p className="mt-1 text-[13.5px]">{facts.meaning}</p>
              </section>
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.etymology', 'Etymology')}</h4>
                <p className="mt-1 text-[13.5px]">{facts.etymology}</p>
              </section>
            </div>
          ) : null}
          {usage ? (
            <div className={cn('flex flex-col gap-3', facts ? 'mt-2' : '')}>
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.collocations', 'Common phrases')}</h4>
                <ul className="mt-1 list-disc pl-5 text-[13.5px]">
                  {usage.collocations.map((c) => <li key={c} lang={language?.code}>{c}</li>)}
                </ul>
              </section>
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.related', 'Related words')}</h4>
                <p className="mt-1 text-[13.5px]" lang={language?.code}>{usage.related.join(' · ')}</p>
              </section>
              <section>
                <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.register', 'Register')}</h4>
                <p className="mt-1 text-[13.5px]">{usage.register}</p>
              </section>
            </div>
          ) : null}
          {!tip && !facts && !usage && !err ? (
            <p className="py-6 text-center text-[13.5px] text-fg2" role="status">
              {t('ai.thinking', 'Thinking…')}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          {tip || facts || usage ? (
            <Button
              onClick={() => void appendToNotes(tip
                ? `Tip: ${tip}`
                : [facts?.meaning, usage?.collocations?.length ? `Phrases: ${usage.collocations.join('; ')}` : '', usage?.related?.length ? `Related: ${usage.related.join(', ')}` : '', usage?.register].filter(Boolean).join('\n'))}
            >
              {t('word.addToNotes', 'Add to notes')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
