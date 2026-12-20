import { useEffect, useState } from 'react';
import { Eye, RotateCcw, Trophy, X } from 'lucide-react';
import { toast } from 'sonner';
import type { LanguageCatalogEntry, LearningWord, RecallRating } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/card';
import { cn } from '@/utils/cn';

const RATINGS: { key: RecallRating; label: string; hint: string; cls: string; desc: string }[] = [
  { key: 'again', label: 'Again', hint: '1', cls: 'text-danger-strong', desc: 'Didn’t remember' },
  { key: 'hard', label: 'Hard', hint: '2', cls: 'text-warning-strong', desc: 'Recalled with effort' },
  { key: 'good', label: 'Good', hint: '3', cls: 'text-accent-strong', desc: 'Recalled correctly' },
  { key: 'easy', label: 'Easy', hint: '4', cls: 'text-success-strong', desc: 'Instant recall' },
];

/** Full-screen recall session: reveal → rate → next. Ratings persist. */
export function ReviewSession({ words, language, title = 'Review session', onDone }: {
  words: LearningWord[];
  language: LanguageCatalogEntry | null;
  title?: string;
  onDone: () => void;
}) {
  const submitReview = useAppStore((s) => s.submitReview);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Record<RecallRating, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const done = idx >= words.length;
  const word = words[idx];

  const rate = async (rating: RecallRating) => {
    if (busy || !word) return;
    setBusy(true);
    try {
      await submitReview(word, rating);
      setCounts((c) => ({ ...c, [rating]: c[rating] + 1 }));
      setIdx((i) => i + 1);
      setRevealed(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the review');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      if (done) return;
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
    <div className="fixed inset-0 z-[95] overflow-y-auto bg-app" role="dialog" aria-modal="true" aria-label="Review session">
      <div className="mx-auto flex min-h-screen w-full max-w-[720px] flex-col gap-6 px-5 py-6 pb-16 max-md:px-4">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2 text-fg2">
            <span className="flex text-accent-strong"><RotateCcw className="h-[18px] w-[18px]" /></span>
            <h2 className="text-[15.5px] font-semibold">{title}</h2>
          </div>
          <div className="flex flex-1 items-center gap-2.5">
            <span className="text-[12.5px] font-semibold tabular-nums text-fg2">
              {Math.min(idx + 1, words.length)} / {words.length}
            </span>
            <Progress value={idx} max={words.length} aria-label="Session progress" className="flex-1" />
          </div>
          <Button size="icon" variant="ghost" aria-label="End session" title="End session (Esc)" onClick={onDone}>
            <X className="h-[18px] w-[18px]" />
          </Button>
        </div>

        {done ? (
          <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-2.5 rounded-card border border-line bg-surface p-9 text-center shadow-pop">
            <span className="mb-1 flex text-accent-strong">
              {remembered > 0 ? <Trophy className="h-[26px] w-[26px]" /> : <RotateCcw className="h-[26px] w-[26px]" />}
            </span>
            <h2 className="text-[22px] font-semibold">{words.length === 1 ? 'Review done' : `${remembered} of ${words.length} recalled`}</h2>
            <p className="text-[13.5px] text-fg2">
              {counts.again > 0
                ? 'Words rated “Again” stay in the queue — they will resurface soon.'
                : 'All reviewed words are scheduled for their next round.'}
            </p>
            <div className="my-3 grid w-full grid-cols-2 gap-x-6 text-left max-sm:grid-cols-1">
              {RATINGS.map((r) => (
                <div key={r.key} className="flex items-center justify-between border-b border-dashed border-line py-1 text-[13.5px]">
                  <span className={cn('font-semibold', r.cls)}>{r.label}</span>
                  <strong>{counts[r.key]}</strong>
                </div>
              ))}
            </div>
            <Button onClick={onDone} className="mt-2.5">Done</Button>
          </div>
        ) : word ? (
          <div className="flex flex-col items-center gap-4 rounded-card border border-line bg-surface p-10 text-center shadow-pop max-md:p-7">
            <div className="flex flex-wrap justify-center gap-2">
              <Badge variant="neutral">{language?.mark ?? ''} · {word.cefrLevel} / {word.letterKey}</Badge>
              {word.isFrequentlyForgotten ? <Badge variant="warning">Forgotten often</Badge> : null}
            </div>
            <p className="max-w-full text-[44px] font-bold leading-[1.15] tracking-tight max-md:text-[34px]" lang={language?.code}>
              {word.word}
            </p>
            {!revealed ? (
              <>
                <p className="-mt-2 text-[13px] text-fg3">Recall the meaning, then reveal it.</p>
                <Button size="lg" onClick={() => setRevealed(true)}>
                  <Eye className="h-[18px] w-[18px]" />
                  Reveal meaning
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
                <div className="mt-1.5 flex w-full flex-col gap-2.5">
                  <p className="text-[12.5px] font-semibold text-fg2">How well did you recall it?</p>
                  <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-2">
                    {RATINGS.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        disabled={busy}
                        onClick={() => void rate(r.key)}
                        className="flex min-h-11 flex-col items-center gap-0.5 rounded-btn border border-line bg-surface px-2 py-3 transition-colors hover:border-line2 hover:bg-surface2 disabled:opacity-55"
                      >
                        <span className={cn('text-[14px] font-bold', r.cls)}>{r.label}</span>
                        <span className="text-[11px] text-fg2">{r.desc}</span>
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
