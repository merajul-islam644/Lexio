import { useEffect, useState } from 'react';
import { Eye, RotateCcw, Sparkles, Trophy, X } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import type { LanguageCatalogEntry, LearningWord, RecallRating } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { DataError } from '@/services/db';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chat, chatJson, useAiConfigured, useAiOutputLanguage } from '@/lib/ai';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/card';
import { cn } from '@/utils/cn';

const RATINGS: { key: RecallRating; labelKey: string; labelFallback: string; hint: string; cls: string; descKey: string; descFallback: string }[] = [
  { key: 'again', labelKey: 'rating.again', labelFallback: 'Again', hint: '1', cls: 'text-danger-strong', descKey: 'rating.againDesc', descFallback: 'Didn’t remember' },
  { key: 'hard', labelKey: 'rating.hard', labelFallback: 'Hard', hint: '2', cls: 'text-warning-strong', descKey: 'rating.hardDesc', descFallback: 'Recalled with effort' },
  { key: 'good', labelKey: 'rating.good', labelFallback: 'Good', hint: '3', cls: 'text-accent-strong', descKey: 'rating.goodDesc', descFallback: 'Recalled correctly' },
  { key: 'easy', labelKey: 'rating.easy', labelFallback: 'Easy', hint: '4', cls: 'text-success-strong', descKey: 'rating.easyDesc', descFallback: 'Instant recall' },
];

/** Full-screen recall session: reveal → rate → next. Ratings persist. */
export function ReviewSession({ words, language, title = 'Review session', onDone }: {
  words: LearningWord[];
  language: LanguageCatalogEntry | null;
  title?: string;
  onDone: () => void;
}) {
  const submitReview = useAppStore((s) => s.submitReview);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t } = useLocalization();
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Record<RecallRating, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const aiOk = useAiConfigured();
  const outLang = useAiOutputLanguage();
  const [clozeMap, setClozeMap] = useState<Record<string, string>>({});
  const [clozeBusy, setClozeBusy] = useState(false);
  const [sentence, setSentence] = useState('');
  const [grade, setGrade] = useState<{ verdict: 'correct' | 'close' | 'wrong'; feedback: string } | null>(null);
  const [gradeBusy, setGradeBusy] = useState(false);
  const done = idx >= words.length;
  const word = words[idx];

  // Fresh practice state per word.
  useEffect(() => {
    setSentence('');
    setGrade(null);
  }, [idx]);

  const rate = async (rating: RecallRating) => {
    if (busy || !word) return;
    setBusy(true);
    try {
      await submitReview(word, rating);
      setCounts((c) => ({ ...c, [rating]: c[rating] + 1 }));
      setIdx((i) => i + 1);
      setRevealed(false);
    } catch (err) {
      // A lapsed trial refuses the rating — Plans, not an error toast.
      if (err instanceof DataError && err.planBlocked) {
        openPlans('trialEnded');
        return;
      }
      toast.error(err instanceof Error ? err.message : t('review.couldNotSave', 'Could not save the review'));
    } finally {
      setBusy(false);
    }
  };

  /** AI cloze: blanks the target word out of its example sentence. */
  const ensureCloze = async () => {
    if (!word || !word.exampleSentence || clozeMap[word.id] || clozeBusy) return;
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    setClozeBusy(true);
    try {
      const text = await chat([
        { role: 'system', content: 'You create recall exercises for language learners.' },
        { role: 'user', content: `Target language: ${language?.name ?? ''}. Blank out the word "${word.word}" (or the exact inflected form that appears in the sentence) from this sentence, replacing it with _____ (five underscores):\n"${word.exampleSentence}"\nReturn ONLY the cloze sentence, nothing else.` },
      ], { maxTokens: 500, temperature: 0 });
      setClozeMap((m) => ({ ...m, [word.id]: text.trim() }));
    } catch (err) {
      toast.error(`${t('review.aiErr', 'AI request failed')} — ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setClozeBusy(false);
    }
  };

  /** AI grades the learner's own sentence; the rating stays the learner's call. */
  const checkSentence = async () => {
    if (!word || !sentence.trim() || gradeBusy) return;
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    setGradeBusy(true);
    try {
      const res = await chatJson(
        z.object({ verdict: z.enum(['correct', 'close', 'wrong']), feedback: z.string().min(1) }),
        [
          { role: 'system', content: `You grade a ${language?.name ?? ''} learner's sentence. Target word: "${word.word}" (${word.meaning}). Encourage, never mock.` },
          { role: 'user', content: `Learner's sentence: "${sentence.trim()}"\nJudge whether the target word is used correctly — form, placement, meaning. verdict: "correct" | "close" | "wrong". feedback: 1–2 short sentences in ${outLang.name} (${outLang.code}) — the learner's interface language — with one concrete improvement. JSON keys: verdict, feedback.` },
        ],
        { maxTokens: 600, temperature: 0.2 },
      );
      setGrade(res);
    } catch (err) {
      toast.error(`${t('review.aiErr', 'AI request failed')} — ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setGradeBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      if (done) return;
      // While typing in the practice box, never hijack keys as shortcuts.
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (e.key === ' ' && !revealed) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (!revealed) return;
      const rating = RATINGS.find((r) => r.hint === e.key);
      if (rating) {
        e.preventDefault();
        void rate(rating.key);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, done, idx, busy]);

  const remembered = counts.good + counts.easy + counts.hard;

  return (
    <div className="fixed inset-0 z-[95] overflow-y-auto bg-app" role="dialog" aria-modal="true" aria-label={t('review.sessionAria', 'Review session')}>
      {/* justify-center-safe: centers the session when it fits the viewport,
          falls back to top-aligned (fully scrollable) when it doesn't — plain
          justify-center would clip the header on small screens. */}
      <div className="mx-auto flex min-h-screen w-full max-w-[720px] flex-col justify-center-safe gap-6 px-5 py-6 pb-16 max-md:px-4">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2 text-fg2">
            <span className="flex text-accent-strong"><RotateCcw className="h-[18px] w-[18px]" /></span>
            <h2 className="text-[15.5px] font-semibold">{title}</h2>
          </div>
          <div className="flex flex-1 items-center gap-2.5">
            <span className="text-[12.5px] font-semibold tabular-nums text-fg2">
              {Math.min(idx + 1, words.length)} / {words.length}
            </span>
            <Progress value={idx} max={words.length} aria-label={t('review.sessionProgress', 'Session progress')} className="flex-1" />
          </div>
          <Button size="icon" variant="ghost" aria-label={t('review.endSession', 'End session')} title={t('review.endSessionTitle', 'End session (Esc)')} onClick={onDone}>
            <X className="h-[18px] w-[18px]" />
          </Button>
        </div>

        {done ? (
          <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-2.5 rounded-card border border-line bg-surface p-9 text-center shadow-pop">
            <span className="mb-1 flex text-accent-strong">
              {remembered > 0 ? <Trophy className="h-[26px] w-[26px]" /> : <RotateCcw className="h-[26px] w-[26px]" />}
            </span>
            <h2 className="text-[22px] font-semibold">
              {words.length === 1
                ? t('review.doneTitleOne', 'Review done')
                : t('review.doneTitleMany', '{remembered} of {total} recalled', { remembered: fmtN(remembered), total: fmtN(words.length) })}
            </h2>
            <p className="text-[13.5px] text-fg2">
              {counts.again > 0
                ? t('review.doneTextAgain', 'Words rated “Again” stay in the queue — they will resurface soon.')
                : t('review.doneTextAll', 'All reviewed words are scheduled for their next round.')}
            </p>
            <div className="my-3 grid w-full grid-cols-2 gap-x-6 text-left max-sm:grid-cols-1">
              {RATINGS.map((r) => (
                <div key={r.key} className="flex items-center justify-between border-b border-dashed border-line py-1 text-[13.5px]">
                  <span className={cn('font-semibold', r.cls)}>{t(r.labelKey, r.labelFallback)}</span>
                  <strong>{counts[r.key]}</strong>
                </div>
              ))}
            </div>
            <Button onClick={onDone} className="mt-2.5">{t('review.doneBtn', 'Done')}</Button>
          </div>
        ) : word ? (
          <div className="flex flex-col items-center gap-4 rounded-card border border-line bg-surface p-10 text-center shadow-pop max-md:p-7">
            <div className="flex flex-wrap justify-center gap-2">
              <Badge variant="neutral">{language?.mark ?? ''} · {word.cefrLevel} / {word.letterKey}</Badge>
              {word.isFrequentlyForgotten ? <Badge variant="warning">{t('queue.forgotten', 'Forgotten often')}</Badge> : null}
            </div>
            <p className="max-w-full wrap-break-word text-[44px] font-bold leading-[1.15] tracking-tight max-md:text-[34px]" lang={language?.code}>
              {word.word}
            </p>
            {!revealed ? (
              <>
                <p className="-mt-2 text-[13px] text-fg3">{t('review.revealHint', 'Recall the meaning, then reveal it.')}</p>
                {word.exampleSentence ? (
                  <div className="w-full max-w-[520px]">
                    {clozeMap[word.id] ? (
                      <div className="rounded-btn bg-accent-soft px-4 py-2.5 text-left" aria-live="polite">
                        <p className="text-[13px] font-semibold text-accent-strong">{t('review.clozeHint', 'Fill the blank yourself, then reveal.')}</p>
                        <p className="mt-1 text-[15px]" lang={language?.code}>{clozeMap[word.id]}</p>
                      </div>
                    ) : null}
                    <Button size="sm" variant="secondary" disabled={clozeBusy} onClick={() => void ensureCloze()} className="mt-2">
                      <Sparkles className="h-3.5 w-3.5" />
                      {clozeBusy ? t('ai.thinking', 'Thinking…') : t('review.cloze', 'Cloze hint')}
                    </Button>
                  </div>
                ) : null}
                <Button size="lg" onClick={() => setRevealed(true)}>
                  <Eye className="h-[18px] w-[18px]" />
                  {t('review.reveal', 'Reveal meaning')}
                  <kbd>Space</kbd>
                </Button>
              </>
            ) : (
              <>
                <div className="flex w-full flex-col gap-3" aria-live="polite">
                  <p className="text-[20px] font-semibold text-accent-strong">{word.meaning}</p>
                  {word.exampleSentence ? (
                    <div className="rounded-btn bg-surface2 px-4 py-3">
                      <p className="text-[14px]" lang={language?.code}>“{word.exampleSentence}”</p>
                      {word.sentenceTranslation ? <p className="mt-0.5 text-[13px] text-fg2">{word.sentenceTranslation}</p> : null}
                    </div>
                  ) : null}
                  {word.notes ? <p className="text-[12.5px] italic text-fg2">{word.notes}</p> : null}
                </div>
                <div className="w-full rounded-btn border border-dashed border-line p-3.5 text-left">
                  <label htmlFor="rs-sentence" className="text-[12.5px] font-semibold text-fg2">
                    {t('review.writePrompt', 'Write your own sentence with this word (optional)')}
                  </label>
                  <Textarea
                    id="rs-sentence"
                    rows={2}
                    className="mt-1.5"
                    value={sentence}
                    onChange={(e) => setSentence(e.target.value)}
                    placeholder={t('review.writePlaceholder', 'Write a sentence in {lang}…', { lang: language?.name ?? 'the target language' })}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <Button size="sm" variant="secondary" disabled={gradeBusy || !sentence.trim()} onClick={() => void checkSentence()}>
                      <Sparkles className="h-3.5 w-3.5" />
                      {gradeBusy ? t('ai.thinking', 'Thinking…') : t('review.checkSentence', 'Check my sentence')}
                    </Button>
                      {grade ? (
                        <span className={cn(
                          'text-[13px] font-semibold',
                          grade.verdict === 'correct' && 'text-success-strong',
                          grade.verdict === 'close' && 'text-warning-strong',
                          grade.verdict === 'wrong' && 'text-danger-strong',
                        )}>
                          {grade.verdict === 'correct'
                            ? `✅ ${t('review.verdictCorrect', 'Good sentence!')}`
                            : grade.verdict === 'close'
                              ? `🟡 ${t('review.verdictClose', 'Almost —')}`
                              : `🔴 ${t('review.verdictWrong', 'Not quite —')}`}
                          {' '}
                          {grade.feedback}
                        </span>
                      ) : null}
                    </div>
                  </div>
                <div className="mt-1.5 flex w-full flex-col gap-2.5">
                  <p className="text-[12.5px] font-semibold text-fg2">{t('review.ratePrompt', 'How well did you recall it?')}</p>
                  <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-2">
                    {RATINGS.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        disabled={busy}
                        onClick={() => void rate(r.key)}
                        className="flex min-h-11 flex-col items-center gap-0.5 rounded-btn border border-line bg-surface px-2 py-3 transition-colors hover:border-line2 hover:bg-surface2 disabled:opacity-55"
                      >
                        <span className={cn('text-[14px] font-bold', r.cls)}>{t(r.labelKey, r.labelFallback)}</span>
                        <span className="text-[11px] text-fg2">{t(r.descKey, r.descFallback)}</span>
                        <kbd className="max-sm:inline">{r.hint}</kbd>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function fmtN(n: number): string {
  return new Intl.NumberFormat('en').format(n);
}
