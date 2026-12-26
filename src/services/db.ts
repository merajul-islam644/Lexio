/**
 * Data service — the only module that knows the persistence schema.
 * Persistence lives in SELISE Blocks Data (src/services/blocks-data.ts):
 * every user-owned record sits behind the gateway's owner-only row policies,
 * so the userId argument remains part of the public signatures but is no
 * longer used for filtering — the gateway returns only the caller's rows.
 * The Zustand store calls these functions and owns all reactive state.
 */
import { isPersistent } from './storage';
import { data } from './blocks-data';
import { findExistingCapture, CURRICULUM_LEVEL_TARGETS } from '@/lib/levels';
import { todayInTZ, addDaysStr, computeStreak, isValidTimeZone, isValidDateStr, localTimeZone } from '@/utils/dates';
import { nextReview, SRS_DEFAULTS, buildQueue } from '@/utils/srs';
import { getLanguage, isCefrLevel, isValidLetter } from '@/config/languages';
import type {
  ActivityEntry, ActivityType, AppNotification, AppSettings, CefrLevel, FeedbackRecord, PoolWord,
  LearningLanguageRecord, LearningWord, NotificationType, OppositePairRecord, OverviewStats,
  RecallRating, SubscriptionRecord, UserProfile, WordFormValues, WordReview,
} from '@/types';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  dailyGoal: 5,
  levelTargets: { ...CURRICULUM_LEVEL_TARGETS },
  srs: { ...SRS_DEFAULTS },
  expandedDates: {},
  studyTime: {},
  updatedAt: null,
};

export class DataError extends Error {
  /** True when the refusal is the plan gate (trial over, read-only) — UI
   *  catches open the Plans dialog instead of showing this as a failure. */
  constructor(message: string, readonly planBlocked = false) {
    super(message);
    this.name = 'DataError';
  }
}

/** The Data Gateway is read-after-write eventual; give a create a moment to surface. */
async function settle(ms = 400): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------- session
// The Blocks hosted-login session (IAM cookie) is the real session; these
// remain for store compatibility. readSession reports whether a profile row
// exists for the signed-in user — server truth, not a local flag.

export async function readSession(): Promise<boolean> {
  return (await data.profiles.get()) !== null;
}

export async function writeSession(): Promise<void> {
  // No local session marker anymore — the IAM cookie is the session.
}

export async function clearSession(): Promise<void> {
  // Data cleanup is signOutBlocks()'s job (IAM logout); rows are RLS-scoped.
}

// ---------------------------------------------------------------- profile

export async function readProfile(): Promise<UserProfile | null> {
  const row = await data.profiles.get();
  if (!row) return null;
  const { userId: _ignored, ...profile } = row;
  return profile;
}

export async function createProfile(input: {
  displayName: string;
  email: string;
  supportLanguage: string;
  timeZone?: string;
}): Promise<UserProfile> {
  // Idempotent against the cross-tab bootstrap race: if another tab already
  // created this account's workspace between our reads, adopt it instead of
  // inserting a second profile row for the same email.
  const existing = await data.profiles.get();
  if (existing && (existing.email ?? '').trim().toLowerCase() === (input.email ?? '').trim().toLowerCase()) {
    return existing;
  }
  const tz = input.timeZone && isValidTimeZone(input.timeZone) ? input.timeZone : localTimeZone();
  const created = await data.profiles.create({
    displayName: (input.displayName || '').trim() || 'Learner',
    email: (input.email || '').trim(),
    avatarUrl: null,
    timeZone: tz,
    preferredSupportLanguage: input.supportLanguage,
  }) as unknown as { itemId?: string } | null;
  let profile: UserProfile | null = null;
  if (created?.itemId) {
    profile = await data.profiles.getById(created.itemId);
    if (!profile) {
      await settle();
      profile = await data.profiles.getById(created.itemId);
    }
  }
  if (!profile) throw new DataError('Profile creation did not persist');
  await createNotification(profile.id, {
    type: 'system',
    title: 'Welcome to Lexio',
    message: 'Your workspace is ready. Start by adding a word today.',
    key: 'welcome',
  });
  return profile;
}

const PROFILE_FIELDS = ['displayName', 'email', 'avatarUrl', 'timeZone', 'preferredSupportLanguage'] as const;

export async function updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
  const profile = await readProfile();
  if (!profile) throw new DataError('No profile');
  const next: UserProfile = { ...profile, updatedAt: new Date().toISOString() };
  for (const f of PROFILE_FIELDS) {
    if (f in patch) {
      if (f === 'timeZone' && patch.timeZone && !isValidTimeZone(patch.timeZone)) {
        throw new DataError(`"${patch.timeZone}" is not a valid IANA timezone`);
      }
      (next as unknown as Record<string, unknown>)[f] = patch[f];
    }
  }
  // The gateway's UserProfileUpdateInput accepts ONLY the schema fields —
  // sending the mapped record's id/userId/createdAt/updatedAt fails the whole
  // mutation with "fields do not exist on the type" and NOTHING persists
  // (verified live: this silently killed every profile save, including the
  // avatarUrl write). Send the explicit schema fields, nothing else.
  await data.profiles.update(profile.id, {
    displayName: next.displayName,
    email: next.email,
    avatarUrl: next.avatarUrl,
    timeZone: next.timeZone,
    preferredSupportLanguage: next.preferredSupportLanguage,
  });
  return next;
}

// ---------------------------------------------------------------- settings

/** Last settings object read or written in this tab — the merge base for
 * partial writes, so a concurrent writer (study tracker) can never resurrect
 * an older theme over a newer one via a stale server read. */
let lastKnownSettings: AppSettings | null = null;

export async function readSettings(): Promise<AppSettings> {
  const s = await data.settings.get();
  if (!s) {
    lastKnownSettings = lastKnownSettings ?? DEFAULT_SETTINGS;
    return lastKnownSettings;
  }
  // Legacy migration: rows created while the default was 'system' still
  // carry it without the learner ever touching the picker — those move to
  // the app's light default. Rows whose learner used the picker (marker in
  // localStorage) keep their System choice.
  let theme = s.theme ?? DEFAULT_SETTINGS.theme;
  if (theme === 'system') {
    let pickerUsed = false;
    try { pickerUsed = localStorage.getItem('ll.theme-set') === '1'; } catch {}
    if (!pickerUsed) theme = 'light';
  }
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...s,
    theme,
    srs: { ...SRS_DEFAULTS, ...(s.srs ?? {}) },
    // The curriculum targets are fixed — stored levelTargets values from
    // before the Settings section was removed are deliberately not read back.
    levelTargets: { ...CURRICULUM_LEVEL_TARGETS },
    expandedDates: { ...(s.expandedDates ?? {}) },
    studyTime: { ...(s.studyTime ?? {}) },
  };
  lastKnownSettings = merged;
  return merged;
}

export async function writeSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = lastKnownSettings ?? (await readSettings());
  const next: AppSettings = { ...current, ...patch, updatedAt: new Date().toISOString() };
  const saved = await data.settings.save(next);
  lastKnownSettings = saved;
  return saved;
}

/** Silent (no UI event) — called by the study-time tracker. The seconds
 *  land in the ACTIVE learning language's buckets: that is the language
 *  the learner was actually working in when the time elapsed. */
export async function addStudySeconds(seconds: number, todayStr: string, languageCode: string): Promise<AppSettings> {
  if (!seconds) return readSettings();
  const s = await readSettings();
  const cutoff = addDaysStr(todayStr, -90);
  const studyTime: Record<string, Record<string, number>> = {};
  // Prune day buckets older than ~90 days so the settings row stays small.
  for (const [lang, days] of Object.entries(s.studyTime)) {
    const kept: Record<string, number> = {};
    for (const [day, secs] of Object.entries(days)) {
      if (day >= cutoff) kept[day] = secs;
    }
    if (Object.keys(kept).length > 0) studyTime[lang] = kept;
  }
  const days = studyTime[languageCode] ?? {};
  days[todayStr] = (days[todayStr] || 0) + seconds;
  studyTime[languageCode] = days;
  return writeSettings({ studyTime });
}

// --------------------------------------------------------------- languages

export async function readLanguages(userId: string): Promise<LearningLanguageRecord[]> {
  return (await data.languages.list(userId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addLanguage(userId: string, code: string): Promise<LearningLanguageRecord[]> {
  const config = getLanguage(code);
  if (!config) throw new DataError(`Unknown language "${code}"`);
  const mine = await readLanguages(userId);
  if (mine.some((l) => l.languageCode === code)) return mine;
  await data.languages.create({
    languageCode: code,
    languageName: config.name,
    isActive: mine.length === 0,
  });
  return readLanguages(userId);
}

export async function setActiveLanguage(userId: string, code: string): Promise<LearningLanguageRecord[]> {
  const mine = await readLanguages(userId);
  if (!mine.some((l) => l.languageCode === code)) {
    throw new DataError(`Language "${code}" is not set up for this account`);
  }
  for (const l of mine) {
    const active = l.languageCode === code;
    if (l.isActive !== active) await data.languages.update(l.id, { isActive: active });
  }
  return readLanguages(userId);
}

// -------------------------------------------------------------------- words

function normalize(s: string | undefined): string {
  return (s ?? '').toString().trim();
}

export interface WordFilter {
  language?: string;
  level?: CefrLevel;
  letter?: string;
  status?: string;
  difficulty?: string;
  forgotten?: boolean;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function readWords(userId: string, filter: WordFilter = {}): Promise<LearningWord[]> {
  // A language-only read filters server-side (the gateway returns just that
  // language's rows); everything else stays a full read + client filter.
  let words = filter.language
    ? await data.words.listByLanguage(userId, filter.language)
    : await data.words.list(userId);
  if (filter.level) words = words.filter((w) => w.cefrLevel === filter.level);
  if (filter.letter) words = words.filter((w) => w.letterKey === filter.letter);
  if (filter.status) words = words.filter((w) => w.learningStatus === filter.status);
  if (filter.difficulty) words = words.filter((w) => w.difficulty === filter.difficulty);
  if (typeof filter.forgotten === 'boolean') words = words.filter((w) => w.isFrequentlyForgotten === filter.forgotten);
  if (filter.dateFrom && isValidDateStr(filter.dateFrom)) words = words.filter((w) => w.learningDate >= filter.dateFrom!);
  if (filter.dateTo && isValidDateStr(filter.dateTo)) words = words.filter((w) => w.learningDate <= filter.dateTo!);
  if (filter.q) {
    const q = filter.q.toLowerCase();
    words = words.filter((w) =>
      [w.word, w.meaning, w.exampleSentence, w.notes].some((f) => (f || '').toLowerCase().includes(q)));
  }
  return words.sort((a, b) =>
    b.learningDate.localeCompare(a.learningDate) || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function getWord(userId: string, id: string): Promise<LearningWord | null> {
  // Direct row fetch — not the full-list scan — editWord/deleteWord go through here.
  return data.words.getById(userId, id);
}

export async function createWord(userId: string, timeZone: string, input: WordFormValues & {
  languageCode: string;
  learningDate?: string;
  /** Who initiated the add — shown in Recent activity. */
  source?: 'ai' | 'user';
}): Promise<LearningWord> {
  const lang = getLanguage(input.languageCode);
  if (!lang) throw new DataError('Unknown learning language');
  if (!isCefrLevel(input.cefrLevel)) throw new DataError('Invalid CEFR level');
  if (!isValidLetter(lang, input.letterKey)) {
    throw new DataError(`"${input.letterKey}" is not in the ${lang.name} alphabet`);
  }
  if (!normalize(input.word)) throw new DataError('The word is required');
  if (!normalize(input.meaning)) throw new DataError('The meaning is required');

  const learningDate = input.learningDate && isValidDateStr(input.learningDate) ? input.learningDate : todayInTZ(timeZone);
  const row = {
    languageCode: input.languageCode,
    cefrLevel: input.cefrLevel,
    letterKey: input.letterKey,
    word: normalize(input.word),
    meaning: normalize(input.meaning),
    exampleSentence: normalize(input.exampleSentence),
    sentenceTranslation: normalize(input.sentenceTranslation),
    difficulty: input.difficulty,
    isFrequentlyForgotten: input.isFrequentlyForgotten,
    learningStatus: input.learningStatus,
    notes: normalize(input.notes),
    topic: '',
    learningDate,
    srsStreak: 0,
  };
  const created = await data.words.create({ ...row }) as unknown as { itemId?: string } | null;
  if (!created?.itemId) throw new DataError('Word creation did not persist');
  // The insert is acknowledged — return the word straight from what we sent.
  // (Reading the row back raced the gateway's eventual consistency and used
  // to throw after a SUCCESSFUL insert; the caller's catch then silently
  // dropped a saved word from the UI until a full refresh found it again.)
  const createdWord: LearningWord = {
    ...row,
    id: created.itemId,
    userId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await logActivity(userId, {
    type: input.source === 'ai' ? 'word_added_ai' : 'word_added',
    wordId: createdWord.id,
    languageCode: createdWord.languageCode,
    detail: createdWord.word,
  });
  return createdWord;
}

export async function updateWord(userId: string, id: string, patch: Partial<LearningWord>, opts: { quiet?: boolean } = {}): Promise<LearningWord> {
  // The get-by-id read can briefly return a hollow row (ItemId present,
  // data fields still empty — the gateway's read race). Spreading that
  // into the update would wipe the real row's fields with empty strings,
  // so a hollow read is retried once, then refused outright.
  let prev = await getWord(userId, id);
  if (!prev || !prev.word || !prev.languageCode || !prev.learningDate) {
    await settle();
    prev = await getWord(userId, id);
  }
  if (!prev || !prev.word || !prev.languageCode || !prev.learningDate) {
    throw new DataError('Could not read the word to update — try again in a moment');
  }
  const next: LearningWord = { ...prev, updatedAt: new Date().toISOString() };

  if (patch.word !== undefined) next.word = normalize(patch.word) || prev.word;
  if (patch.meaning !== undefined) next.meaning = normalize(patch.meaning) || prev.meaning;
  for (const f of ['exampleSentence', 'sentenceTranslation', 'notes', 'topic'] as const) {
    if (patch[f] !== undefined) next[f] = normalize(patch[f]);
  }
  if (patch.difficulty) next.difficulty = patch.difficulty;
  if (patch.learningStatus) next.learningStatus = patch.learningStatus;
  if (patch.isFrequentlyForgotten !== undefined) next.isFrequentlyForgotten = Boolean(patch.isFrequentlyForgotten);
  // The learning date is intentionally immutable from ordinary edits.
  if (patch.learningDate && isValidDateStr(patch.learningDate)) next.learningDate = patch.learningDate;
  if (patch.srsStreak !== undefined) next.srsStreak = Math.max(0, Math.floor(patch.srsStreak) || 0);
  if (patch.cefrLevel && patch.cefrLevel !== next.cefrLevel) {
    if (!isCefrLevel(patch.cefrLevel)) throw new DataError('Invalid CEFR level');
    next.cefrLevel = patch.cefrLevel;
  }
  if (patch.letterKey && patch.letterKey !== next.letterKey) {
    const lang = getLanguage(next.languageCode);
    if (!lang || !isValidLetter(lang, patch.letterKey)) {
      throw new DataError(`"${patch.letterKey}" is not in the ${lang ? lang.name : 'target'} alphabet`);
    }
    next.letterKey = patch.letterKey;
  }

  await data.words.update(id, {
    languageCode: next.languageCode,
    cefrLevel: next.cefrLevel,
    letterKey: next.letterKey,
    word: next.word,
    meaning: next.meaning,
    exampleSentence: next.exampleSentence,
    sentenceTranslation: next.sentenceTranslation,
    difficulty: next.difficulty,
    learningStatus: next.learningStatus,
    notes: next.notes,
    topic: next.topic,
    learningDate: next.learningDate,
    isFrequentlyForgotten: next.isFrequentlyForgotten,
    srsStreak: next.srsStreak,
  });
  // Quiet writes (the topic organizer's bulk pass) skip the activity log —
  // sorting three hundred words must not flood Recent activity.
  if (!opts.quiet) {
    await logActivity(userId, { type: 'word_updated', wordId: next.id, languageCode: next.languageCode, detail: next.word });
    // A learned mark is its own milestone — log it separately so Recent
    // activity tells the real story (the key + meta icon already exist).
    if (next.learningStatus === 'learned' && prev.learningStatus !== 'learned') {
      await logActivity(userId, { type: 'word_learned', wordId: next.id, languageCode: next.languageCode, detail: next.word });
    }
  }
  return next;
}

export async function deleteWord(userId: string, id: string): Promise<LearningWord> {
  const removed = await getWord(userId, id);
  if (!removed) throw new DataError('Word not found');
  await data.words.delete(id);
  // Batch the review cleanup — parallel deletes beat a sequential loop.
  const reviews = await data.reviews.list(userId);
  await Promise.all(reviews.filter((r) => r.wordId === id).map((r) => data.reviews.delete(r.id)));
  // The word is being removed, so its id can never be resolved back to a
  // language after the fact — the languageCode on the entry itself is what
  // keeps the deletion attributable in Recent activity.
  await logActivity(userId, { type: 'word_deleted', wordId: removed.id, languageCode: removed.languageCode, detail: removed.word });
  return removed;
}

// ------------------------------------------------------------------ reviews

export async function readReviews(userId: string): Promise<WordReview[]> {
  return (await data.reviews.list(userId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function latestReviewMap(reviews: WordReview[]): Map<string, WordReview> {
  const map = new Map<string, WordReview>();
  for (const r of reviews) {
    const prev = map.get(r.wordId);
    if (!prev || r.createdAt > prev.createdAt) map.set(r.wordId, r);
  }
  return map;
}

export async function createReview(userId: string, timeZone: string, srs: AppSettings['srs'], input: {
  wordId: string;
  rating: RecallRating;
  word: LearningWord;
}): Promise<{ review: WordReview; word: LearningWord }> {
  const { wordId, rating } = input;
  const word = input.word;
  const today = todayInTZ(timeZone);
  const { intervalDays, streak } = nextReview(rating, word.srsStreak || 0, srs);
  const nextDate = addDaysStr(today, intervalDays);
  const reviewRow = {
    wordId,
    rating,
    // Gateway DateTime fields require full ISO timestamps, not date-only strings.
    reviewedAt: `${today}T00:00:00.000Z`,
    nextReviewAt: `${nextDate}T00:00:00.000Z`,
  };
  const created = await data.reviews.create(reviewRow);
  const updated: LearningWord = { ...word, srsStreak: streak, updatedAt: new Date().toISOString() };
  await data.words.update(wordId, { srsStreak: streak });
  await logActivity(userId, { type: 'review', wordId, languageCode: word.languageCode, detail: word.word });
  const review: WordReview = {
    id: created?.itemId ?? '',
    userId,
    wordId,
    rating,
    reviewedAt: reviewRow.reviewedAt,
    nextReviewAt: reviewRow.nextReviewAt,
    createdAt: new Date().toISOString(),
  };
  return { review, word: updated };
}

// ------------------------------------------------------------ notifications

export async function readNotifications(userId: string): Promise<AppNotification[]> {
  return (await data.notifications.list(userId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createNotification(userId: string, input: {
  type: NotificationType;
  title: string;
  message: string;
  key?: string;
}): Promise<AppNotification | null> {
  const items = await data.notifications.list(userId);
  if (input.key && items.some((n) => n.key === input.key)) return null;
  await data.notifications.create({
    type: input.type,
    title: input.title,
    message: input.message,
    key: input.key ?? null,
    isRead: false,
  });
  return readNotifications(userId).then((all) => all.find((n) => n.key === input.key) ?? null);
}

export async function markAllNotificationsRead(userId: string): Promise<AppNotification[]> {
  const items = await data.notifications.list(userId);
  // Batch the updates — unread ones are few, so parallel calls beat a loop.
  await Promise.all(items.filter((n) => !n.isRead).map((n) => data.notifications.update(n.id, { isRead: true })));
  return readNotifications(userId);
}

// ----------------------------------------------------------------- activity

export async function logActivity(userId: string, input: {
  type: ActivityType;
  wordId?: string | null;
  /** The learning language the entry belongs to — omitted only for
   *  language-neutral system entries. */
  languageCode?: string;
  detail?: string;
}): Promise<void> {
  await data.activity.create({
    type: input.type,
    wordId: input.wordId ?? null,
    languageCode: input.languageCode ?? '',
    detail: input.detail ?? '',
    at: new Date().toISOString(),
  });
}

export async function readActivity(userId: string, limit = 12): Promise<ActivityEntry[]> {
  const items = await data.activity.list(userId);
  // Never trust gateway list order — sort explicitly, newest first.
  return items.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')).slice(-limit).reverse();
}

// ------------------------------------------------------------- my words pool

export async function readWordPool(): Promise<PoolWord[]> {
  return data.wordPool.list();
}

export async function createPoolWord(input: Omit<PoolWord, 'id' | 'addedAt'>): Promise<PoolWord> {
  const res = await data.wordPool.create(input);
  return { ...input, id: res.itemId ?? '', addedAt: new Date().toISOString() };
}

export async function updatePoolWord(id: string, patch: Partial<PoolWord>): Promise<void> {
  await data.wordPool.update(id, patch);
}

export async function deletePoolWord(id: string): Promise<void> {
  await data.wordPool.delete(id);
}

// ------------------------------------------------------------- grammar content

export interface GrammarChapterContent {
  language: string;
  titleDe: string;
  titleEn: string;
  titleBn: string;
  contentMd: string;
  isPublished: boolean;
  updatedAt: string;
}

/** One language version of a chapter's textbook content — the ordered parts
 *  joined into one markdown body; null when that version isn't written yet.
 *  Shared read (any signed-in learner). */
export async function readGrammarChapterContent(topicId: string, chapterSlug: string, language: string): Promise<GrammarChapterContent | null> {
  const parts = await data.grammarChapters.listParts(topicId, chapterSlug, language);
  if (parts.length === 0) return null;
  const head = parts[0];
  return {
    language: head.language,
    titleDe: head.titleDe,
    titleEn: head.titleEn,
    titleBn: head.titleBn,
    contentMd: parts.map((p) => p.contentMd).join(''),
    isPublished: parts.some((p) => p.isPublished),
    updatedAt: parts.reduce((latest, p) => (p.updatedAt > latest ? p.updatedAt : latest), parts[0].updatedAt),
  };
}

export interface GrammarChapterContentInput {
  chapterNumber: number;
  titleDe: string;
  titleEn: string;
  titleBn: string;
  contentMd: string;
  isPublished: boolean;
}

/** UTF-8 byte length of a string. */
function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Split markdown into chunks under maxBytes of UTF-8 each (the gateway
 * truncates bigger write bodies), preferring paragraph boundaries and never
 * splitting a multi-byte character or a markdown table row.
 *
 * Lossless: the reader joins the stored parts with '', so the '\n\n' that
 * separates two blocks must ride INSIDE a part — a forced push that dropped
 * it would fuse the blocks when the chapter is reassembled (a heading would
 * swallow the next paragraph). The separator therefore travels inside the
 * byte budget: prefixed to the first fragment of whatever follows a push.
 */
export function splitMarkdownToParts(markdown: string, maxBytes = 300): string[] {
  const blocks = markdown.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  if (blocks.length === 0) return markdown.trim() ? [markdown] : [];
  const parts: string[] = [];
  let current = '';
  for (const block of blocks) {
    const separator = current ? '\n\n' : '';
    if (byteLength(`${current}${separator}${block}`) <= maxBytes) {
      current = `${current}${separator}${block}`;
      continue;
    }
    // Cannot merge into `current` — push it and carry the separator on what
    // comes next instead of dropping it.
    if (current) parts.push(current);
    if (byteLength(block) > maxBytes) {
      // Oversized block: hard-cut on whitespace, then on codepoint-safe
      // boundaries; the separator rides on the very first fragment.
      const lines = block.split('\n');
      let piece = '';
      for (let i = 0; i < lines.length; i++) {
        const chunk = i === 0 ? `${separator}${lines[0]}` : lines[i];
        if (piece && byteLength(`${piece}\n${chunk}`) > maxBytes) {
          parts.push(piece);
          piece = chunk;
        } else {
          piece = piece ? `${piece}\n${chunk}` : chunk;
        }
      }
      // Still too big (one enormous line): slice on a codepoint-safe boundary.
      while (byteLength(piece) > maxBytes) {
        let cut = maxBytes;
        const bytes = new TextEncoder().encode(piece);
        while (cut > 0 && (bytes[cut] & 0xC0) === 0x80) cut -= 1;
        parts.push(new TextDecoder().decode(bytes.slice(0, cut)));
        piece = new TextDecoder().decode(bytes.slice(cut));
      }
      current = piece;
    } else {
      current = `${separator}${block}`;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** Create or update the content for (topic, chapter, language): the markdown
 *  is chunked under the gateway's write-size limit and stored as ordered
 *  parts (one row per chunk) — extra old parts are removed, and surplus
 *  chunks beyond the replaceable range are blanked so nothing stale leaks
 *  through. Returns the number of parts written. */
export async function saveGrammarChapterContent(topicId: string, chapterSlug: string, language: string, input: GrammarChapterContentInput, onProgress?: (written: number, total: number) => void): Promise<number> {
  const parts = await data.grammarChapters.listParts(topicId, chapterSlug, language);
  const chunks = splitMarkdownToParts(input.contentMd);
  if (chunks.length === 0) return 0;
  const byIndex = new Map(parts.map((p) => [p.partIndex, p]));
  const maxIndex = parts.length > 0 ? parts.reduce((m, p) => Math.max(m, p.partIndex), 0) : -1;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // Adaptive pacing against the WAF's write temper: it tolerates a couple
  // of writes, then blocks everything for minutes. The pace starts quick
  // and, the moment a drop is seen, slows down hard and only recovers
  // gradually — retries get progressively longer backoffs (up to 60s) so a
  // blocked window can't kill the chapter.
  let paceMs = 900;
  let written = 0;
  for (let i = 0; i < chunks.length; i++) {
    const payload = {
      topicId, chapterSlug, language,
      chapterNumber: input.chapterNumber,
      partIndex: i,
      titleDe: input.titleDe,
      titleEn: input.titleEn,
      titleBn: input.titleBn,
      contentMd: chunks[i],
      isPublished: input.isPublished,
    };
    const existing = byIndex.get(i);
    let lastErr: unknown = null;
    let ok = false;
    let attempts = 0;
    for (const delay of [0, 3000, 10000, 30000, 60000]) {
      if (delay) await sleep(delay);
      attempts += 1;
      try {
        const existingRow = byIndex.get(i);
        if (existingRow?.id) {
          await data.grammarChapters.update(existingRow.id, payload);
        } else {
          await data.grammarChapters.create(payload);
        }
        ok = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!ok) throw lastErr ?? new Error('part write failed');
    written += 1;
    onProgress?.(written, chunks.length);
    paceMs = attempts > 1 ? Math.max(paceMs, 20000) : Math.max(900, Math.floor(paceMs / 2));
    if (i < chunks.length - 1) await sleep(paceMs);
  }
  // Surplus parts beyond the new chunk count: delete when allowed (owner),
  // otherwise blank them so the reader never shows stale text.
  for (let i = chunks.length; i <= maxIndex; i++) {
    const stale = byIndex.get(i);
    if (!stale?.id) continue;
    try {
      await data.grammarChapters.delete(stale.id);
    } catch {
      await data.grammarChapters.update(stale.id, { ...stale, contentMd: '', isPublished: false });
    }
    await sleep(400);
  }
  return written;
}

// ------------------------------------------------------------- subscription

/** The account's subscription row, null when the account never purchased or
 *  the schema isn't provisioned yet (billing not synced to this environment)
 *  — until the webhook pipeline exists, the trial clock decides everything. */
export async function readSubscription(): Promise<SubscriptionRecord | null> {
  try {
    return await data.subscriptions.get();
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- opposite pairs

/** The learner's saved opposite pairs — owner-scoped by the gateway's RLS,
 *  newest first. */
export async function readOppositePairs(): Promise<OppositePairRecord[]> {
  return (await data.oppositePairs.list())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Persist one generated pair into the learner's saved opposites — it lives
 *  on the Opposite words page, never in My words or the vocabulary. */
export async function createOppositePair(input: Omit<OppositePairRecord, 'id' | 'createdAt'>): Promise<OppositePairRecord> {
  const res = await data.oppositePairs.create(input);
  return { ...input, id: res.itemId ?? '', createdAt: new Date().toISOString() };
}

export async function deleteOppositePair(id: string): Promise<void> {
  await data.oppositePairs.delete(id);
}

// ---------------------------------------------------------------- feedback

/** Submit a note from the public landing site — the schema's WRITE security
 *  is Public, so this works with or without a signed-in session. */
export async function submitFeedback(input: { name: string; email: string; type: string; message: string }): Promise<void> {
  await data.feedback.create(input);
}

/** Every submission, newest first — the Profile feedback inbox. */
export async function readFeedback(): Promise<FeedbackRecord[]> {
  return data.feedback.list();
}

// ----------------------------------------------------------------- derived

export async function overviewStatsFor(
  userId: string,
  languageCode: string,
  timeZone: string,
  settings: AppSettings,
  /** Already-loaded words for this language — skips the words read entirely. */
  preloadedWords?: LearningWord[],
): Promise<OverviewStats> {
  const today = todayInTZ(timeZone);
  const words = preloadedWords ?? await readWords(userId, { language: languageCode });
  const reviews = await readReviews(userId);
  const latest = latestReviewMap(reviews);
  const queue = buildQueue(words, latest, today);

  const activityDates = new Set<string>();
  for (const w of words) activityDates.add(w.learningDate);
  const mine = new Set(words.map((w) => w.id));
  for (const r of reviews) {
    if (mine.has(r.wordId) && r.reviewedAt) activityDates.add(r.reviewedAt);
  }
  // Study time is per-language now: only this language's buckets count,
  // so switching languages shows that language's own study time. The
  // pre-per-language `_legacy` buckets stay stored but show nowhere.
  const langStudy = settings.studyTime?.[languageCode] ?? {};
  const totalStudy = Object.values(langStudy).reduce((s, v) => s + (v || 0), 0);

  return {
    today,
    totalWords: words.length,
    learnedWords: words.filter((w) => w.learningStatus === 'learned').length,
    wordsToday: words.filter((w) => w.learningDate === today).length,
    queue,
    streak: computeStreak(activityDates, today),
    studyTodaySec: langStudy[today] || 0,
    studyTotalSec: totalStudy,
    dailyGoal: settings.dailyGoal,
  };
}

/** System notifications generated from real data — deduped per day per key. */
export async function ensureDailyNotifications(userId: string, languageCode: string, timeZone: string, settings: AppSettings, preloadedWords?: LearningWord[]): Promise<void> {
  const stats = await overviewStatsFor(userId, languageCode, timeZone, settings, preloadedWords);
  const dueCount = stats.queue.filter((q) => q.reason === 'due' || q.reason === 'forgotten').length;
  if (dueCount > 0) {
    await createNotification(userId, {
      type: 'review_reminder',
      title: `${dueCount} word${dueCount === 1 ? '' : 's'} due for review`,
      message: 'Your review queue has words waiting. A short session keeps them fresh.',
      key: `due:${languageCode}:${stats.today}`,
    });
  }
  const milestones = [3, 7, 14, 30, 60, 100];
  if (milestones.includes(stats.streak)) {
    await createNotification(userId, {
      type: 'streak',
      title: `${stats.streak}-day learning streak`,
      message: `You have learned or reviewed something every day for ${stats.streak} days.`,
      key: `streak:${stats.streak}:${stats.today}`,
    });
  }
}

// --------------------------------------------------------------- data tools

export async function exportAllData(): Promise<string> {
  const out = {
    exportedAt: new Date().toISOString(),
    collections: {
      profile: await readProfile(),
      languages: await data.languages.list(''),
      words: await data.words.list(''),
      reviews: await data.reviews.list(''),
      notifications: await data.notifications.list(''),
      activity: await data.activity.list(''),
      settings: await readSettings(),
    },
  };
  return JSON.stringify(out, null, 2);
}

/** The DESTRUCTIVE "Delete everything" button was removed from Settings —
 *  there is intentionally no UI path left that wipes a user's account data. */

/**
 * Explicit demo mode (Settings → Learning): realistic German A1 samples
 * spread over the last three days plus some review history. Never automatic.
 */
export async function seedDemoData(userId: string, timeZone: string): Promise<void> {
  const today = todayInTZ(timeZone);
  const days = [0, -1, -2].map((d) => addDaysStr(today, d));
  const mine = await readLanguages(userId);
  if (!mine.some((l) => l.languageCode === 'de')) await addLanguage(userId, 'de');

  const samples = [
    { letter: 'A', word: 'der Apfel', meaning: 'apple / আপেল', example: 'Ich esse einen Apfel.', translation: 'I am eating an apple.', difficulty: 'easy', forgotten: false, status: 'learned', day: 0 },
    { letter: 'A', word: 'die Arbeit', meaning: 'work / কাজ', example: 'Ich gehe zur Arbeit.', translation: 'I am going to work.', difficulty: 'hard', forgotten: true, status: 'learning', day: 0 },
    { letter: 'B', word: 'die Banana', meaning: 'banana / কলা', example: 'Die Banana ist gelb.', translation: 'The banana is yellow.', difficulty: 'easy', forgotten: false, status: 'not_learned', day: 0 },
    { letter: 'B', word: 'das Buch', meaning: 'book / বই', example: 'Ich lese ein Buch.', translation: 'I am reading a book.', difficulty: 'medium', forgotten: false, status: 'learning', day: 1 },
    { letter: 'B', word: 'bitte', meaning: 'please / অনুগ্রহ করে', example: 'Ein Wasser, bitte.', translation: 'A water, please.', difficulty: 'easy', forgotten: false, status: 'learned', day: 1 },
    { letter: 'D', word: 'danke', meaning: 'thank you / ধন্যবাদ', example: 'Danke für deine Hilfe.', translation: 'Thank you for your help.', difficulty: 'easy', forgotten: false, status: 'learned', day: 1 },
    { letter: 'H', word: 'das Haus', meaning: 'house / বাড়ি', example: 'Das Haus ist groß.', translation: 'The house is big.', difficulty: 'medium', forgotten: true, status: 'learning', day: 2 },
    { letter: 'W', word: 'das Wasser', meaning: 'water / জল', example: 'Ich trinke Wasser.', translation: 'I drink water.', difficulty: 'easy', forgotten: false, status: 'not_learned', day: 2 },
  ] as const;

  const [allWords, poolRows] = await Promise.all([
    data.words.list(''),
    data.wordPool.list().catch(() => []),
  ]);
  for (const s of samples) {
    // The one-duplicate rule covers demo data too: a sample that exists
    // anywhere in the vocabulary (any level or letter) or in My words is
    // skipped — demo seeding can never create a second copy.
    if (findExistingCapture(s.word, 'de', allWords, poolRows)) continue;
    const created = await createWord(userId, timeZone, {
      languageCode: 'de',
      cefrLevel: 'A1',
      letterKey: s.letter,
      word: s.word,
      meaning: s.meaning,
      exampleSentence: s.example,
      sentenceTranslation: s.translation,
      difficulty: s.difficulty,
      isFrequentlyForgotten: s.forgotten,
      learningStatus: s.status,
      notes: '',
      learningDate: days[s.day],
    });
    if (s.word === 'bitte' || s.word === 'danke') {
      const settings = await readSettings();
      await createReview(userId, timeZone, settings.srs, { wordId: created.id, rating: 'good', word: created });
    }
  }
  await logActivity(userId, { type: 'system', detail: 'Demo data loaded' });
}

export { isPersistent };
