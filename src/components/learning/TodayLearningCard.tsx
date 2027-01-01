/**
 * The "Today's learning" card — the daily lesson surface, scoped to ONE
 * CEFR level. Overview mounts it for the working lesson level; every level
 * page (A1–C2) mounts it for its own level, so each page shows and builds
 * its own day: today's words at that level, the daily-goal progress, the
 * live lesson-builder strip and the level-scoped actions.
 *
 * The builder follows the same rules on every surface — plan gate first,
 * the last-lesson gate for THIS level (each level's pass is remembered
 * separately), My-words placement before generation, per-letter AI workers
 * with live status chips — and the run state lives in shared refs
 * (lib/lessonRun) so a run started on one page stays cancellable and
 * visible from another. A level whose target is met, or that the CEFR
 * ladder still locks, never generates: manual adds stay open everywhere,
 * generated lessons follow the ladder (lib/levels).
 */
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { BookOpen, BookOpenText, Lock, Sparkles } from 'lucide-react';
import { z } from 'zod';
import { getSupportLanguage } from '@/config/languages';
import { blockerHint, blockerStory, computeLevelAccess, normalizeWordKey } from '@/lib/levels';
import { lessonRunRefs, type LessonLetterStatus } from '@/lib/lessonRun';
import { AiGatewayError, chatJson, useAiConfigured, type ChatMessage } from '@/lib/ai';
import { formatDateLong, todayInTZ } from '@/utils/dates';
import { fmt } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, EmptyState, Progress } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { AnalyticsStrip } from '@/components/common/AnalyticsStrip';
import { LessonCompleteCartoon, LessonFirstCartoon } from '@/components/common/ModalCartoons';
import { DayReading } from '@/components/learning/DayReading';
import { LessonGateModal, buildGateQuiz, type GateQuestion } from '@/components/learning/LessonGateModal';
import { useEntitlements } from '@/hooks/useEntitlements';
import { cn } from '@/utils/cn';
import type { CefrLevel, LanguageCatalogEntry, LearningWord } from '@/types';

export interface TodayLearningCardProps {
  language: LanguageCatalogEntry;
  /** The CEFR level this card owns — every count, button and generated word stays inside it. */
  level: CefrLevel;
  /** The owning surface has nothing saved yet (Overview: the workspace; a level page: this level) — shows the first-words empty state. */
  empty?: boolean;
  className?: string;
}

export function TodayLearningCard({ language, level, empty = false, className }: TodayLearningCardProps) {
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const words = useAppStore((s) => s.words);
  const reviews = useAppStore((s) => s.reviews);
  const activity = useAppStore((s) => s.activity);
  const pool = useAppStore((s) => s.pool);
  const saveWord = useAppStore((s) => s.saveWord);
  const removePoolWord = useAppStore((s) => s.removePoolWord);
  const refreshActivity = useAppStore((s) => s.refreshActivity);
  const lessonRun = useAppStore((s) => s.lessonRun);
  const setLessonRun = useAppStore((s) => s.setLessonRun);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t, language: uiLanguage } = useLocalization();
  const aiOk = useAiConfigured();
  const ent = useEntitlements();

  const [gate, setGate] = useState<null | { variant: 'incomplete'; words: LearningWord[] } | { variant: 'quiz'; questions: GateQuestion[] }>(null);
  const [reading, setReading] = useState(false);
  const [readLockedOpen, setReadLockedOpen] = useState(false);
  const [celebrateOpen, setCelebrateOpen] = useState(false);

  const making = lessonRun.making;
  const lessonStatus = lessonRun.statuses;
  const poolNote = lessonRun.note;
  // The run outcome belongs to the language+level that produced it — a
  // German run's chips must never dress a fresh French page, and a dry
  // letter proven in one language must never satisfy another's goal. The
  // LIVE run itself stays global (visible and cancellable from any page by
  // design); only its rendered outcome is scoped here.
  const runIsMine = lessonRun.lang === language.code && lessonRun.level === level;

  const today = profile ? todayInTZ(profile.timeZone) : '';
  const support = getSupportLanguage(profile?.preferredSupportLanguage ?? 'en');

  const access = useMemo(
    () => computeLevelAccess(words, language.code, settings.levelTargets),
    [words, language.code, settings.levelTargets],
  );
  const locked = access.locked[level];
  const blocker = access.blockerFor(level);
  const target = settings.levelTargets[level] ?? 0;

  const mine = useMemo(
    () => words.filter((w) => w.languageCode === language.code),
    [words, language.code],
  );
  const levelWords = useMemo(
    () => mine.filter((w) => w.cefrLevel === level),
    [mine, level],
  );

  if (!profile || !today) return null;

  // Everything below is scoped to this card's level: today's words here,
  // the per-letter counts here, the target remaining here.
  const todayWords = levelWords.filter((w) => w.learningDate === today);
  const remainingAtLevel = target > 0 ? Math.max(0, target - levelWords.length) : 0;
  // A met level target means the ladder has moved on — generation belongs
  // to the next level now (the chip already shows the check mark).
  const targetMet = target > 0 && levelWords.length >= target;

  // Reading practice is strictly TODAY'S words at THIS level: a lesson made
  // yesterday never masquerades as "today". Before today's lesson exists the
  // button stays locked and clicking it tells the learner to build the
  // lesson first; it unlocks while a lesson is being built (words stream
  // into the reader live) and once today has AI-added words (activity proof).
  const readingIds = new Set(todayWords.map((w) => w.id));
  const readingTexts = new Set(todayWords.map((w) => w.word));
  // Entries logged before the read-back fix carry wordId: "" — fall back to
  // the word text + today's date for those.
  const lessonMade = activity.some((a) => {
    if (a.type !== 'word_added_ai') return false;
    if (a.wordId && readingIds.has(a.wordId)) return true;
    return a.at.slice(0, 10) === today && readingTexts.has(a.detail);
  });
  const readReady = making || (todayWords.length > 0 && lessonMade);
  const readTodayBtn = (
    <Button
      variant="soft"
      className={making ? 'max-md:order-2' : undefined}
      title={readReady
        ? undefined
        : t('read.lockedTitle', 'Make today’s lesson first')}
      onClick={() => {
        if (readReady) {
          ensureReaderBatch(today, todayWords);
          setReading(true);
          return;
        }
        setReadLockedOpen(true);
      }}
    >
      {readReady ? <BookOpenText className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      {t('read.button', 'Read today’s words')}
    </Button>
  );

  /** Stop claiming new letters; in-flight ones finish (their words stay). */
  const cancelLesson = () => {
    lessonRunRefs.cancel.current = true;
    toast(t('overview.cancellingLesson', 'Stopping — words already created will stay.'));
  };

  /** "Make my lesson": every letter page of the alphabet gets the Settings
   *  "Words per day" count of fresh words, filed under today's date row, at
   *  THIS card's level. Letters fill through small ≤3-word gateway asks
   *  (the AI is told the exact letter), three workers in parallel, with
   *  live per-letter progress. An ask that comes back empty proves the
   *  letter dry — no word in this language starts with it — and today's
   *  run remembers that, so no language's dead letter ever dead-ends the
   *  build. Once every letter page is full or proven dry for today the
   *  button becomes "Today's lesson created" — nothing left to build. */
  const makeMyLesson = async () => {
    if (locked || targetMet) return;
    // The plan gate runs before anything else — an expired trial opens the
    // Plans dialog (the gate there explains itself), it never reaches AI.
    if (!ent.canUseAi) {
      openPlans('trialEnded');
      return;
    }
    if (!aiOk) {
      toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'));
      return;
    }
    // Gate: the PREVIOUS lesson must be finished before a new one builds —
    // whenever it was made (yesterday's, or one built earlier today). Its
    // unlearned words get marked learned first; once they are all learned,
    // the quick check stands between the learner and the build (once per
    // lesson-date, per session). Several lessons in one day are possible:
    // each build unlocks when the lesson before it is completed.
    // A failed-letter retry skips the completion gate: the missing words
    // belong to the CURRENT lesson (completing it), not a new one — the
    // delivered words stay unlearned homework for after the retry.
    const retryingFailedRun = runIsMine && levelWords.length > 0
      && Object.values(lessonStatus).includes('failed');
    if (gateWords.length > 0 && !retryingFailedRun) {
      ensureReaderBatch(lastLessonDate, gateLesson);
      setGate({ variant: 'incomplete', words: gateWords });
      return;
    }
    const quizWords = gateLesson.filter((w) => w.learningStatus === 'learned');
    // The last run for this language+level ended with failed letters: its
    // delivery was broken, so the quick check steps aside for this retry —
    // the learner is completing a broken lesson, not proving mastery of a
    // finished one. Learning the delivered words (the incomplete gate
    // above) stays required. The check returns for the next properly
    // delivered lesson — a clean run overwrites these statuses.
    if (quizWords.length > 0 && !retryingFailedRun && lessonRunRefs.gatePassed.current[level] !== lastLessonDate) {
      setGate({ variant: 'quiz', questions: buildGateQuiz(quizWords, quizWords) });
      return;
    }
    const goal = settings.dailyGoal;
    setLessonRun({ note: null });
    // Two budget modes: a fresh lesson starts from zero (the gate above
    // proves nothing of today is unfinished work); a RETRY of a run that
    // ended with failed letters budgets ONLY those letters, counting the
    // words they already hold (all learned, gate-proven) so "Try again"
    // fills their exact shortfall instead of rebuilding the alphabet —
    // the successful letters are never re-asked.
    const retryLetters = retryingFailedRun
      ? new Set(Object.entries(lessonStatus).filter(([, st]) => st === 'failed').map(([letter]) => letter))
      : null;
    const todayCount = new Map<string, number>();
    if (retryLetters) {
      for (const w of todayWords) {
        if (retryLetters.has(w.letterKey)) todayCount.set(w.letterKey, (todayCount.get(w.letterKey) ?? 0) + 1);
      }
    }
    // My words feed the lesson letter by letter: when the worker reaches a
    // letter it first checks the pool for level+letter-matched captures and
    // pulls them up to the target — the placement ask also fills missing
    // meanings and examples; leftovers (AI-rejected) stay in the pool. The
    // AI then generates whatever the pool couldn't cover, for that letter.
    const poolWordsAll = pool.filter((p) => p.languageCode === language.code);
    // The capture-time level hint is a HARD filter here, not the model's
    // judgment: an entry captured for another level waits for THAT level's
    // lesson run and this card never files it — even if the AI would accept
    // it. Whatever is placed still lands at this card's level.
    const poolWords = poolWordsAll.filter((p) => p.cefrLevel === level);
    // The one-duplicate rule for the whole lesson run: every normalized word
    // already living in the vocabulary or waiting in My words. Both sets are
    // maintained as saves land, so no phase (pool placement or letter
    // workers) can file the same word twice — across every level and letter.
    const vocabKeys = new Set(mine.map((w) => normalizeWordKey(w.word)));
    // poolKeys is LEVEL-SCOPED (this level's pool words only): it blocks
    // the letter worker from minting a word that is already waiting for
    // THIS level's placement. Cross-level pool twins must NOT block — a
    // Café captured at A2 sat in the pool while the A1 lesson was denied
    // the word "Café" for letter C (live-proven: C settled at 2/3 because
    // its third word's twin waited at another level).
    const poolKeys = new Set(poolWords.map((p) => normalizeWordKey(p.word)));
    let poolAdded = 0;
    // The pool no longer places upfront: each letter, at its own turn in
    // the worker below, checks My words for level+letter-matched words and
    // pulls them up to the target before the AI generates the shortfall —
    // exactly the capture contract, letter by letter.
    // Letters the AI already proved dry TODAY — it honestly answered []
    // because no word in this language starts with them — are carried, not
    // re-asked: they stay out of the plan and re-seed as 'empty' in the
    // fresh strip, so a rerun neither burns a gateway call on a letter that
    // has nothing to give nor loses its "–" when the statuses reset. This
    // is per-language by construction (the model decides), never a
    // hardcoded letter list. The carry only lives for the run's own
    // language+level, and only while this level still holds words — a wiped
    // workspace has no today-run left to carry from, so a fresh build
    // re-asks every letter. Failed letters are NOT carried — they deserve
    // their retry.
    const dryLetters = lessonRun.day === today && runIsMine && levelWords.length > 0
      ? new Set(Object.entries(lessonStatus).filter(([, st]) => st === 'empty').map(([letter]) => letter))
      : new Set<string>();
    const plan = language.alphabet
      .map((l) => ({ letter: l.key, need: Math.max(0, goal - (todayCount.get(l.key) ?? 0)) }))
      .filter((p) => p.need > 0 && !dryLetters.has(p.letter) && (!retryLetters || retryLetters.has(p.letter)));
    if (plan.length === 0) {
      setLessonRun({ making: false });
      setLessonRun({ note: null });
      if (poolAdded > 0) {
        toast.success(t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: poolAdded, level }));
      } else {
        toast(t('overview.lessonComplete', 'Today’s lesson is already complete'));
      }
      return;
    }
    setLessonRun({ making: true });
    lessonRunRefs.cancel.current = false;
    // Try again keeps the strip EXACTLY as it looked during lesson
    // creation: finished letters keep their ✓, carried dry letters keep
    // their "–", and only the letters being worked flip to queued — the
    // merge updates the map, it never rebuilds it.
    lessonRunRefs.statuses.current = {
      ...lessonStatus,
      ...Object.fromEntries(plan.map((p) => [p.letter, 'queued' as const])),
      ...Object.fromEntries([...dryLetters].map((l) => [l, 'empty' as const])),
    };
    setLessonRun({ day: today, statuses: lessonRunRefs.statuses.current, lang: language.code, level });
    // The My words chip stays visible for the whole run (like the letter
    // chips) and its count climbs as letters pull their pool words.
    if (poolWords.length > 0) setLessonRun({ note: t('mywords.poolWorking', 'My words…') });
    toast.info(t('overview.lessonStarted', 'Building today’s {level} lesson for {n} letter pages — a few minutes…', { n: plan.length, level }));
    const lessonSchema = z.array(z.object({
      word: z.string().min(1),
      meaning: z.string().min(1),
      exampleSentence: z.string(),
      sentenceTranslation: z.string(),
    }));
    let added = 0;
    let failed = 0;
    let emptyLetters = 0;
    const setLetterStatus = (letter: string, st: LessonLetterStatus) => {
      lessonRunRefs.statuses.current = { ...lessonRunRefs.statuses.current, [letter]: st };
      setLessonRun({ statuses: lessonRunRefs.statuses.current });
    };
    // The schema mirrors the per-letter placement prompt exactly: an
    // accepted word carries the content keys, a rejected word carries ONLY
    // word + accept (the prompt tells the model to omit the rest).
    // Requiring the omitted keys made every placement containing one
    // rejected word fail as "malformed JSON" — live-proven.
    const poolSchema = z.array(z.object({
      word: z.string().min(1),
      accept: z.boolean(),
      meaning: z.string().optional(),
      exampleSentence: z.string().optional(),
      sentenceTranslation: z.string().optional(),
    }));
    // A logographic language files words by romanization (the catalog's
    // script decides — never a language-code special case): the model
    // must know the captured word is hanzi and the page letter is the
    // pinyin's first letter.
    const placementNote = language.script.startsWith('Han')
      ? ' The word is written in hanzi; its page letter is the first letter of its PINYIN romanization (爱 → A).'
      : '';
    // The placement ask rides the same in-run retry ladder as the letter
    // worker: status-carrying gateway errors (malformed-JSON stretches,
    // upstream timeouts) get two short retries before that letter's pool
    // words are set aside. Statusless drops pass untouched.
    const place = async (messages: ChatMessage[]) => {
      const call = () => chatJson(poolSchema, messages, { maxTokens: 3000, temperature: 0.4, timeoutMs: 90000 });
      try {
        return await call();
      } catch (err) {
        if (!(err instanceof AiGatewayError) || err.status === undefined) throw err;
        await new Promise((r) => setTimeout(r, 2500));
        try {
          return await call();
        } catch (err2) {
          if (!(err2 instanceof AiGatewayError) || err2.status === undefined) throw err2;
          await new Promise((r) => setTimeout(r, 5000));
          return await call();
        }
      }
    };
    const worker = async () => {
      for (;;) {
        if (lessonRunRefs.cancel.current) return;
        const job = plan.find((p) => lessonRunRefs.statuses.current[p.letter] === 'queued');
        if (!job) return;
        setLetterStatus(job.letter, 'making');
        try {
          const alreadyThere = mine
            .filter((w) => w.letterKey === job.letter)
            .slice(0, 12)
            .map((w) => w.word);
          const freshHere: string[] = [];
          // A logographic language files words by romanization (the
          // catalog's script decides): the model must write the word in its
          // own script and read the page letter as "pinyin begins with".
          const filingNote = language.script.startsWith('Han')
            ? ` The word is written in the language's own script (hanzi); "${job.letter}" means the word's PINYIN romanization begins with "${job.letter}" (letter B → 爸爸 bàba, letter A → 爱 ài).`
            : '';
          // ===== THIS letter's My words first — the capture contract,
          // letter by letter: at each letter's own turn the pool is checked
          // for level+letter-matched words and they are pulled up to the
          // target; the AI only fills what the pool couldn't. Placed words
          // are consumed (they leave My words); the shortfall count is
          // measured against the target as it stands NOW, after the pool.
          const letterPool = poolWords.filter((p) => p.letterKey === job.letter);
          if (letterPool.length > 0) {
            setLessonRun({ note: t('mywords.poolWorking', 'My words…') });
            const capacity = Math.max(0, goal - (todayCount.get(job.letter) ?? 0));
            const take = letterPool.slice(0, capacity);
            if (take.length > 0) {
              const placementMessages: ChatMessage[] = [
                { role: 'system', content: `You build daily vocabulary lessons for a ${language.name} learner. Support language for meanings and translations: ${support.name}. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
                { role: 'user', content: `Today's lesson covers the letter "${job.letter}" at CEFR level ${level}. The learner captured these words for this letter: ${take.map((p) => `"${p.word}"${p.meaning.trim() ? ` (meaning: ${p.meaning.trim()})` : ''}`).join('; ')}. For each captured word decide accept=true if it is a real, common ${language.name} word that fits a level-${level} learner, otherwise accept=false. If the language marks nouns with a definite article, write each accepted noun's word WITH its article (German: der Apfel, die Schule, das Auto — learners must learn the gender with the word); verbs, adjectives and other non-nouns stay without. For accepted words: meaning (in ${support.name}), exampleSentence (a SHORT natural sentence in ${language.name}, max 8 words), sentenceTranslation (of that sentence, in ${support.name}). For accept=false objects give only word and accept.${filingNote} Output ONLY a JSON array, one object per captured word, keys: word, meaning, exampleSentence, sentenceTranslation, accept.` },
              ];
              try {
                const placements = await place(placementMessages);
                const byWord = new Map(take.map((p) => [normalizeWordKey(p.word), p]));
                let placedFromPool = 0;
                for (const pl of placements) {
                  if (!pl.accept) continue;
                  // Match by normalized key — the AI may drop or re-attach articles.
                  const entry = byWord.get(normalizeWordKey(pl.word));
                  if (!entry) continue;
                  const wordText = pl.word.trim();
                  const meaning = (pl.meaning ?? '').trim() || entry.meaning.trim();
                  if (!wordText || !meaning) continue;
                  const dedupeKey = normalizeWordKey(wordText);
                  // Capacity: the page never takes more than today's target.
                  if ((todayCount.get(job.letter) ?? 0) >= goal) continue;
                  // A word already living in the vocabulary blocks it here;
                  // the pool entry being placed IS the My words hit — that
                  // one is bypassed via entry.id (the caller consumes it).
                  if (vocabKeys.has(dedupeKey)) continue;
                  vocabKeys.add(dedupeKey);
                  try {
                    await saveWord({
                      word: wordText,
                      meaning,
                      exampleSentence: (pl.exampleSentence ?? '').trim(),
                      sentenceTranslation: (pl.sentenceTranslation ?? '').trim(),
                      notes: '',
                      difficulty: 'medium',
                      isFrequentlyForgotten: false,
                      learningStatus: 'not_learned',
                      cefrLevel: level,
                      letterKey: job.letter,
                    }, { languageCode: language.code, level, letterKey: job.letter }, entry.source, entry.id);
                    await removePoolWord(entry.id);
                    todayCount.set(job.letter, (todayCount.get(job.letter) ?? 0) + 1);
                    poolAdded += 1;
                    placedFromPool += 1;
                  } catch { /* skip the failing word, keep the letter going */ }
                }
                // The chip shows the RUNNING TOTAL pulled from My words
                // across every letter so far — it climbs as letters process.
                setLessonRun({ note: t('overview.fromMyWords', '{n} from My words', { n: poolAdded }) });
              } catch (poolErr) {
                console.error('[My words] placement failed for letter ' + job.letter + ':', poolErr);
              }
            }
          }
          // The pool has said its word for this letter — the shortfall is
          // the AI's to fill, measured against the target as it stands NOW.
          const need = Math.max(0, goal - (todayCount.get(job.letter) ?? 0));
          if (need === 0) {
            // The pool alone met today's target for this letter.
            setLetterStatus(job.letter, 'done');
            continue;
          }
          /** One small gateway ask — never more than 3 words. A short
           *  generation answers well inside the gateway's upstream window,
           *  where one big ask on a rare letter can grind past it and die
           *  (German ß did, twice, live). `confirm` marks the second look
           *  after an empty first answer — the model sometimes under-judges
           *  a perfectly common letter (Urdu ہ did, live) and needs one
           *  explicit re-think before the letter is called dry. Status-
           *  carrying failures (the in-envelope 504 the gateway answers
           *  when the model ran out of time) get two short in-run retries;
           *  statusless ones pass untouched — a dropped request must never
           *  be hammered blind. */
          const askChunk = async (ask: number, confirm = false) => {
            const call = () => {
              // The do-not-repeat list grows live: words this run saved
              // under this letter land here the moment they persist.
              const avoid = [...alreadyThere, ...freshHere];
              const confirmNudge = confirm
                ? ' Double-check before replying []: think of common everyday words that really begin with this letter — an empty answer is only right if the letter truly never begins a word in this language.'
                : '';
              return chatJson(
                lessonSchema,
                [
                  { role: 'system', content: `You build daily vocabulary lessons for a ${language.name} learner collecting words under CEFR levels and alphabet letters. Support language for meanings and translations: ${support.name}. Reply with ONLY the raw JSON array — no prose, no reasoning, no markdown fences.` },
                  { role: 'user', content: `Today's lesson is for the letter "${job.letter}" ONLY. Create up to ${ask} common, useful ${language.name} words at CEFR level ${level}, every word starting with the letter "${job.letter}" (alphabet: ${language.alphabet.map((l) => l.key).join('')})${filingNote}. If the language marks nouns with a definite article, include it with every noun — write the word WITH its article (German: der Apfel, die Schule, das Auto); verbs, adjectives and other non-nouns stay without an article. The letter filing ignores the article, so the NOUN's first letter decides the letter. Words already saved under "${job.letter}" — do NOT repeat them or close variants: ${avoid.length > 0 ? avoid.join(', ') : '(none)'}. For each NEW word: word (starts with "${job.letter}", with its article if a noun), meaning (in ${support.name}), exampleSentence (a SHORT natural sentence in ${language.name}, max 8 words), sentenceTranslation (of that sentence, in ${support.name}). Reply with only real ${language.name} words. If the letter is rare, return the best real words it does have — well-known loanwords and slightly-above-level words are fine for a rare letter. Reply with [] ONLY if no real ${language.name} word starts with "${job.letter}" at all — do NOT invent or force words.${confirmNudge} JSON array with keys word, meaning, exampleSentence, sentenceTranslation.` },
                ],
                { maxTokens: 2000, temperature: 0.5, timeoutMs: 90000 },
              );
            };
            try {
              return await call();
            } catch (err) {
              if (!(err instanceof AiGatewayError) || err.status === undefined) throw err;
              await new Promise((r) => setTimeout(r, 2500));
              try {
                return await call();
              } catch (err2) {
                if (!(err2 instanceof AiGatewayError) || err2.status === undefined) throw err2;
                await new Promise((r) => setTimeout(r, 5000));
                return await call();
              }
            }
          };
          let savedHere = 0;
          let dry = false;
          let confirmRounds = 0;
          // The page fills chunk by chunk; the loop stops at need or at an
          // honest empty chunk — the model returning nothing new is how a
          // letter with no more words to give says so, in ANY language,
          // instantly, instead of grinding to a timeout. How much benefit
          // of the doubt a letter gets scales with what it already gave:
          // a letter with no words at all is the ß case (one confirm and
          // it is dry), but a letter that already produced words — placed
          // from My words or generated — clearly has more to give, so it
          // earns two extra nudged asks before a partial page settles.
          while (savedHere < need && !dry) {
            // Top-up asks never ask for exactly one — models flake on
            // "give me exactly 1 more" (live-seen on C/H top-ups). The ask
            // over-shoots by up to two candidates; the save cap below keeps
            // the page at the target, never past it.
            const ask = Math.min(3, Math.max(need - savedHere, 2));
            const raw = await askChunk(ask, confirmRounds > 0);
            const batch: { word: string; meaning: string; example: string; translation: string }[] = [];
            for (const r of raw) {
              if (batch.length >= ask) break;
              const word = r.word.trim();
              const meaning = r.meaning.trim();
              if (!word || !meaning) continue;
              const dedupeKey = normalizeWordKey(word);
              // One-duplicate rule, run-wide: skip anything already in the
              // vocabulary, still waiting in My words, or filed by another
              // worker moments ago.
              if (vocabKeys.has(dedupeKey) || poolKeys.has(dedupeKey)) continue;
              vocabKeys.add(dedupeKey);
              batch.push({ word, meaning, example: r.exampleSentence.trim(), translation: r.sentenceTranslation.trim() });
            }
            if (batch.length === 0) {
              confirmRounds += 1;
              // What the letter already holds decides how much doubt the
              // model gets: placed My-words entries count too — counting
              // only this worker's saves made a placed Buch look like an
              // empty page, and the run settled for 2 of 3 (live-seen).
              const haveAlready = (todayCount.get(job.letter) ?? 0) + savedHere;
              const confirmLimit = haveAlready > 0 ? 3 : 1;
              if (confirmRounds >= confirmLimit) {
                dry = true;
                break;
              }
              continue;
            }
            confirmRounds = 0;
            const saveOne = (f: { word: string; meaning: string; example: string; translation: string }) =>
              saveWord({
                word: f.word,
                meaning: f.meaning,
                exampleSentence: f.example,
                sentenceTranslation: f.translation,
                notes: '',
                difficulty: 'medium',
                isFrequentlyForgotten: false,
                learningStatus: 'not_learned',
                cefrLevel: level,
                letterKey: job.letter,
              }, { languageCode: language.code, level, letterKey: job.letter }, 'ai');
            const before = savedHere;
            for (const f of batch) {
              // The over-shooting ask never overfills the page: saves stop
              // exactly at today's target for this letter.
              if (savedHere >= need) break;
              try {
                await saveOne(f);
                added += 1;
                savedHere += 1;
                freshHere.push(f.word);
              } catch {
                // The gateway's WAF occasionally drops single requests
                // mid-burst (seen live: one word insert and one activity log
                // out of hundreds). One quiet retry after a short pause
                // usually gets it through.
                await new Promise((r) => setTimeout(r, 1500));
                try {
                  await saveOne(f);
                  added += 1;
                  savedHere += 1;
                  freshHere.push(f.word);
                } catch { /* skip the failing word, keep the lesson going */ }
              }
            }
            if (savedHere === before) break; // nothing persisted — stop asking
          }
          if (dry) {
            // A dry letter cannot fill today's goal and must not hold the
            // lesson hostage — partial fills stay on their page.
            emptyLetters += 1;
            setLetterStatus(job.letter, 'empty');
          } else if (savedHere >= need) {
            setLetterStatus(job.letter, 'done');
          } else {
            // Short of the target: the letter is NOT done. Counting it done
            // made the counter lie ("29/30" while pages sat below target —
            // live-seen). Mark it failed so the counter tells the truth and
            // "Try again" re-asks exactly the shortfall.
            failed += 1;
            setLetterStatus(job.letter, 'failed');
          }
        } catch {
          failed += 1;
          setLetterStatus(job.letter, 'failed');
          // One failed letter must not kill this worker — keep going.
          continue;
        }
      }
    };
    try {
      // ONE serial worker: three parallel asks queue at the upstream, and
      // on a slow model the queued ones die at the gateway's 22s window —
      // the mass-504 cascade (live-proven 2026-12-29: 3-parallel on a slow
      // upstream failed 11 of 26 letters; serial asks each get the model to
      // themselves and answer inside the window).
      await worker();
      if (lessonRunRefs.cancel.current) {
        toast(t('overview.lessonCancelled', 'Lesson stopped — {n} words added. Run “Make my lesson” again to continue.', { n: added }));
      } else if (added === 0 && failed > 0 && emptyLetters === 0) {
        toast.error(t('overview.lessonNone', 'The AI could not build a lesson — try again'));
      } else {
        toast.success(emptyLetters > 0
          ? `${t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added + poolAdded, level })} · ${emptyLetters} ${t('overview.lettersNoWords', 'letters had no common words')}`
          : t('overview.lessonReady', '{level} lesson ready — {n} new words today', { n: added + poolAdded, level }));
      }
    } catch (err) {
      toast.error(`${t('review.aiErr', 'AI request failed')} — ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      // Awaited so the run-state row is committed before the refresh —
      // fire-and-forget once let the list read race the write and miss the
      // row that restores the letter chips on reload. The pool note clears
      // with the run: a pulsing "My words…" after the run ended read as
      // still-generating (live-seen).
      await setLessonRun({ making: false, note: null });
      // The run logged dozens of activity entries — pull the fresh list so
      // Recent activity tells the real story without a page refresh.
      void refreshActivity();
    }
  };

  /** Live lesson-builder strip (pool note + per-letter chips) — shared by
   *  the empty and non-empty Today's-learning states so streaming progress
   *  is visible on a brand-new workspace too. */
  // The strip belongs to the day it was built on: statuses that rode in
  // from an older day are stale (a new day's run may fill those letters
  // after all), so they never render on a fresh morning.
  // Letter chips are DERIVED from the real word counts, never from stored
  // statuses alone: a letter shows ✓ only when it actually holds today's
  // target number of words (a stale "done" over deleted words renders
  // nothing). The run's statuses add the live markers (⟳ making / !
  // failed / queued) and the honest "–" for letters proven dry — and all
  // of those disappear with the words they describe when the workspace is
  // wiped. The note chip tracks the My words pull.
  const countByLetter = new Map<string, number>();
  for (const w of todayWords) {
    countByLetter.set(w.letterKey, (countByLetter.get(w.letterKey) ?? 0) + 1);
  }
  const progressStrip = (poolNote || (lessonRun.day === today && ((runIsMine && Object.keys(lessonStatus).length > 0) || countByLetter.size > 0))) ? (
    <div className="flex flex-wrap gap-1" aria-live="polite">
      {poolNote ? (
        <span className={cn(
          'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold',
          poolNote.endsWith('…') ? 'animate-pulse border-accent bg-accent-soft text-accent-strong' : 'border-accent bg-accent-soft text-accent-strong',
        )}>
          {poolNote}
        </span>
      ) : null}
      {language.alphabet.map((l) => {
        const st = lessonStatus[l.key];
        const count = countByLetter.get(l.key) ?? 0;
        const met = settings.dailyGoal > 0 && count >= settings.dailyGoal;
        // During THIS card's live run the run statuses outrank the counts:
        // a previous lesson's full pages must not paint settled ✓ over
        // letters this run is queued on or still filling (live-seen — every
        // chip ticked through a whole second build and the progress
        // animation vanished). The run's own ✓ lands as each letter's batch
        // completes; once the run ends, the real counts rule again.
        const live = making && runIsMine ? st : undefined;
        const ticked = live ? live === 'done' : met;
        if (ticked) {
          return (
            <span
              key={l.key}
              className="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold border-line bg-surface2 text-success-strong"
            >
              {l.key} ✓
            </span>
          );
        }
        if (live) {
          // The "–"/"!" chips die with the words they describe when the
          // workspace is wiped.
          if (levelWords.length === 0 && (live === 'empty' || live === 'failed')) return null;
        } else {
          if (!st) return null;
          // A stale "done" over deleted words is not a tick.
          if (st === 'done') return null;
          if (levelWords.length === 0 && (st === 'empty' || st === 'failed')) return null;
        }
        const chip = live ?? st;
        return (
          <span
            key={l.key}
            title={chip === 'empty' ? t('overview.noWordsForLetter', 'No common words available for this letter') : undefined}
            className={cn(
              'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold',
              chip === 'making' && 'animate-pulse border-accent bg-accent-soft text-accent-strong',
              chip === 'failed' && 'border-line bg-surface2 text-danger-strong',
              chip === 'empty' && 'border-line bg-surface2 text-fg3',
              chip === 'queued' && 'border-line bg-surface2 text-fg3',
            )}
          >
            {l.key}
            {chip === 'making' ? ' ⟳' : chip === 'failed' ? ' !' : chip === 'empty' ? ' –' : ''}
          </span>
        );
      })}
    </div>
  ) : null;

  // The build button never dead-ends: once the current lesson is complete
  // (its gate passes), the next build is "Make another lesson" — the
  // builder budgets only the current batch (words since the last cleanly
  // completed run), so a fresh full set lands on every letter page. Until
  // then the gate stands: an unfinished lesson must be completed first.
  // Today's goal as a TOTAL: the per-letter daily goal summed across the
  // whole alphabet — the same sum the lesson builder works toward. The old
  // headline compared the day's count against ONE letter's goal and read
  // "reached" while most letters were still empty.
  const totalGoal = settings.dailyGoal * language.alphabet.length;
  // The gate anchors to the PREVIOUS LESSON — the latest learning day at
  // this level, INCLUDING today. The calendar no longer exempts the current
  // day: once a lesson exists (built this morning or three days ago) it is
  // the homework the next build must finish first — every word marked
  // learned, then the quick check. That is what lets a learner run several
  // lessons in one day: each build unlocks when the lesson before it is
  // completed. Stray unlearned words from older days stay on their letter
  // pages for manual learning instead of holding every future lesson
  // hostage — only the latest lesson day gates.
  const lastLessonDate = levelWords.reduce<string>(
    (m, w) => (w.learningDate <= today && w.learningDate > m ? w.learningDate : m),
    '',
  );
  const gateLesson = lastLessonDate
    ? levelWords.filter((w) => w.learningDate === lastLessonDate)
    : [];
  const gateWords = gateLesson.filter((w) => w.learningStatus !== 'learned');
  const gateBlocked = gateWords.length > 0;
  // The stable worksheet: the ids of a lesson-day's still-unlearned words,
  // captured at the FIRST open of the reader or the gate for that day and
  // reused until the batch changes (new words land — the day's word count
  // moves — or the day rolls over). Close-and-reopen then always shows the
  // same list, learned badges included, instead of re-snapshooting to the
  // unlearned remainder and making marked words vanish (live-seen).
  // Session-scoped: a reload re-captures from the still-unlearned words.
  const ensureReaderBatch = (day: string, dayWords: LearningWord[]) => {
    const b = lessonRunRefs.readerBatch.current;
    if (b && b.day === day && b.lang === language.code && b.level === level && b.count === dayWords.length) return b;
    const fresh = {
      day,
      lang: language.code,
      level,
      count: dayWords.length,
      ids: new Set(dayWords.filter((w) => w.learningStatus !== 'learned').map((w) => w.id)),
    };
    lessonRunRefs.readerBatch.current = fresh;
    return fresh;
  };
  const batchFor = (day: string, dayWords: LearningWord[]) => {
    const b = lessonRunRefs.readerBatch.current;
    if (b && b.day === day && b.lang === language.code && b.level === level) {
      return dayWords.filter((w) => b.ids.has(w.id));
    }
    return dayWords.filter((w) => w.learningStatus !== 'learned');
  };
  // The gate's reading page: the stable worksheet for the gate's lesson
  // day, joined live by id so a just-marked word flips to its learned
  // badge in place.
  const gatePageWords = gate && gate.variant === 'incomplete'
    ? batchFor(lastLessonDate, gateLesson)
    : undefined;
  const makingLabel = t('overview.makingLesson', 'Making {level} lesson… ({completed}/{total})', {
    level,
    completed: Object.values(lessonStatus).filter((s) => s === 'done').length,
    total: Object.keys(lessonStatus).length,
  });
  // The label is the cloud value verbatim — no runtime surgery on
  // translated strings (the old "my"-stripping replace only worked for
  // English and silently mangled every other culture).
  const makeLabel = t('overview.makeMyLesson', 'Make my lesson');
  // The gate anchor IS today's completed lesson: what comes next is a
  // second (third, …) lesson of the day, and the label says so. On a fresh
  // day the anchor is an older lesson and the everyday label stays.
  const anotherLesson = lastLessonDate === today;
  // "Failed" means the run's words are still here to retry — when the
  // level holds no words (workspace wiped), the statuses are stale, the
  // same rule that hides the "!" chips, and the button reads fresh again.
  const hasFailed = runIsMine && levelWords.length > 0
    && Object.values(lessonStatus).includes('failed');
  const makeButton = making ? (
    <Button onClick={() => void makeMyLesson()} disabled className="max-md:col-span-2">
      <Sparkles className="h-4 w-4" />
      {makingLabel}
    </Button>
  ) : hasFailed ? (
    // A failed delivery retries NOW: the failed letters are this lesson's
    // missing words, not a new lesson — precedence over the completion
    // gate, which is for starting the NEXT one (live-seen: a failed A with
    // 28 unlearned words showed the locked button instead of Try again).
    <Button onClick={() => void makeMyLesson()}>
      <Sparkles className="h-4 w-4" />
      {t('overview.tryAgain', 'Try again')}
    </Button>
  ) : gateBlocked ? (
    <Button onClick={() => { ensureReaderBatch(lastLessonDate, gateLesson); setGate({ variant: 'incomplete', words: gateWords }); }}>
      <Lock className="h-4 w-4" />
      {makeLabel}
    </Button>
  ) : (
    <Button onClick={() => void makeMyLesson()}>
      <Sparkles className="h-4 w-4" />
      {anotherLesson ? t('overview.makeAnotherLesson', 'Make another lesson') : makeLabel}
    </Button>
  );
  const cancelButton = making ? (
    <Button variant="ghostDanger" className="max-md:order-3 border border-danger-soft bg-danger-soft/40" onClick={cancelLesson}>
      {t('overview.cancelLesson', 'Cancel')}
    </Button>
  ) : null;
  /** A locked level never generates — the hint names the prerequisite and
   *  what is still missing, exactly like the sidebar's explainer. */
  const lockedHint = (
    <span
      className="flex items-center gap-2 text-[13px] text-fg2 max-md:col-span-2"
      title={blocker ? blockerHint(blocker, t) : undefined}
    >
      <Lock className="h-4 w-4 shrink-0 text-fg3" />
      {blocker ? blockerStory(blocker, level, t) : null}
    </span>
  );
  const builderAction = locked || targetMet
    ? (targetMet
      ? (
        <span className="flex items-center gap-2 text-[13px] text-fg2 max-md:col-span-2">
          <Sparkles className="h-4 w-4 shrink-0 text-fg3" />
          {t('overview.levelTargetMet', 'Level target reached — every target word learned')}
        </span>
      )
      : lockedHint)
    : (<>{makeButton}{cancelButton}</>);

  return (
    <Card className={className}>
      {/* Phones stack the header: the squeezed justify-between pair wrapped
          the title mid-phrase; stacked, the title breathes and the target/date
          read as one tidy meta line under it. */}
      <CardHeader className="max-md:flex-col max-md:items-start max-md:gap-1.5">
        <CardTitle className="flex flex-wrap items-center gap-2">
          {t('overview.todayTitle', 'Today’s learning')}
          <span
            title={target > 0
              ? (remainingAtLevel > 0
                ? t('overview.todayRemainingProgress', 'Today’s words at this level — {remaining} still to learn toward the target', { remaining: fmt(remainingAtLevel) })
                : t('overview.levelTargetMet', 'Level target reached — every target word learned'))
              : t('overview.lessonLevelTitle', 'Today’s lesson level')}
            className="inline-flex items-center rounded-md bg-accent-soft px-1.5 py-0.5 align-middle text-[11px] font-bold tracking-wide text-accent-strong"
          >
            {level}
            {target > 0 ? (
              <span className="font-semibold opacity-80">
                &nbsp;·&nbsp;{remainingAtLevel > 0 ? `${fmt(todayWords.length)}/${fmt(remainingAtLevel)}` : '✓'}
              </span>
            ) : null}
          </span>
        </CardTitle>
        <span className="flex flex-wrap items-center justify-end gap-x-3 text-[13px] text-fg2 max-md:justify-start max-md:gap-x-2">
          {target > 0 ? (
            <span title={t('overview.levelTargetTitle', 'The word target set for this level in Settings')}>
              {t('overview.levelTargetLabel', 'Level Target')}: <strong className="font-semibold text-fg">{fmt(target)}</strong>
            </span>
          ) : null}
          <span>{formatDateLong(today, uiLanguage)}</span>
        </span>
      </CardHeader>
      {empty ? (
        <EmptyState
          icon={<BookOpen className="h-[22px] w-[22px]" />}
          title={t('overview.noWordsTitle', 'No words yet')}
          text={t('overview.noWordsText', 'Capture your first words in My words — a lesson builds from them.')}
          action={(
            <div className="flex flex-col items-center gap-3">
              {progressStrip ? <div className="flex justify-center">{progressStrip}</div> : null}
              <div className="flex flex-wrap justify-center gap-2.5">
                {builderAction}
              </div>
            </div>
          )}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2 pb-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[14.5px]">
              <strong>
                {todayWords.length === 1
                  ? t('overview.wordTodayOne', '{n} word added today', { n: fmt(todayWords.length) })
                  : t('overview.wordTodayMany', '{n} words added today', { n: fmt(todayWords.length) })}
              </strong>
              <span className="whitespace-nowrap text-fg2">
                {totalGoal > 0 && todayWords.length >= totalGoal
                  ? t('overview.goalReached', 'Daily goal of {n} reached', { n: fmt(totalGoal) })
                  : t('overview.goal', 'Daily goal: {n}', { n: fmt(totalGoal) })}
              </span>
            </div>
            <Progress value={todayWords.length} max={totalGoal} success={totalGoal > 0 && todayWords.length >= totalGoal} />
          </div>
          {progressStrip}
          {/* Phone: the actions stack as full-width rows in EVERY state —
              the created-state label ("Today's lesson created") overflowed
              the 2-column tracks. Desktop keeps the free-flow row as-is. */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-dashed border-line pt-2.5 max-md:grid max-md:grid-cols-1 [&>button]:max-md:px-2 [&>button]:max-md:text-[12.5px] [&>button]:max-md:whitespace-nowrap [&>button>svg]:max-md:h-[14px] [&>button>svg]:max-md:w-[14px]">
            {builderAction}
            {readTodayBtn}
            {/* Compact analytics: the last 14 days of words learned, today's
                bar in accent, tooltips carry the breakdown. */}
            <div className="ml-auto self-center hidden md:block">
              <AnalyticsStrip
                today={today}
                dailyGoal={settings.dailyGoal}
                words={mine}
                reviews={reviews}
                studySec={settings.studyTime?.[language.code] ?? {}}
                locale={uiLanguage}
              />
            </div>
          </div>
        </>
      )}

      {gate ? (
        <LessonGateModal
          variant={gate.variant}
          level={level}
          words={gate.variant === 'incomplete' ? gatePageWords : undefined}
          language={language}
          dateLabel={t('overview.gateMeta', 'Previous lesson')}
          questions={gate.variant === 'quiz' ? gate.questions : undefined}
          onAllLearned={() => {
            const quizWords = gateLesson.filter((w) => w.learningStatus === 'learned');
            if (quizWords.length > 0) {
              setGate({ variant: 'quiz', questions: buildGateQuiz(quizWords, quizWords) });
            } else {
              // Lesson finished with nothing to quiz — the pass is recorded
              // and the celebration asks before the next build starts.
              lessonRunRefs.gatePassed.current[level] = lastLessonDate;
              setGate(null);
              setCelebrateOpen(true);
            }
          }}
          onPass={() => {
            // The quiz just passed — the gate stays passed (no re-check on
            // the next click), and the celebration asks before building.
            lessonRunRefs.gatePassed.current[level] = lastLessonDate;
            setGate(null);
            setCelebrateOpen(true);
          }}
          onClose={() => setGate(null)}
        />
      ) : null}

      {reading ? (
        <DayReading
          open={reading}
          onOpenChange={setReading}
          // The reader is today's WORK: the stable worksheet captured at
          // the first open of this batch — rows persist with live badges,
          // finished lessons never enter, and close-and-reopen shows the
          // same list until a new batch lands.
          words={batchFor(today, todayWords)}
          language={language}
          title={t('read.title', 'Read today’s words')}
          dateLabel={formatDateLong(today, uiLanguage)}
        />
      ) : null}

      {/* Locked reading: the lesson-first explainer — a quiet modal, not a
          toast, so the rule lands with the weight it deserves. "Got it"
          closes it and the learner is right back in the flow. */}
      {readLockedOpen ? (
        <Dialog open={readLockedOpen} onOpenChange={setReadLockedOpen}>
          <DialogContent size="sm">
            <DialogHeader
              title={t('read.lockedTitle', 'Make today’s lesson first')}
              onClose={() => setReadLockedOpen(false)}
            />
            <DialogBody>
              <div className="flex items-center gap-3.5">
                <LessonFirstCartoon />
                <p className="text-[13.5px] leading-relaxed text-fg2">
                  {t('read.lockedBody', 'The reading page shows today’s lesson words. Once the lesson is built, this button opens straight into them — word by word, with meanings and examples.')}
                </p>
              </div>
            </DialogBody>
            <DialogFooter className="justify-end">
              <Button onClick={() => setReadLockedOpen(false)}>
                {t('action.gotIt', 'Got it')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Lesson complete: the celebration — the quiz just passed, so the
          gate asks before it builds instead of starting on its own. "Yes"
          builds the next batch now; "Later" keeps the passed gate (no
          re-check), so the make button builds straight away whenever they
          come back to it. */}
      {celebrateOpen ? (
        <Dialog open={celebrateOpen} onOpenChange={(o) => { if (!o) setCelebrateOpen(false); }}>
          <DialogContent size="sm">
            <DialogHeader
              title={t('overview.lessonCompleteTitle', 'Lesson complete!')}
              onClose={() => setCelebrateOpen(false)}
            />
            <DialogBody>
              <div className="flex items-center gap-3.5">
                <LessonCompleteCartoon />
                <p className="text-[13.5px] leading-relaxed text-fg2">
                  {t('overview.lessonCompleteBody', 'You finished every word of your {level} lesson and passed the quick check. Want to make the next lesson now?', { level })}
                </p>
              </div>
            </DialogBody>
            <DialogFooter className="justify-end gap-2">
              <Button variant="secondary" onClick={() => setCelebrateOpen(false)}>
                {t('action.later', 'Later')}
              </Button>
              <Button onClick={() => { setCelebrateOpen(false); void makeMyLesson(); }}>
                {t('overview.lessonCompleteMake', 'Yes, make it now')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </Card>
  );
}
