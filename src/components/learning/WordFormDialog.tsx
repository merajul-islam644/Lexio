import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { NotebookPen, Sparkles } from 'lucide-react';
import { getLanguage, getSupportLanguage } from '@/config/languages';
import { CEFR_IDS } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { DataError } from '@/services/db';
import { findExistingCapture, type ExistingCapture } from '@/lib/levels';
import { formatDateLong, formatDateMedium, todayInTZ } from '@/utils/dates';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, isAiConfigured, useAiConfigured } from '@/lib/ai';
import { cn } from '@/utils/cn';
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
  const addPoolWord = useAppStore((s) => s.addPoolWord);
  const openPlans = useUiStore((s) => s.openPlans);
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const words = useAppStore((s) => s.words);
  const poolWords = useAppStore((s) => s.pool);
  const open = Boolean(wordForm?.open);
  const language = getLanguage(wordForm?.languageCode ?? null);
  const isEdit = Boolean(wordForm?.word);
  const isPool = !isEdit && Boolean(wordForm?.pool);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');
  const { t, language: uiLanguage } = useLocalization();
  const aiOk = useAiConfigured();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiContentBusy, setAiContentBusy] = useState(false);
  const [aiMetaBusy, setAiMetaBusy] = useState(false);
  const [aiVariant, setAiVariant] = useState<string | null>(null);
  const [variantBusy, setVariantBusy] = useState(false);
  const variantCheckedRef = useRef('');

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
    if (open) {
      reset(defaultValues);
      variantCheckedRef.current = '';
      setAiVariant(null);
    }
  }, [open, defaultValues, reset]);

  const [existingHit, setExistingHit] = useState<ExistingCapture | null>(null);
  const wordValue = watch('word');
  const levelValue = watch('cefrLevel');
  const letterValue = watch('letterKey');

  // The one hard duplicate rule, checked live as the learner types: the same
  // normalized word must not exist twice across every level, letter and My
  // words. Editing never collides with the word itself. The AI variant
  // check below stays a yellow advisory — near-matches may be genuinely
  // different word forms, so a human decides those.
  useEffect(() => {
    if (!open) { setExistingHit(null); return; }
    const text = wordValue.trim();
    if (!text) { setExistingHit(null); return; }
    const timer = setTimeout(() => {
      const hit = findExistingCapture(text, wordForm?.languageCode ?? '', words, poolWords);
      const self = hit?.where === 'lesson' && hit.word.id === wordForm?.word?.id;
      setExistingHit(hit && !self ? hit : null);
    }, 350);
    return () => clearTimeout(timer);
  }, [wordValue, open, words, poolWords, wordForm]);

  // AI variant check — the exact match above cannot see “der Apfel” vs “Apfel”.
  useEffect(() => {
    if (!open || !aiOk || !language) { setAiVariant(null); return; }
    const text = wordValue.trim();
    const checkKey = `${text.toLowerCase()}|${getValues('cefrLevel')}|${getValues('letterKey')}`;
    if (text.length < 3 || checkKey === variantCheckedRef.current) return;
    const timer = setTimeout(async () => {
      variantCheckedRef.current = checkKey;
      setAiVariant(null);
      setVariantBusy(true);
      try {
        const candidates = words
          .filter((w) => w.languageCode === (wordForm?.languageCode ?? '')
            && w.cefrLevel === getValues('cefrLevel')
            && w.letterKey === getValues('letterKey')
            && w.id !== wordForm?.word?.id)
          .slice(0, 40);
        if (candidates.length === 0) return;
        const res = await chatJson(
          z.object({ variantOf: z.string().nullable() }),
          [
            { role: 'system', content: `You compare vocabulary entries for a ${language.name} learner. Be strict about what counts as a duplicate.` },
            { role: 'user', content: `Typed word: "${text}"\nExisting entries under the same level and letter:\n${candidates.map((w) => `- ${w.word} (${w.meaning})`).join('\n')}\n\nIs the typed word a duplicate or trivial variant of any entry — same word with or without its article, different capitalisation, or a spelling variant? Reply {"variantOf": "<entry word>"} or {"variantOf": null}.` },
          ],
          { maxTokens: 300, temperature: 0 },
        );
        if (res.variantOf) {
          setAiVariant(t('ai.variantOf', 'AI: looks like a variant of “{word}” — same word?', { word: res.variantOf }));
        }
      } catch { setAiVariant(null); } finally { setVariantBusy(false); }
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordValue, levelValue, letterValue, open, aiOk, language, words]);

  if (!open || !wordForm || !language) return null;

  /** AI fill, streamed as two parallel stages: content (meaning, example,
   *  translation) and meta (notes, level, letter, difficulty). Each stage
   *  fills its fields the moment it lands; the learner reviews before save. */
  const aiFill = async () => {
    const wordText = getValues('word').trim();
    if (!wordText) {
      toast.error(t('ai.needWord', 'Type the word first — AI drafts the rest around it.'));
      return;
    }
    setAiBusy(true);
    setAiContentBusy(true);
    setAiMetaBusy(true);
    const alphabet = language.alphabet.map((l) => l.key).join('');
    const contentJob = (async () => {
      try {
        const res = await chatJson(
          z.object({
            meaning: z.string().min(1),
            exampleSentence: z.string(),
            sentenceTranslation: z.string(),
          }),
          [
            { role: 'system', content: `You help a language learner capture vocabulary precisely. Target language: ${language.name}. Support language for meanings and translations: ${support.name}.` },
            { role: 'user', content: `Word: "${wordText}"\nProvide: meaning (concise, in ${support.name}); exampleSentence (a natural everyday sentence in ${language.name}); sentenceTranslation (that sentence in ${support.name}). JSON keys: meaning, exampleSentence, sentenceTranslation.` },
          ],
          { maxTokens: 1200, temperature: 0.3, timeoutMs: 90000 },
        );
        if (res.meaning.trim()) setValue('meaning', res.meaning.trim(), { shouldValidate: true });
        setValue('exampleSentence', res.exampleSentence.trim());
        setValue('sentenceTranslation', res.sentenceTranslation.trim());
        setAiContentBusy(false);
      } catch (e) {
        setAiContentBusy(false);
        throw e;
      }
    })();
    // Pool mode keeps placement in the AI lesson's hands — the meta stage
    // still drafts notes/level/letter for review, but only content is kept.
    const metaJob = (async () => {
      try {
        const res = await chatJson(
          z.object({
            notes: z.string(),
            cefrLevel: z.string(),
            letterKey: z.string(),
            difficulty: z.string(),
          }),
          [
            { role: 'system', content: `You help a language learner capture vocabulary precisely. Target language: ${language.name}. Support language for notes: ${support.name}.` },
            { role: 'user', content: `Word: "${wordText}"\nProvide: notes (one short grammar or pronunciation hint in ${support.name}); cefrLevel (A1|A2|B1|B2|C1|C2 — the typical vocabulary level of this word); letterKey (exactly one character — the word's first letter ignoring articles like der/die/das/a/an/le/la, from this alphabet: ${alphabet}); difficulty (easy|medium|hard for a typical learner). JSON keys: notes, cefrLevel, letterKey, difficulty.` },
          ],
          { maxTokens: 1200, temperature: 0.3, timeoutMs: 90000 },
        );
        setValue('notes', res.notes.trim());
        if (res.difficulty === 'easy' || res.difficulty === 'medium' || res.difficulty === 'hard') {
          setValue('difficulty', res.difficulty satisfies Difficulty);
        }
        if (CEFR_IDS.includes(res.cefrLevel as CefrLevel)) setValue('cefrLevel', res.cefrLevel as CefrLevel);
        const aiLetter = language.alphabet.find((l) => l.key.toLowerCase() === res.letterKey.trim().toLowerCase());
        if (aiLetter) {
          setValue('letterKey', aiLetter.key);
        } else {
          const first = (wordText.replace(/^[^\p{L}\p{N}]+/u, '')[0] ?? '').toUpperCase();
          const fallback = language.alphabet.find((l) => l.key.toUpperCase() === first);
          if (fallback) setValue('letterKey', fallback.key);
        }
        setAiMetaBusy(false);
      } catch (e) {
        setAiMetaBusy(false);
        throw e;
      }
    })();
    const results = await Promise.allSettled([contentJob, metaJob]);
    const failedAny = results.some((r) => r.status === 'rejected');
    const doneAny = results.some((r) => r.status === 'fulfilled');
    if (doneAny && !failedAny) toast(t('ai.filledToast', 'AI draft filled — review it, then save.'));
    else if (doneAny && failedAny) toast(t('ai.partialToast', 'Partly filled — the rest did not come through.'));
    else toast.error(`${t('ai.fillErr', 'AI assist failed')} — try again`);
    setAiBusy(false);
  };

  /** Location-aware duplicate message — one wording for the inline alert,
   *  the save-block and the submit backstop. */
  const dupText = (hit: ExistingCapture) => hit.where === 'lesson'
    ? t('wordform.dupLesson', '“{word}” is already in your vocabulary — {level} · letter {letter}. This word cannot be added twice.', { word: hit.word.word, level: hit.word.cefrLevel, letter: hit.word.letterKey })
    : t('wordform.dupPool', '“{word}” is already waiting in My words — a future lesson will place it. This word cannot be added twice.', { word: hit.word.word });
  const dupMessage = existingHit ? dupText(existingHit) : null;

  const onSubmit = handleSubmit(async (values) => {
    try {
      // Final backstop of the one-duplicate rule (the live check already
      // disables saving): no capture path — lesson page, My words, edit —
      // may file a word that exists anywhere, even by mistake.
      const dup = findExistingCapture(values.word, wordForm.languageCode, words, poolWords);
      const dupSelf = dup?.where === 'lesson' && dup.word.id === wordForm.word?.id;
      if (dup && !dupSelf) {
        toast.error(dupText(dup));
        return;
      }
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
        toast(t('wordform.savedToast', 'Changes saved'));
      } else if (isPool) {
        await addPoolWord({
          languageCode: wordForm.languageCode,
          word: values.word,
          meaning: values.meaning,
          exampleSentence: values.exampleSentence,
          sentenceTranslation: values.sentenceTranslation,
          source: 'user',
          cefrLevel: values.cefrLevel,
          letterKey: values.letterKey,
          difficulty: values.difficulty,
          notes: values.notes,
        });
        toast(t('mywords.addedToast', 'Added “{word}” to My words', { word: values.word }));
      } else {
        await saveWord(values, {
          languageCode: wordForm.languageCode,
          level: values.cefrLevel,
          letterKey: values.letterKey,
        });
        toast(t('wordform.savedTodayToast', 'Word saved to today'));
      }
      closeWordForm();
    } catch (err) {
      // The plan gate refused the save — the learner needs the Plans dialog,
      // not a failure toast (their typed entries are kept in the form).
      if (err instanceof DataError && err.planBlocked) {
        openPlans('trialEnded');
        return;
      }
      toast.error(err instanceof Error ? err.message : t('wordform.saveErr', 'Could not save — your entries are kept'));
    }
  });

  const today = profile ? todayInTZ(profile.timeZone) : '';
  const editing = wordForm.word;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) closeWordForm(); }}>
      <DialogContent size="lg">
        <DialogHeader title={isEdit ? t('wordform.titleEdit', 'Edit “{word}”', { word: editing?.word ?? '' }) : t('wordform.titleAdd', 'Add a word')} onClose={closeWordForm} />
        <DialogBody>
          {/* Reading-page origin: the destination must be clear before the
              learner types a single character — captures land in My words,
              never inside the lesson being read. */}
          {!isEdit && wordForm.origin === 'reading' ? (
            <div className="mb-3 flex items-start gap-2.5 rounded-btn border border-accent bg-accent-soft px-3.5 py-2.5">
              <NotebookPen className="mt-0.5 h-4 w-4 shrink-0 text-accent-strong" aria-hidden="true" />
              <p className="text-[13px] leading-relaxed text-accent-strong">
                {t('wordform.readingPoolNote', 'Words added from the reading page go to My words — they will not join today’s lesson. Your next generated lesson places them into letter pages.')}
              </p>
            </div>
          ) : null}
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={aiBusy}
              title={aiOk ? undefined : t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}
              onClick={() => {
                if (!aiOk) {
                  toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
                  return;
                }
                void aiFill();
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiBusy ? t('ai.thinking', 'Thinking…') : t('ai.fillAll', 'AI fill')}
            </Button>
            {aiBusy ? (
              <span className="flex items-center gap-1" aria-live="polite">
                <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold', aiContentBusy ? 'animate-pulse border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface2 text-success-strong')}>
                  {t('ai.stageContent', 'Meaning & example')}{aiContentBusy ? ' ⟳' : ' ✓'}
                </span>
                <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold', aiMetaBusy ? 'animate-pulse border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface2 text-success-strong')}>
                  {t('ai.stageMeta', 'Notes & level')}{aiMetaBusy ? ' ⟳' : ' ✓'}
                </span>
              </span>
            ) : !aiOk ? (
              <span className="text-[12px] text-fg3">{t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.')}</span>
            ) : (
              <span className="text-[12px] text-fg3">{t('ai.fillHint', 'Drafts meaning, example, translation, notes, level and letter — you review before saving.')}</span>
            )}
          </div>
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
              {dupMessage ? <p role="alert" className="text-[12.5px] text-danger-strong">{dupMessage}</p> : null}
              {variantBusy ? <p className="text-[12px] text-fg3" role="status">✨ {t('ai.variantChecking', 'Checking for variants…')}</p> : null}
              {aiVariant ? <p className="text-[12.5px] text-warning-strong">✨ {aiVariant}</p> : null}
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
                Learning date {formatDateMedium(editing?.learningDate ?? today, uiLanguage)} — editing never moves a word to another day
              </span>
            ) : isPool ? (
              <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-strong">
                {t('mywords.saveNote', 'Will be added to My words — your next lesson places it into a letter page.')}
              </span>
            ) : (
              <span className="rounded-full bg-accent-soft px-3 py-1 text-[12px] font-semibold text-accent-strong">
                Will be filed under today — {formatDateLong(today, uiLanguage)}
              </span>
            )}
          </div>
        </DialogBody>
        <DialogFooter className="justify-between">
          <div>
            {isEdit ? <DeleteWordButton wordId={wordForm.word?.id ?? ''} word={wordForm.word?.word ?? ''} onDone={closeWordForm} /> : null}
          </div>
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={closeWordForm}>{t('common.cancel', 'Cancel')}</Button>
            <Button type="submit" form="word-form" disabled={isSubmitting || Boolean(dupMessage)}>
              {isSubmitting ? t('common.saving', 'Saving…') : isEdit ? t('common.saveChanges', 'Save changes') : t('common.saveWord', 'Save word')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteWordButton({ wordId, word, onDone }: { wordId: string; word: string; onDone: () => void }) {
  const deleteWord = useAppStore((s) => s.deleteWord);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t } = useLocalization();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Button variant="ghostDanger" onClick={() => setConfirming(true)}>{t('letter.deleteWord', 'Delete word')}</Button>
      <ConfirmDialog
        open={confirming}
        title={t('wordform.deleteTitle', 'Delete this word?')}
        message={t('wordform.deleteMessage', '“{word}” and its review history will be removed. This cannot be undone.', { word })}
        confirmLabel={t('letter.deleteWord', 'Delete word')}
        onOpenChange={setConfirming}
        onConfirm={async () => {
          try {
            await deleteWord(wordId);
            toast(t('wordform.deletedToast', 'Word deleted'));
            onDone();
          } catch (err) {
            if (err instanceof DataError && err.planBlocked) {
              openPlans('trialEnded');
              return;
            }
            toast.error(err instanceof Error ? err.message : t('wordform.deleteErr', 'Could not delete the word'));
          }
        }}
      />
    </>
  );
}
