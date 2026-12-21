/** Per-word AI extras: quick facts (etymology, collocations, related words,
 *  register) and a memory tip. One gateway call, shown in a dialog, with an
 *  "add to notes" escape hatch. AI suggests, human saves. */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import type { LanguageCatalogEntry, LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiOutputLanguage } from '@/lib/ai';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';

export interface AiWordInsightsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  word: LearningWord;
  language: LanguageCatalogEntry | null;
  mode: 'details' | 'tip';
}

export function AiWordInsights({ open, onOpenChange, word, language, mode }: AiWordInsightsProps) {
  const editWord = useAppStore((s) => s.editWord);
  const { t } = useLocalization();
  const outLang = useAiOutputLanguage();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [data, setData] = useState<{
    tip?: string;
    meaning?: string;
    etymology?: string;
    collocations?: string[];
    related?: string[];
    register?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) { setData(null); setErr(''); }
  }, [open]);

  useEffect(() => {
    if (!open || data || busy) return;
    let cancelled = false;
    (async () => {
      setBusy(true);
      setErr('');
      try {
        if (mode === 'tip') {
          const res = await chatJson(
            z.object({ tip: z.string().min(1) }),
            [
              { role: 'system', content: `You write memory hooks for language learners, in ${outLang.name} (${outLang.code}) — the learner's interface language. Short, vivid, personal — never longer than two sentences.` },
              { role: 'user', content: `Target language: ${language?.name ?? ''}. Word: "${word.word}" (meaning: ${word.meaning}). Write one memorable mnemonic that connects its sound/shape to its meaning, written in ${outLang.name} (${outLang.code}). JSON key: tip.` },
            ],
            { maxTokens: 1500, temperature: 0.7 },
          );
          if (!cancelled) setData({ tip: res.tip });
        } else {
          const res = await chatJson(
            z.object({
              meaning: z.string().min(1),
              etymology: z.string().min(1),
              collocations: z.array(z.string()).min(1),
              related: z.array(z.string()).min(1),
              register: z.string().min(1),
            }),
            [
              { role: 'system', content: `You explain vocabulary to a learner whose interface language is ${outLang.name} (${outLang.code}) — write all explanations in it. Answers must be compact.` },
              { role: 'user', content: `Target language: ${language?.name ?? ''}. Word: "${word.word}" (${word.cefrLevel}). Provide: meaning (nuance in ${outLang.name}, 1–2 sentences), etymology (2 sentences max, in ${outLang.name}), collocations (3–5 common phrases with this word, in the target language), related (4–6 related words, target language), register (formal/neutral/informal + one line on when to use it, in ${outLang.name}). JSON keys: meaning, etymology, collocations, related, register.` },
            ],
            { maxTokens: 1200, temperature: 0.3 },
          );
          if (!cancelled) setData(res);
        }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'AI request failed');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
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
          {busy ? (
            <p className="py-6 text-center text-[13.5px] text-fg2" role="status">
              {t('ai.thinking', 'Thinking…')}
            </p>
          ) : err ? (
            <p role="alert" className="text-[13px] text-danger-strong">{err}</p>
          ) : data ? (
            <div className="flex flex-col gap-3">
              {data.tip ? (
                <p className="rounded-btn bg-accent-soft px-3.5 py-2.5 text-[14px]">{data.tip}</p>
              ) : null}
              {data.meaning ? (
                <section>
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.meaning', 'Meaning nuance')}</h4>
                  <p className="mt-1 text-[13.5px]">{data.meaning}</p>
                </section>
              ) : null}
              {data.etymology ? (
                <section>
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.etymology', 'Etymology')}</h4>
                  <p className="mt-1 text-[13.5px]">{data.etymology}</p>
                </section>
              ) : null}
              {data.collocations?.length ? (
                <section>
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.collocations', 'Common phrases')}</h4>
                  <ul className="mt-1 list-disc pl-5 text-[13.5px]">
                    {data.collocations.map((c) => <li key={c} lang={language?.code}>{c}</li>)}
                  </ul>
                </section>
              ) : null}
              {data.related?.length ? (
                <section>
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.related', 'Related words')}</h4>
                  <p className="mt-1 text-[13.5px]" lang={language?.code}>{data.related.join(' · ')}</p>
                </section>
              ) : null}
              {data.register ? (
                <section>
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-fg3">{t('insights.register', 'Register')}</h4>
                  <p className="mt-1 text-[13.5px]">{data.register}</p>
                </section>
              ) : null}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          {data ? (
            <Button
              onClick={() => void appendToNotes(data.tip
                ? `Tip: ${data.tip}`
                : [data.meaning, data.collocations?.length ? `Phrases: ${data.collocations.join('; ')}` : '', data.related?.length ? `Related: ${data.related.join(', ')}` : ''].filter(Boolean).join('\n'))}
            >
              {t('word.addToNotes', 'Add to notes')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
