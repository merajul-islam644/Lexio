/** AI batch word generation — three entry modes in one dialog:
 *  paste (extract words from a text), suggest (letter/level cold-start),
 *  topic (a themed pack for a level). One gateway call drafts the
 *  candidates; the learner ticks what they want and saves — AI suggests,
 *  human saves. */
import { useState } from 'react';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import { z } from 'zod';
import { getLanguage, getSupportLanguage, isCefrLevel } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { useEntitlements } from '@/hooks/useEntitlements';
import { findExistingCapture } from '@/lib/levels';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { chatJson, useAiConfigured } from '@/lib/ai';
import type { CefrLevel } from '@/types';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { cn } from '@/utils/cn';

/** Quick-pick topics for the topic-pack mode — one tap instead of typing. */
const TOPIC_SUGGESTIONS = [
  { id: 'travel', label: 'Travel' },
  { id: 'food', label: 'Food & drinks' },
  { id: 'family', label: 'Family' },
  { id: 'work', label: 'Work & office' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'weather', label: 'Weather' },
  { id: 'health', label: 'Health' },
  { id: 'home', label: 'Home' },
];

export interface AiWordImportProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  languageCode: string;
  level?: CefrLevel | null;
  letter?: string | null;
  mode: 'paste' | 'suggest' | 'topic';
  /** Pool mode: selections land in "My words" instead of a letter page — the lesson decides placement later. */
  pool?: boolean;
  onAdded?: () => void;
}

interface Candidate {
  word: string;
  meaning: string;
  exampleSentence: string;
  sentenceTranslation: string;
  level: CefrLevel;
  letter: string;
  saved?: boolean;
  /** Where the word already lives, when saved — "A1 · A" or "My words". */
  savedWhere?: string;
}

export function AiWordImport({ open, onOpenChange, languageCode, level = null, letter = null, mode: initialMode, pool = false, onAdded }: AiWordImportProps) {
  const profile = useAppStore((s) => s.profile);
  const words = useAppStore((s) => s.words);
  const saveWord = useAppStore((s) => s.saveWord);
  const addPoolWord = useAppStore((s) => s.addPoolWord);
  const poolWords = useAppStore((s) => s.pool);
  const aiOk = useAiConfigured();
  const ent = useEntitlements();
  const openPlans = useUiStore((s) => s.openPlans);
  const language = getLanguage(languageCode);
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');
  const { t } = useLocalization();

  const [mode, setMode] = useState(initialMode);
  const [source, setSource] = useState('');
  const [topic, setTopic] = useState('');
  const [items, setItems] = useState<Candidate[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const selCount = checked.size;
  const canSave = selCount > 0 && !saving;

  const close = () => {
    onOpenChange(false);
    setItems([]);
    setChecked(new Set());
    setErr('');
    setSource('');
    setTopic('');
    setMode(initialMode);
  };

  const generate = async () => {
    if (!language) return;
    // Drafting is free-form AI spend — a lapsed trial opens Plans instead.
    if (!ent.canCapture) { openPlans('trialEnded'); return; }
    setErr('');
    setItems([]);
    setChecked(new Set<string>());
    setBusy(true);
    try {
      const alphabet = language.alphabet.map((l) => l.key).join('');
      const system = `You assemble vocabulary for a ${language.name} learner collecting words under CEFR levels (A1–C2) and alphabet letters. Support language for meanings and translations: ${support.name}.`;
      const schema = z.array(z.object({
        word: z.string().min(1),
        meaning: z.string().min(1),
        exampleSentence: z.string(),
        sentenceTranslation: z.string(),
        level: z.string(),
        letter: z.string(),
      }));
      const clamp = (raw: z.infer<typeof schema>) => {
        const seen = new Set<string>();
        const clamped: Candidate[] = [];
        for (const r of raw) {
          const word = r.word.trim();
          const meaning = r.meaning.trim();
          if (!word || !meaning) continue;
          const key = word.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          const aiLetter = language.alphabet.find((l) => l.key.toLowerCase() === r.letter.trim().toLowerCase());
          let letterKey = aiLetter?.key ?? '';
          if (!letterKey) {
            const first = (word.replace(/^[^\p{L}\p{N}]+/u, '')[0] ?? '').toUpperCase();
            letterKey = language.alphabet.find((l) => l.key.toUpperCase() === first)?.key ?? '';
          }
          if (!letterKey) continue;
          clamped.push({
            word,
            meaning,
            exampleSentence: r.exampleSentence.trim(),
            sentenceTranslation: r.sentenceTranslation.trim(),
            level: isCefrLevel(r.level) ? r.level : (level ?? 'A1'),
            letter: letterKey,
          });
          if (clamped.length >= 20) break;
        }
        return clamped;
      };
      /** Streams: each wave's candidates are appended to the visible list
       *  the moment the wave lands (word-keyed checks survive appends). */
      const appendWave = (cands: Candidate[]) => {
        if (cands.length === 0) return;
        setItems((prev) => {
          const known = new Set(prev.map((p) => p.word.toLowerCase()));
          const add = cands.filter((c) => !known.has(c.word.toLowerCase()));
          return [...prev, ...add];
        });
        setChecked((prev) => {
          const next = new Set(prev);
          cands.forEach((c) => next.add(c.word.toLowerCase()));
          return next;
        });
      };
      const seen = new Set<string>();
      const allClamped: Candidate[] = [];
      const runWave = async (user: string) => {
        const raw = await chatJson(schema, [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ], { maxTokens: 2000, temperature: 0.5, timeoutMs: 90000 });
        const cands = clamp(raw).filter((c) => !seen.has(c.word.toLowerCase()));
        cands.forEach((c) => seen.add(c.word.toLowerCase()));
        allClamped.push(...cands);
        appendWave(cands);
        return cands.length;
      };
      if (mode === 'paste') {
        if (!source.trim()) {
          setErr(t('ai.batchNeedText', 'Paste a text first (a paragraph is plenty).'));
          return;
        }
        await runWave(`Text:\n"""\n${source.trim().slice(0, 4000)}\n"""\nExtract 5–15 vocabulary words from this text that a learner would want to save. For each: word (exactly as it appears in the text), meaning (in ${support.name}), exampleSentence (a different natural sentence in ${language.name}, not from the text), sentenceTranslation (of your example sentence, in ${support.name}), level (A1|A2|B1|B2|C1|C2 — typical level of the word), letter (exactly one character — first letter ignoring articles der/die/das/a/an/le/la, from this alphabet: ${alphabet}). JSON array of objects with keys word, meaning, exampleSentence, sentenceTranslation, level, letter.`);
      } else if (mode === 'suggest') {
        const lvl = level ?? 'A1';
        const let_ = letter ?? '';
        const first = await runWave(`Suggest 5 useful, common ${language.name} words for the alphabet letter "${let_}" at CEFR level ${lvl}. Real everyday vocabulary a learner at ${lvl} should know. For each: word, meaning (in ${support.name}), exampleSentence (natural sentence in ${language.name}), sentenceTranslation (in ${support.name}), level ("${lvl}"), letter ("${let_}"). JSON array of objects with keys word, meaning, exampleSentence, sentenceTranslation, level, letter.`);
        if (first > 0) {
          await runWave(`Suggest 5 MORE useful, common ${language.name} words for the alphabet letter "${let_}" at CEFR level ${lvl} — completely different from these already suggested: ${allClamped.map((c) => c.word).join(', ')}. For each: word, meaning (in ${support.name}), exampleSentence (natural sentence in ${language.name}), sentenceTranslation (in ${support.name}), level ("${lvl}"), letter ("${let_}"). JSON array of objects with keys word, meaning, exampleSentence, sentenceTranslation, level, letter.`);
        }
      } else {
        const tpc = topic.trim();
        if (!tpc) {
          setErr(t('ai.batchNeedTopic', 'Type a topic first — e.g. travel, kitchen, job interview.'));
          return;
        }
        const first = await runWave(`Build a themed vocabulary pack: 6 useful ${language.name} words about "${tpc}" at CEFR level ${level ?? 'A1'}. For each: word, meaning (in ${support.name}), exampleSentence (natural sentence in ${language.name}), sentenceTranslation (in ${support.name}), level ("${level ?? 'A1'}"), letter (one character — first letter ignoring articles, from this alphabet: ${alphabet}). JSON array of objects with keys word, meaning, exampleSentence, sentenceTranslation, level, letter.`);
        await runWave(`Build a themed vocabulary pack about "${tpc}" at CEFR level ${level ?? 'A1'} — 6 MORE useful ${language.name} words, completely different from these already suggested: ${allClamped.map((c) => c.word).join(', ')}. For each: word, meaning (in ${support.name}), exampleSentence (natural sentence in ${language.name}), sentenceTranslation (in ${support.name}), level ("${level ?? 'A1'}"), letter (one character — first letter ignoring articles, from this alphabet: ${alphabet}). JSON array of objects with keys word, meaning, exampleSentence, sentenceTranslation, level, letter.`);
      }
      if (allClamped.length === 0) {
        setErr(t('ai.batchEmpty', 'The AI found nothing usable — try a different text or topic.'));
        return;
      }
      // Mark anything that already exists — in the vocabulary (ANY level or
      // letter) or waiting in My words — so it cannot be saved twice. One
      // shared predicate with the word form and the lesson builder; the row
      // chip then says where the word already lives.
      for (const c of allClamped) {
        const hit = findExistingCapture(c.word, languageCode, words, poolWords);
        if (hit) {
          c.saved = true;
          c.savedWhere = hit.where === 'lesson'
            ? `${hit.word.cefrLevel} · ${hit.word.letterKey}`
            : t('mywords.title', 'My words');
        }
      }
      {
        // Exact match cannot see article/capitalisation variants ("Apfel" vs
        // "der Apfel") — one AI pass marks those too. Best-effort.
        const openCandidates = allClamped.filter((c) => !c.saved);
        const existingList = words.filter((w) => w.languageCode === languageCode).slice(0, 80);
        if (aiOk && profile && openCandidates.length > 0 && existingList.length > 0) {
          try {
            const res = await chatJson(
              z.object({ variants: z.array(z.string()) }),
              [
                { role: 'system', content: `You spot duplicate vocabulary for a ${language.name} learner. Strict: the same word with or without its article, different capitalisation, or a spelling variant counts; genuinely different words never do.` },
                { role: 'user', content: `Candidates: ${openCandidates.map((c) => c.word).join(', ')}\nExisting entries: ${existingList.map((w) => w.word).join(', ')}\n\nWhich candidates are duplicates or trivial variants of existing entries? Reply {"variants": ["<candidate>", …]} listing only candidate words; empty array when none.` },
              ],
              { maxTokens: 400, temperature: 0 },
            );
            for (const v of res.variants) {
              const hit = allClamped.find((c) => !c.saved && c.word.toLowerCase() === v.trim().toLowerCase());
              if (hit) hit.saved = true;
            }
          } catch { /* marking is best-effort; the matcher already ran */ }
        }
      }
      setItems([...allClamped]); // refresh rows with the saved-flags from marking
      const fresh = allClamped.filter((c) => !c.saved);
      setChecked((prev) => new Set([...prev].filter((k) => fresh.some((c) => c.word.toLowerCase() === k))));
      if (allClamped.length > 0 && fresh.length === 0) {
        setErr(t('ai.batchAllSaved', 'Every suggestion is already in your vocabulary.'));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI request failed');
    } finally {
      setBusy(false);
    }
  };

  const addSelected = async () => {
    if (!language || selCount === 0) return;
    if (!ent.canCapture) { openPlans('trialEnded'); return; }
    setSaving(true);
    setErr('');
    let ok = 0;
    try {
      for (const it of items) {
        if (!checked.has(it.word.toLowerCase()) || it.saved) continue;
        // Never re-file a word that landed while the dialog was open — the
        // same one-duplicate rule, enforced again at save time.
        if (findExistingCapture(it.word, languageCode, words, poolWords)) continue;
        try {
          if (pool) {
            // Pool mode: into "My words" — the next lesson places them.
            await addPoolWord({
              languageCode,
              word: it.word,
              meaning: it.meaning,
              exampleSentence: it.exampleSentence,
              sentenceTranslation: it.sentenceTranslation,
              source: 'ai',
              cefrLevel: it.level,
              letterKey: it.letter,
              difficulty: 'medium',
            });
          } else {
            await saveWord({
              word: it.word,
              meaning: it.meaning,
              exampleSentence: it.exampleSentence,
              sentenceTranslation: it.sentenceTranslation,
              notes: '',
              difficulty: 'medium',
              isFrequentlyForgotten: false,
              learningStatus: 'not_learned',
              cefrLevel: it.level,
              letterKey: it.letter,
            }, {
              languageCode,
              level: it.level,
              letterKey: it.letter,
            }, 'ai');
          }
          ok += 1;
        } catch { /* count the failures, keep going */ }
      }
      toast(pool
        ? t('mywords.poolDoneToast', 'Added {n} words to My words', { n: ok })
        : t('ai.batchDoneToast', 'Added {n} words — filed under today.', { n: ok }));
      if (ok > 0) onAdded?.();
      close();
    } finally {
      setSaving(false);
    }
  };

  if (!language) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent size="lg">
        <DialogHeader title={t('ai.batchTitle', 'AI words')} onClose={close} />
        <DialogBody>
          <div className="mb-3 flex flex-wrap gap-1">
            {(pool ? (['paste', 'topic'] as const) : (['suggest', 'paste', 'topic'] as const)).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setMode(m); setErr(''); setItems([]); }}
                className={cn(
                  'rounded-btn px-3 py-1.5 text-[13px] font-semibold transition-colors',
                  mode === m ? 'bg-accent-soft text-accent-strong' : 'text-fg2 hover:bg-surface2',
                )}
              >
                {m === 'suggest'
                  ? t('ai.batchSuggest', 'Suggest')
                  : m === 'paste'
                    ? t('ai.batchPaste', 'Paste text')
                    : t('ai.batchTopic', 'Topic pack')}
              </button>
            ))}
          </div>

          {mode === 'paste' ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="aiw-paste">{t('ai.batchPasteLabel', 'Paste a text — the AI pulls out the words worth saving')}</Label>
              <Textarea id="aiw-paste" rows={5} value={source} onChange={(e) => setSource(e.target.value)} placeholder={t('ai.batchPastePlaceholder', 'Paste any paragraph…')} />
            </div>
          ) : mode === 'topic' ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="aiw-topic">{t('ai.batchTopicLabel', 'Topic for a {level} pack', { level: level ?? 'A1' })}</Label>
              <Input id="aiw-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('ai.batchTopicPlaceholder', 'e.g. travel, kitchen, job interview')} />
              <div className="mt-0.5 flex flex-wrap gap-1.5">
                {TOPIC_SUGGESTIONS.map(({ id, label }) => {
                  const chipLabel = t(`ai.topic.${id}`, label);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTopic(chipLabel)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[12.5px] font-semibold transition-colors',
                        topic === chipLabel || topic === label
                          ? 'border-accent bg-accent-soft text-accent-strong'
                          : 'border-line text-fg2 hover:border-line2 hover:bg-surface2 hover:text-fg',
                      )}
                    >
                      {chipLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-[13.5px] text-fg2">
              {t('ai.batchSuggestLabel', 'Fresh {level} words under letter “{letter}”.', { level: level ?? 'A1', letter: letter ?? '' })}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Button size="sm" disabled={busy} onClick={() => void generate()}>
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? t('ai.thinking', 'Thinking…') : t('ai.batchGen', 'Generate')}
            </Button>
            {items.length > 0 ? (
              <>
                <button
                  type="button"
                  className="rounded-btn px-2 py-1 text-[12.5px] font-semibold text-fg2 hover:bg-surface2"
                  onClick={() => setChecked(new Set(items.filter((c) => !c.saved).map((c) => c.word.toLowerCase())))}
                >
                  {t('ai.batchSelectAll', 'Select all')}
                </button>
                <button
                  type="button"
                  className="rounded-btn px-2 py-1 text-[12.5px] font-semibold text-fg2 hover:bg-surface2"
                  onClick={() => setChecked(new Set())}
                >
                  {t('ai.batchClear', 'Clear')}
                </button>
                <span className="text-[12.5px] text-fg2">
                  {t('ai.batchSelectedCount', '{n} selected', { n: selCount })}
                </span>
              </>
            ) : null}
          </div>

          {err ? <p role="alert" className="mt-2.5 text-[13px] text-danger-strong">{err}</p> : null}

          {items.length > 0 ? (
            <div className="mt-3 flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
              {items.map((it, i) => (
                <label key={`${it.word}-${i}`} className={cn('flex items-start gap-2.5 px-3 py-2.5', it.saved ? 'opacity-55' : 'cursor-pointer hover:bg-surface2')}>
                  <input
                    type="checkbox"
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer accent-accent disabled:cursor-not-allowed"
                    disabled={it.saved}
                    checked={checked.has(it.word.toLowerCase())}
                    onChange={(e) => {
                      const next = new Set(checked);
                      const k = it.word.toLowerCase();
                      if (e.target.checked) next.add(k); else next.delete(k);
                      setChecked(next);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 wrap-break-word text-[14.5px] font-bold" lang={language.code}>{it.word}</span>
                      {it.saved ? (
                        <span className="rounded-full bg-surface2 px-2 py-px text-[10.5px] font-semibold text-fg2">{it.savedWhere ?? t('ai.batchSaved', 'Already saved')}</span>
                      ) : null}
                    </span>
                    <span className="block text-[13px] text-fg2">{it.meaning}</span>
                    {it.exampleSentence ? (
                      <span className="mt-0.5 block text-[12px] italic text-fg3" lang={language.code}>“{it.exampleSentence}”</span>
                    ) : null}
                    <span className="mt-0.5 block text-[11.5px] text-fg3">
                      {t('ai.batchLevelLetter', '{level} · letter {letter}', { level: it.level, letter: it.letter })}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter className="justify-between">
          <span className="text-[12.5px] text-fg2">{t('ai.batchFootnote', 'Everything is drafted by AI — you pick what gets saved.')}</span>
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={close}>{t('action.cancel', 'Cancel')}</Button>
            <Button disabled={!canSave} onClick={() => void addSelected()}>
              {saving ? t('words.saving', 'Saving…') : t('ai.batchAdd', 'Add {n} words', { n: selCount })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
