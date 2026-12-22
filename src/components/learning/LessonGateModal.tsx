/** Lesson gate: before a new daily lesson can be generated, yesterday's
 *  lesson must be finished — every word marked as learned — and a quick
 *  3-question check (MCQ + sentence) must be passed. */
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/utils/cn';

export type GateQuestion =
  | { kind: 'mcq'; word: LearningWord; options: string[]; answer: string }
  | { kind: 'sentence'; word: LearningWord };

export interface LessonGateModalProps {
  variant: 'incomplete' | 'quiz';
  /** The CEFR level the unlocked lesson will land in — shown in the title. */
  level?: string;
  unlearned?: LearningWord[];
  questions?: GateQuestion[];
  onAllLearned: () => void;
  onPass: () => void;
  onClose: () => void;
}

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Builds the gate quiz from yesterday's lesson words: MCQ meaning questions
 *  plus one sentence-writing task, words and distractors shuffled. */
export function buildGateQuiz(words: LearningWord[], pool: LearningWord[]): GateQuestion[] {
  const shuffled = [...words].sort(() => Math.random() - 0.5);
  const picked = shuffled.slice(0, 3);
  return picked.map((w, i) => {
    if (picked.length > 1 && i === picked.length - 1) {
      return { kind: 'sentence' as const, word: w };
    }
    const distractors: string[] = [];
    const poolShuffled = [...pool].sort(() => Math.random() - 0.5);
    for (const p of poolShuffled) {
      const m = p.meaning.trim();
      if (p.id !== w.id && m && m !== w.meaning && !distractors.includes(m)) distractors.push(m);
      if (distractors.length >= 3) break;
    }
    const options = [w.meaning, ...distractors].sort(() => Math.random() - 0.5);
    return { kind: 'mcq' as const, word: w, options, answer: w.meaning };
  });
}

export function LessonGateModal({ variant, level, unlearned = [], questions = [], onAllLearned, onPass, onClose }: LessonGateModalProps) {
  const editWord = useAppStore((s) => s.editWord);
  const { t } = useLocalization();
  const [markedIds, setMarkedIds] = useState<string[]>([]);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [verdict, setVerdict] = useState<'none' | 'correct' | 'wrong'>('none');
  const [sentence, setSentence] = useState('');
  const [quizFailed, setQuizFailed] = useState(false);

  const remaining = useMemo(() => unlearned.filter((w) => !markedIds.includes(w.id)), [unlearned, markedIds]);
  const q = questions[idx];
  const finishedQuiz = idx >= questions.length;

  // Every answer checked out — hand control back so the new lesson starts.
  useEffect(() => {
    if (variant !== 'quiz' || !finishedQuiz) return;
    const t = setTimeout(() => onPass(), 900);
    return () => clearTimeout(t);
  }, [variant, finishedQuiz, onPass]);

  const markLearned = async (w: LearningWord) => {
    if (markedIds.includes(w.id) || markingId) return;
    setMarkingId(w.id);
    const finish = () => {
      const next = [...markedIds, w.id];
      setMarkedIds(next);
      if (next.length === unlearned.length) {
        // every word handled — the gate moves on to the quick check
        setTimeout(() => onAllLearned(), 700);
      }
    };
    try {
      await editWord(w.id, { learningStatus: 'learned' });
      finish();
    } catch {
      // The gateway's WAF occasionally drops single requests mid-burst —
      // one quiet retry, then tell the learner honestly instead of leaving
      // a button that silently does nothing.
      try {
        await new Promise((r) => setTimeout(r, 1200));
        await editWord(w.id, { learningStatus: 'learned' });
        finish();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('words.couldNotUpdateToast', 'Could not update the word'));
      }
    } finally {
      setMarkingId(null);
    }
  };

  const checkMcq = (option: string) => {
    if (verdict !== 'none' || q.kind !== 'mcq') return;
    const correct = option === q.answer;
    setVerdict(correct ? 'correct' : 'wrong');
    if (correct) setTimeout(() => { setVerdict('none'); setIdx((i) => i + 1); }, 900);
    else setQuizFailed(true);
  };

  const checkSentence = () => {
    if (verdict !== 'none') return;
    const text = normalize(sentence);
    const ok = text.length >= 12 && text.includes(normalize(q.word.word));
    setVerdict(ok ? 'correct' : 'wrong');
    if (ok) setTimeout(() => { setVerdict('none'); setIdx((i) => i + 1); }, 1100);
    else setQuizFailed(true);
  };

  const retryQuiz = () => {
    setQuizFailed(false);
    setIdx(0);
    setVerdict('none');
    setSentence('');
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <DialogHeader onClose={onClose} title={variant === 'incomplete'
          ? t('overview.gateTitle', 'Finish yesterday’s lesson first')
          : level
            ? t('overview.gateQuizTitleLevel', 'Quick check — then your {level} lesson unlocks', { level })
            : t('overview.gateQuizTitle', 'Quick check — then today’s lesson unlocks')} />
        <DialogBody>
          {variant === 'incomplete' ? (
            <>
              <p className="text-[13.5px] text-fg2">
                {t('overview.gateIncompleteText', '{n} word(s) from yesterday’s lesson still need to be marked as learned.', { n: remaining.length })}
              </p>
              <div className="mt-2.5 flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
                {/* Every word keeps its row in place — marking only flips the
                    button, so the list never jumps under the learner's hand. */}
                {unlearned.map((w) => {
                  const done = markedIds.includes(w.id);
                  return (
                    <div key={w.id} className="flex items-center gap-3 px-3 py-2.5">
                      <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold text-fg2">{w.letterKey}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{w.word}</span>
                        <span className="block truncate text-[12.5px] text-fg2">{w.meaning}</span>
                      </span>
                      <Button
                        size="sm"
                        variant={done ? 'ghost' : 'default'}
                        disabled={done || markingId === w.id}
                        aria-pressed={done}
                        className={done ? 'border border-success-soft bg-success-soft text-success-strong' : undefined}
                        onClick={() => void markLearned(w)}
                      >
                        {done ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t('status.learned', 'Learned')}
                          </>
                        ) : markingId === w.id ? (
                          t('words.saving', 'Saving…')
                        ) : (
                          t('letter.markLearned', 'Mark as learned')
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : quizFailed ? (
            <>
              <div className="flex items-center gap-2 rounded-btn border border-line bg-surface2 px-3 py-2.5">
                <XCircle className="h-5 w-5 shrink-0 text-danger-strong" />
                <p className="text-[13.5px] font-semibold text-fg">
                  {t('overview.gateQuizFail', 'Learn the previous lesson a little better, then try again')}
                </p>
              </div>
              <div className="mt-3 flex gap-2.5">
                <Button onClick={retryQuiz}>{t('overview.gateRetry', 'Try again')}</Button>
                <Button variant="secondary" onClick={onClose}>{t('overview.gateClose', 'Close')}</Button>
              </div>
            </>
          ) : finishedQuiz ? (
            <div className="flex items-center gap-2 rounded-btn border border-line bg-surface2 px-3 py-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success-strong" />
              <p className="text-[13.5px] font-semibold text-fg">{t('overview.gateQuizPassed', 'All correct — building your new lesson…')}</p>
            </div>
          ) : q ? (
            <div className="flex flex-col gap-3">
              <p className="text-[12.5px] font-semibold uppercase tracking-wide text-fg3">
                {t('overview.gateQuestionOf', 'Question {n} of {m}', { n: idx + 1, m: questions.length })}
              </p>
              {q.kind === 'mcq' ? (
                <>
                  <p className="text-[15px] font-semibold">{t('overview.gateMcq', 'What does “{word}” mean?', { word: q.word.word })}</p>
                  <div className="flex flex-col gap-1.5">
                    {q.options.map((option) => {
                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={verdict !== 'none'}
                          onClick={() => checkMcq(option)}
                          className={cn(
                            'min-h-11 rounded-btn border px-3 py-2 text-left text-[13.5px] transition-colors',
                            verdict === 'none' && 'border-line bg-surface hover:border-accent hover:bg-surface2',
                            verdict !== 'none' && option === q.answer && 'border-success-strong bg-success-soft font-semibold text-success-strong',
                            verdict === 'wrong' && option !== q.answer && 'border-line bg-surface text-fg3',
                          )}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                  {verdict === 'correct' ? (
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-success-strong">
                      <CheckCircle2 className="h-4 w-4" /> {t('overview.gateCorrect', 'Correct!')}
                    </p>
                  ) : null}
                  {verdict === 'wrong' ? (
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-danger-strong">
                      <XCircle className="h-4 w-4" /> {t('overview.gateWrong', 'Not quite — learn it a little better')}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="text-[15px] font-semibold">
                    {t('overview.gateSentence', 'Write a sentence using “{word}”', { word: q.word.word })}
                  </p>
                  <Textarea
                    rows={3}
                    value={sentence}
                    onChange={(e) => setSentence(e.target.value)}
                    placeholder={t('overview.gateSentenceHint', 'Your sentence must include the word “{word}”.', { word: q.word.word })}
                  />
                  <div className="flex gap-2.5">
                    <Button size="sm" disabled={verdict !== 'none' || normalize(sentence).length < 12} onClick={checkSentence}>
                      {t('overview.gateCheck', 'Check')}
                    </Button>
                    {verdict === 'correct' ? (
                      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-success-strong">
                        <CheckCircle2 className="h-4 w-4" /> {t('overview.gateCorrect', 'Correct!')}
                      </p>
                    ) : null}
                    {verdict === 'wrong' ? (
                      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-danger-strong">
                        <XCircle className="h-4 w-4" /> {t('overview.gateWrong', 'Not quite')}
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t('action.cancel', 'Cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
