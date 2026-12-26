/** One day's words as a readable composition, styled as a book page. Every
 *  word filed under the chosen date flows like a short essay — word,
 *  meaning, example sentence — separated by classic book section breaks per
 *  letter, so the learner can read it top to bottom a few times and warm up
 *  pronunciation before memorizing anything. Meanings can be hidden for a
 *  recall pass once the words feel familiar.
 *
 *  The page body is exported as `ReadingPage` so other dialogs can host the
 *  exact same composition — the lesson gate's "finish previous lesson" step
 *  renders it inside its own dialog. */
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Eye, EyeOff, Plus, X } from 'lucide-react';
import type { LanguageCatalogEntry, LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogPrimitive } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/card';

export interface DayReadingProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The chosen day's words for the active language. */
  words: LearningWord[];
  language: LanguageCatalogEntry;
  /** Dialog heading — callers phrase it for today vs a past day. */
  title: string;
  dateLabel: string;
  /** False hides the per-word Mark-as-learned buttons (see ReadingPage). */
  showMarkLearned?: boolean;
}

interface LetterGroup {
  letter: string;
  words: LearningWord[];
}

/** Pure composition order: alphabet pages in the language's own letter
 *  order, each letter's words in the order they were added that day. */
function buildGroups(words: LearningWord[], language: LanguageCatalogEntry): LetterGroup[] {
  const order = new Map(language.alphabet.map((l, i) => [l.key, i]));
  const sorted = [...words].sort((a, b) =>
    (order.get(a.letterKey) ?? 999) - (order.get(b.letterKey) ?? 999) ||
    a.createdAt.localeCompare(b.createdAt));
  const out: LetterGroup[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && last.letter === w.letterKey) last.words.push(w);
    else out.push({ letter: w.letterKey, words: [w] });
  }
  return out;
}

export interface ReadingPageProps {
  /** The words to compose — one day's lesson, or the gate's previous lesson. */
  words: LearningWord[];
  language: LanguageCatalogEntry;
  /** The big serif chapter heading; also the hosting dialog's accessible title. */
  title: string;
  /** The uppercase meta slot after the language name (a date, or a label). */
  dateLabel: string;
  /** The italic hint under the heading — defaults to the read-top-to-bottom hint. */
  hint?: string;
  /** False hides the per-word Mark-as-learned buttons (the reading is
   *  view-only; the learned ✓ and the progress strip stay). */
  showMarkLearned?: boolean;
  /** Rendered at the end of the header row — the hosting dialog's close button. */
  headerExtra?: ReactNode;
}

/** The book page itself — no Dialog of its own; hosts it inside whatever
 *  dialog mounts it (DayReading's own modal, or the lesson gate's). */
export function ReadingPage({ words, language, title, dateLabel, hint, showMarkLearned = true, headerExtra }: ReadingPageProps) {
  const { t } = useLocalization();
  const editWord = useAppStore((s) => s.editWord);
  const openWordForm = useAppStore((s) => s.openWordForm);
  const [showMeanings, setShowMeanings] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  // Positions are snapshotted at mount and never re-sorted: a mark-as-learned
  // (or any edit) refreshes word data in place, and only genuinely new words
  // are appended — nothing jumps under the learner's eye mid-read. The host
  // dialog unmounts this page on close, so a re-open snapshots fresh.
  const [groups, setGroups] = useState<LetterGroup[]>(() => buildGroups(words, language));
  // Live learned/unlearned breakdown — recomputed from the words prop, so
  // marking a word from the page moves the bar as it happens.
  const learnedCount = words.filter((w) => w.learningStatus === 'learned').length;
  const toGo = words.length - learnedCount;

  /** Mark straight from the reading page — the point of the button is that
   *  the learner never has to leave the flow. Store update re-renders this
   *  page through the words prop. */
  const markLearned = async (w: LearningWord) => {
    if (w.learningStatus === 'learned' || markingId) return;
    setMarkingId(w.id);
    try {
      await editWord(w.id, { learningStatus: 'learned' });
      toast(t('words.markedLearnedToast', '“{word}” marked as learned', { word: w.word }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('words.couldNotUpdateToast', 'Could not update the word'));
    } finally {
      setMarkingId(null);
    }
  };

  /** Add a word without leaving the reading flow — the shared word form
   *  opens on top of this page in pool mode, exactly like My words: the
   *  captured entry waits in the pool and the next generated lesson places
   *  it into a letter page. Defaults follow the day's own lesson (the
   *  level/letter of its words); both stay editable in the form. */
  const openAddWord = () => {
    const first = words[0];
    openWordForm({
      languageCode: language.code,
      level: first?.cefrLevel ?? 'A1',
      letterKey: first?.letterKey ?? language.alphabet[0]?.key ?? 'A',
      pool: true,
      origin: 'reading',
    });
  };

  // Live merge while mounted: refresh word objects by id (learned flips,
  // edits land) at their existing positions; words that did not exist at
  // mount time — a lesson still filing words in — append to their letter group.
  useEffect(() => {
    setGroups((prev) => {
      if (prev.length === 0) return buildGroups(words, language);
      const latest = new Map(words.map((w) => [w.id, w]));
      const next = prev.map((g) => ({
        letter: g.letter,
        words: g.words.map((old) => latest.get(old.id) ?? old),
      }));
      const placed = new Set(next.flatMap((g) => g.words.map((w) => w.id)));
      for (const w of words) {
        if (placed.has(w.id)) continue;
        placed.add(w.id);
        const g = next.find((x) => x.letter === w.letterKey);
        if (g) g.words.push(w);
        else next.push({ letter: w.letterKey, words: [w] });
      }
      return next;
    });
  }, [words, language]);

  return (
    <>
      <div className="relative px-7 pb-4 pt-5 text-center">
        <div className="flex min-h-[30px] items-center justify-end gap-1.5">
          <Button
            size="xs"
            variant={showMeanings ? 'secondary' : 'default'}
            aria-pressed={!showMeanings}
            title={showMeanings
              ? t('read.hideTitle', 'Hide the meanings and read again — how many do you already know?')
              : undefined}
            onClick={() => setShowMeanings((v) => !v)}
          >
            {showMeanings ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showMeanings
              ? t('read.hide', 'Hide meanings')
              : t('read.show', 'Show meanings')}
          </Button>
          <Button size="xs" onClick={openAddWord}>
            <Plus className="h-3.5 w-3.5" />
            {t('letter.addWord', 'Add word')}
          </Button>
          {headerExtra}
        </div>
        <DialogPrimitive.Title className="m-0 font-serif text-[26px] font-bold leading-[1.25] tracking-tight text-fg">
          {title}
        </DialogPrimitive.Title>
        <p className="mt-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-fg3">
          {language.name} · {dateLabel} · {words.length === 1
            ? t('letter.countOne', '{n} word', { n: words.length })
            : t('letter.countMany', '{n} words', { n: words.length })}
          {' · '}
          {t('read.letters', '{n} letters', { n: groups.length })}
        </p>
        <p className="mx-auto mt-3 max-w-[54ch] font-serif text-[13px] italic leading-relaxed text-fg2">
          {hint ?? t('read.hint', 'Read everything top to bottom, a few times — say each word out loud before you memorize it.')}
        </p>
        {/* Learned / unlearned at a glance — the same numbers every learning
            surface speaks, so the page doubles as a progress check. */}
        {words.length > 0 ? (
          <div className="mx-auto mt-3 flex w-full max-w-[54ch] flex-col items-center gap-1.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold">
              <span className={learnedCount === words.length ? 'text-success-strong' : 'text-fg2'}>
                <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 align-[-3px]" />
                {t('read.learnedCount', '{n} learned', { n: learnedCount })}
              </span>
              {toGo > 0 ? (
                <>
                  <span className="text-fg3">·</span>
                  <span className="text-fg3">{t('read.toGo', '{n} to go', { n: toGo })}</span>
                </>
              ) : null}
            </div>
            <Progress value={learnedCount} max={words.length} success={learnedCount === words.length} className="h-1.5 w-44" />
          </div>
        ) : null}
      </div>
      {/* Classic book double rule under the chapter heading. */}
      <div aria-hidden="true" className="mx-7 border-b-[3px] border-double border-line2" />

      <DialogBody className="px-7 pb-7">
        <article className="mx-auto max-w-[64ch] py-2">
          {groups.map((g, gi) => (
            <section key={g.letter} className="font-serif">
              {/* Book-style section break: rule — letter — rule. */}
              <div className="flex items-center gap-4 pb-1 pt-6" aria-hidden="true">
                <span className="h-px flex-1 bg-line2" />
                <span className="text-[16px] font-bold tracking-[0.3em] text-fg3">{g.letter}</span>
                <span className="h-px flex-1 bg-line2" />
              </div>
              <p className="pb-1 text-center text-[10.5px] font-semibold uppercase tracking-[0.22em] text-fg3">
                {t('read.letterSection', 'Letter {letter}', { letter: g.letter })}
              </p>
              {g.words.map((w) => {
                const learned = w.learningStatus === 'learned';
                return (
                  <div key={w.id} className="flex items-start justify-between gap-3 py-3 leading-[1.85]">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span className="text-[20px] font-bold leading-[1.4] tracking-tight text-fg" lang={language.code}>
                          {w.word}
                        </span>
                        {showMeanings ? (
                          <span className="text-[14px] italic text-fg2">— {w.meaning}</span>
                        ) : null}
                      </p>
                      {w.exampleSentence ? (
                        <p className="mt-1 text-[15.5px] text-fg">
                          <span className="italic" lang={language.code}>“{w.exampleSentence}”</span>
                          {showMeanings && w.sentenceTranslation ? (
                            <span className="text-fg2"> — {w.sentenceTranslation}</span>
                          ) : null}
                        </p>
                      ) : null}
                      {showMeanings && w.notes ? (
                        <p className="mt-0.5 text-[12.5px] italic text-fg3">{w.notes}</p>
                      ) : null}
                    </div>
                    <div className="shrink-0 pt-0.5">
                      {showMarkLearned ? (
                        <Button
                          size="xs"
                          variant={learned ? 'ghost' : 'secondary'}
                          disabled={markingId === w.id || learned}
                          aria-pressed={learned}
                          className={learned ? 'border border-success-soft bg-success-soft text-success-strong' : undefined}
                          title={learned
                            ? t('status.learned', 'Learned')
                            : t('letter.markLearned', 'Mark as learned')}
                          onClick={() => void markLearned(w)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {learned
                            ? t('status.learned', 'Learned')
                            : markingId === w.id
                              ? t('words.saving', 'Saving…')
                              : t('letter.markLearned', 'Mark as learned')}
                        </Button>
                      ) : learned ? (
                        <CheckCircle2 className="h-5 w-5 text-success-strong" aria-label={t('status.learned', 'Learned')} />
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {gi === groups.length - 1 ? (
                <p aria-hidden="true" className="pb-2 pt-5 text-center text-[16px] tracking-[0.6em] text-fg3">
                  ⁂
                </p>
              ) : null}
            </section>
          ))}
        </article>
      </DialogBody>
    </>
  );
}

export function DayReading({ open, onOpenChange, words, language, title, dateLabel, showMarkLearned }: DayReadingProps) {
  const { t } = useLocalization();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The page rides the app's own surface tokens, so it always matches
          the theme; the book feel comes from the typesetting alone. */}
      <DialogContent size="lg">
        <ReadingPage
          words={words}
          language={language}
          title={title}
          dateLabel={dateLabel}
          showMarkLearned={showMarkLearned}
          headerExtra={
            <DialogPrimitive.Close
              aria-label="Close dialog"
              title={t('action.close', 'Close')}
              className="flex h-[30px] w-[30px] items-center justify-center rounded-btn text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          }
        />
        {/* Same footer affordance as the lesson gate's reading page — the X
            alone in the corner was easy to miss. */}
        <DialogFooter className="justify-end">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t('action.cancel', 'Cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
