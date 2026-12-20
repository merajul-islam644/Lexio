import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { CEFR_IDS } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { formatDateLong, formatDateMedium, todayInTZ } from '@/utils/dates';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/checkbox';
import type { CefrLevel, Difficulty, LearningStatus } from '@/types';

const wordSchema = z.object({
  word: z.string().trim().min(1, 'Enter the word exactly as it is written.'),
  meaning: z.string().trim().min(1, 'Add a meaning so future-you remembers why this word mattered.'),
  exampleSentence: z.string(),
  sentenceTranslation: z.string(),
  notes: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  isFrequentlyForgotten: z.boolean(),
  learningStatus: z.enum(['not_learned', 'learning', 'learned']),
  cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  letterKey: z.string().min(1, 'Pick a letter'),
});

type FormValues = z.infer<typeof wordSchema>;

/**
 * Add / Edit word dialog. Editing never changes the learning date (spec
 * data rule); the form communicates that explicitly.
 */
export function WordFormDialog() {
  const wordForm = useAppStore((s) => s.wordForm);
  const closeWordForm = useAppStore((s) => s.closeWordForm);
  const saveWord = useAppStore((s) => s.saveWord);
  const editWord = useAppStore((s) => s.editWord);
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const open = Boolean(wordForm?.open);
  const language = getLanguage(wordForm?.languageCode ?? null);
  const isEdit = Boolean(wordForm?.word);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');

  const defaultValues = useMemo<FormValues>(() => ({
    word: wordForm?.word?.word ?? '',
    meaning: wordForm?.word?.meaning ?? '',
    exampleSentence: wordForm?.word?.exampleSentence ?? '',
    sentenceTranslation: wordForm?.word?.sentenceTranslation ?? '',
    notes: wordForm?.word?.notes ?? '',
    difficulty: (wordForm?.word?.difficulty ?? 'medium') as Difficulty,
    isFrequentlyForgotten: wordForm?.word?.isFrequentlyForgotten ?? false,
    learningStatus: (wordForm?.word?.learningStatus ?? 'not_learned') as LearningStatus,
    cefrLevel: (wordForm?.word?.cefrLevel ?? wordForm?.level ?? 'A1') as CefrLevel,
    letterKey: wordForm?.word?.letterKey ?? wordForm?.letterKey ?? language?.alphabet[0]?.key ?? 'A',
  }), [wordForm, language]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(wordSchema), defaultValues, mode: 'onSubmit' });

  // Reset the form whenever a new target arrives.
  useEffect(() => {
    if (open) reset(defaultValues);
  }, [open, defaultValues, reset]);

  const [duplicate, setDuplicate] = useState<string | null>(null);
  const wordValue = watch('word');
  const levelValue = watch('cefrLevel');
  const letterValue = watch('letterKey');

  // Soft duplicate check (never blocks saving).
  useEffect(() => {
    if (!open || !profile) return;
    const text = wordValue.trim();
    if (!text) {
      setDuplicate(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const { findDuplicate } = await import('@/services/db');
        const dup = await findDuplicate({
          userId: profile.id,
          languageCode: wordForm?.languageCode ?? '',
          cefrLevel: getValues('cefrLevel'),
          letterKey: getValues('letterKey'),
          word: text,
          excludeId: wordForm?.word?.id,
        });
        setDuplicate(dup ? `“${dup.word}” is already saved under ${dup.cefrLevel} / ${dup.letterKey}. You can still save this one.` : null);
      } catch {
        setDuplicate(null);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [wordValue, levelValue, letterValue, open, profile, wordForm, getValues]);

  if (!open || !wordForm || !language) return null;

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (isEdit && wordForm.word) {
        await editWord(wordForm.word.id, {
          word: values.word,
          meaning: values.meaning,
          exampleSentence: values.exampleSentence,
          sentenceTranslation: values.sentenceTranslation,
          notes: values.notes,
          difficulty: values.difficulty,
          isFrequentlyForgotten: values.isFrequentlyForgotten,
          learningStatus: values.learningStatus,
          cefrLevel: values.cefrLevel,
          letterKey: values.letterKey,
        });
        toast('Changes saved');
      } else {
        await saveWord(values, {
          languageCode: wordForm.languageCode,
          level: values.cefrLevel,
          letterKey: values.letterKey,
        });
        toast('Word saved to today');
      }
      closeWordForm();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save — your entries are kept');
    }
  });

  const today = profile ? todayInTZ(profile.timeZone) : '';
  const editing = wordForm.word;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) closeWordForm(); }}>
      <DialogContent size="lg">
        <DialogHeader title={isEdit ? `Edit “${editing?.word}”` : 'Add a word'} onClose={closeWordForm} />
        <DialogBody>
          <form id="word-form" onSubmit={(e) => { void onSubmit(e); }} noValidate className="grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-x-4">
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="wf-word">
                <span>Word <span aria-hidden="true" className="text-danger-strong">*</span></span>
                <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">{language.name}</span>
              </Label>
              <Input id="wf-word" autoComplete="off" spellCheck={false} placeholder="e.g. der Apfel"
                aria-invalid={Boolean(errors.word)}
                {...register('word')} />
              {errors.word ? <p role="alert" className="text-[12.5px] text-danger-strong">{errors.word.message}</p> : null}
              {duplicate ? <p className="text-[12.5px] text-warning-strong">{duplicate}</p> : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wf-letter">Letter</Label>
              <Select id="wf-letter" {...register('letterKey')}>
                {language.alphabet.map((l) => (
                  <option key={l.key} value={l.key}>{l.display}</option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wf-level">CEFR level</Label>
              <Select id="wf-level" {...register('cefrLevel')}>
                {CEFR_IDS.map((lv) => <option key={lv} value={lv}>{lv}</option>)}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="wf-meaning">
                <span>Meaning <span aria-hidden="true" className="text-danger-strong">*</span></span>
                <span className="ml-auto rounded-full bg-surface2 px-2 py-0.5 text-[11px] font-semibold text-fg2">in {support.name}</span>
              </Label>
              <Textarea id="wf-meaning" rows={2} placeholder={support.code === 'bn' ? 'e.g. apple / আপেল' : `Meaning in ${support.name}`}
                aria-invalid={Boolean(errors.meaning)}
                {...register('meaning')} />
              {errors.meaning ? <p role="alert" className="text-[12.5px] text-danger-strong">{errors.meaning.message}</p> : null}
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="wf-example">
                <span>Example sentence</span>
                <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">{language.name}</span>
              </Label>
              <Textarea id="wf-example" rows={2} placeholder={`Sentence in ${language.name}`} {...register('exampleSentence')} />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="wf-translation">
                <span>Sentence translation</span>
                <span className="ml-auto rounded-full bg-surface2 px-2 py-0.5 text-[11px] font-semibold text-fg2">in {support.name}</span>
              </Label>
              <Textarea id="wf-translation" rows={2} placeholder="Meaning of the sentence" {...register('sentenceTranslation')} />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold">Difficulty</span>
              <SegmentedControl<Difficulty>
                name="difficulty"
                value={watch('difficulty')}
                onChange={(v) => setValue('difficulty', v, { shouldValidate: true })}
                options={[
                  { value: 'easy', label: 'Easy', hint: 'Comfortable with it' },
                  { value: 'medium', label: 'Medium', hint: 'Needs some practice' },
                  { value: 'hard', label: 'Hard', hint: 'Struggle to remember' },
                ]}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold">Revision</span>
              <label htmlFor="wf-forgotten" className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
                <input
                  id="wf-forgotten"
                  type="checkbox"
                  className="h-[18px] w-[18px] shrink-0 cursor-pointer accent-accent"
                  {...register('isFrequentlyForgotten')}
                  checked={watch('isFrequentlyForgotten') ?? false}
                  onChange={(e) => setValue('isFrequentlyForgotten', e.target.checked, { shouldValidate: false })}
                />
                <span className="text-[14px]">I often forget this word</span>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wf-status">Learning status</Label>
              <Select id="wf-status" {...register('learningStatus')}>
                <option value="not_learned">Not learned</option>
                <option value="learning">Learning</option>
                <option value="learned">Learned</option>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="wf-notes">Notes</Label>
              <Textarea id="wf-notes" rows={2} placeholder="Pronunciation hint, grammar note…" {...register('notes')} />
            </div>
          </form>

          <div className="mt-3.5 flex flex-wrap gap-2 border-t border-dashed border-line pt-3">
            {isEdit ? (
              <span className="rounded-full bg-surface2 px-3 py-1 text-[12px] text-fg2">
                Learning date {formatDateMedium(editing?.learningDate ?? today, profile?.preferredSupportLanguage ?? 'en')} — editing never moves a word to another day
              </span>
            ) : (
              <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-strong">
                Will be filed under today — {formatDateLong(today, profile?.preferredSupportLanguage ?? 'en')}
              </span>
            )}
          </div>
        </DialogBody>
        <DialogFooter className="justify-between">
          <div>
            {isEdit ? <DeleteWordButton wordId={wordForm.word?.id ?? ''} word={wordForm.word?.word ?? ''} onDone={closeWordForm} /> : null}
          </div>
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={closeWordForm}>Cancel</Button>
            <Button type="submit" form="word-form" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : isEdit ? 'Save changes' : 'Save word'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteWordButton({ wordId, word, onDone }: { wordId: string; word: string; onDone: () => void }) {
  const deleteWord = useAppStore((s) => s.deleteWord);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Button variant="ghostDanger" onClick={() => setConfirming(true)}>Delete word</Button>
      <ConfirmDialog
        open={confirming}
        title="Delete this word?"
        message={`“${word}” and its review history will be removed. This cannot be undone.`}
        confirmLabel="Delete word"
        onOpenChange={setConfirming}
        onConfirm={async () => {
          try {
            await deleteWord(wordId);
            toast('Word deleted');
            onDone();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not delete the word');
          }
        }}
      />
    </>
  );
}
