/**
 * Data access layer — the only module that knows the persistence schema.
 * Every user-owned record is scoped by userId; every mutation emits the bus
 * 'data' event so the shell and active page can refresh.
 *
 * Collections (single JSON docs): profile, settings, languages, words,
 * reviews, notifications, activity, session.
 */
import { getAdapter } from './storage.js';
import { bus } from '../bus.js';
import {
  todayInTZ, addDays, diffDays, computeStreak,
  isValidTimeZone, isValidDateStr, localTimeZone,
} from '../utils/dates.js';
import { nextReview, queueReason, SRS_DEFAULTS, QUEUE_REASONS } from '../utils/srs.js';
import { getLanguage, isCefrLevel, isValidLetter, getCefrLevel } from '../data/languages.js';

const K = {
  profile: 'profile',
  settings: 'settings',
  languages: 'languages',
  words: 'words',
  reviews: 'reviews',
  notifications: 'notifications',
  activity: 'activity',
  session: 'session',
};

const ACTIVITY_LIMIT = 300;
const REASON_ORDER = { forgotten: 0, due: 1, hard: 2, new: 3 };

// ---------------------------------------------------------------- utilities

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function emitChanged() {
  bus.emit('data');
}

// Small read caches so a single refresh cycle doesn't re-JSON.parse large
// collections seven times. Invalidated on every write.
const cache = { words: null, reviews: null };

export function clearCache() {
  cache.words = null;
  cache.reviews = null;
}

async function readCol(key) {
  const a = getAdapter();
  if (key === K.words) {
    if (!cache.words) cache.words = (await a.read(K.words)) || [];
    return cache.words;
  }
  if (key === K.reviews) {
    if (!cache.reviews) cache.reviews = (await a.read(K.reviews)) || [];
    return cache.reviews;
  }
  return (await a.read(key)) || [];
}

async function writeCol(key, value) {
  const a = getAdapter();
  await a.write(key, value);
  if (key === K.words) cache.words = value;
  if (key === K.reviews) cache.reviews = value;
  emitChanged();
}

export class DataError extends Error {}

// ------------------------------------------------------------------ session

export async function signIn() {
  await getAdapter().write(K.session, { signedInAt: new Date().toISOString() });
}
export async function signOut() {
  await getAdapter().remove(K.session);
}
export async function hasSession() {
  return Boolean(await getAdapter().read(K.session));
}

// ------------------------------------------------------------------ profile

export async function getProfile() {
  return getAdapter().read(K.profile);
}

/**
 * Creates the local account. Validates the timezone; email is optional.
 */
export async function createProfile({ displayName, email, supportLanguage = 'en', timeZone } = {}) {
  const tz = timeZone && isValidTimeZone(timeZone) ? timeZone : localTimeZone();
  const now = new Date().toISOString();
  const profile = {
    id: uid(),
    displayName: (displayName || '').trim() || 'Learner',
    email: (email || '').trim(),
    avatarUrl: null,
    timeZone: tz,
    preferredSupportLanguage: supportLanguage,
    createdAt: now,
    updatedAt: now,
  };
  await getAdapter().write(K.profile, profile);
  await createNotification({
    type: 'system',
    title: 'Welcome to Lexio',
    message: `Your ${getSupportName(supportLanguage)} workspace is ready. Start by adding a word today.`,
    key: 'welcome',
  });
  emitChanged();
  return profile;
}

function getSupportName(code) {
  return { en: 'English', bn: 'Bengali', hi: 'Hindi', es: 'Spanish', ar: 'Arabic' }[code] || 'English';
}

const PROFILE_FIELDS = ['displayName', 'email', 'avatarUrl', 'timeZone', 'preferredSupportLanguage'];

export async function updateProfile(patch) {
  const profile = await getProfile();
  if (!profile) throw new DataError('No profile');
  const next = { ...profile, updatedAt: new Date().toISOString() };
  for (const f of PROFILE_FIELDS) {
    if (f in patch) {
      if (f === 'timeZone' && patch.timeZone && !isValidTimeZone(patch.timeZone)) {
        throw new DataError(`"${patch.timeZone}" is not a valid IANA timezone`);
      }
      next[f] = patch[f];
    }
  }
  await getAdapter().write(K.profile, next);
  emitChanged();
  return next;
}

// ----------------------------------------------------------------- settings

const SETTINGS_DEFAULTS = Object.freeze({
  theme: 'system',            // 'light' | 'dark' | 'system'
  dailyGoal: 5,               // words per day, drives the Today panel
  levelTargets: {},           // { A1: 300, ... } optional per-level word targets
  srs: { ...SRS_DEFAULTS },
  expandedLevels: [],         // sidebar accordion state (persisted per user)
  expandedDates: {},          // { 'de|A1|A': ['2026-12-19', ...] }
  studyTime: {},              // { 'YYYY-MM-DD': seconds } — actually tracked
  updatedAt: null,
});

export async function getSettings() {
  const s = (await getAdapter().read(K.settings)) || {};
  return {
    ...SETTINGS_DEFAULTS,
    ...s,
    srs: { ...SRS_DEFAULTS, ...(s.srs || {}) },
    levelTargets: { ...(s.levelTargets || {}) },
    expandedDates: { ...(s.expandedDates || {}) },
    studyTime: { ...(s.studyTime || {}) },
  };
}

export async function updateSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await getAdapter().write(K.settings, next);
  emitChanged();
  return next;
}

/** Called by the study-time tracker while the tab is actually visible. */
export async function addStudySeconds(seconds, todayStr) {
  if (!seconds) return;
  const s = await getSettings();
  s.studyTime = { ...s.studyTime, [todayStr]: (s.studyTime[todayStr] || 0) + seconds };
  s.updatedAt = new Date().toISOString();
  await getAdapter().write(K.settings, s);
  emitChanged();
}

// --------------------------------------------------------------- languages

export async function listLanguages() {
  const profile = await requireProfile();
  const langs = (await getAdapter().read(K.languages)) || [];
  return langs
    .filter((l) => l.userId === profile.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addLanguage(code) {
  const config = getLanguage(code);
  if (!config) throw new DataError(`Unknown language "${code}"`);
  const profile = await requireProfile();
  const langs = (await getAdapter().read(K.languages)) || [];
  const existing = langs.find((l) => l.userId === profile.id && l.languageCode === code);
  if (existing) return existing;
  const record = {
    id: uid(),
    userId: profile.id,
    languageCode: code,
    languageName: config.name,
    alphabetConfig: config.alphabet,
    isActive: langs.filter((l) => l.userId === profile.id).length === 0,
    createdAt: new Date().toISOString(),
  };
  langs.push(record);
  await getAdapter().write(K.languages, langs);
  emitChanged();
  return record;
}

export async function setActiveLanguage(code) {
  const profile = await requireProfile();
  const langs = (await getAdapter().read(K.languages)) || [];
  const mine = langs.filter((l) => l.userId === profile.id);
  const target = mine.find((l) => l.languageCode === code);
  if (!target) throw new DataError(`Language "${code}" is not set up for this account`);
  let changed = false;
  for (const l of mine) {
    const next = l.languageCode === code;
    if (l.isActive !== next) { l.isActive = next; changed = true; }
  }
  if (changed) await getAdapter().write(K.languages, langs);
  emitChanged();
}

export async function getActiveLanguage() {
  const mine = await listLanguages();
  return mine.find((l) => l.isActive) || mine[0] || null;
}

// -------------------------------------------------------------------- words

function normalizeText(s) {
  return (s || '').toString().trim();
}

/**
 * Lists words, newest learning date first. Filter fields are all optional:
 * language, level, letter, status, difficulty, forgotten (bool),
 * q (text search across word/meaning/example/notes), dateFrom, dateTo, ids.
 */
export async function listWords(filter = {}) {
  const profile = await requireProfile();
  let words = await readCol(K.words);
  words = words.filter((w) => w.userId === profile.id);

  if (filter.language) words = words.filter((w) => w.languageCode === filter.language);
  if (filter.level) words = words.filter((w) => w.cefrLevel === filter.level);
  if (filter.letter) words = words.filter((w) => w.letterKey === filter.letter);
  if (filter.status) words = words.filter((w) => w.learningStatus === filter.status);
  if (filter.difficulty) words = words.filter((w) => w.difficulty === filter.difficulty);
  if (typeof filter.forgotten === 'boolean') words = words.filter((w) => w.isFrequentlyForgotten === filter.forgotten);
  if (Array.isArray(filter.ids)) {
    const set = new Set(filter.ids);
    words = words.filter((w) => set.has(w.id));
  }
  if (filter.dateFrom && isValidDateStr(filter.dateFrom)) words = words.filter((w) => w.learningDate >= filter.dateFrom);
  if (filter.dateTo && isValidDateStr(filter.dateTo)) words = words.filter((w) => w.learningDate <= filter.dateTo);
  if (filter.q) {
    const q = filter.q.toLowerCase();
    words = words.filter((w) =>
      [w.word, w.meaning, w.exampleSentence, w.notes]
        .some((f) => (f || '').toLowerCase().includes(q))
    );
  }

  return words.sort((a, b) =>
    b.learningDate.localeCompare(a.learningDate) || (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

export async function getWord(id) {
  const words = await readCol(K.words);
  return words.find((w) => w.id === id) || null;
}

/**
 * Soft duplicate check: same word text within the same level + letter.
 * Used by the form to warn; never blocks saving.
 */
export async function findDuplicate({ languageCode, cefrLevel, letterKey, word, excludeId } = {}) {
  const profile = await requireProfile();
  const needle = normalizeText(word).toLowerCase();
  if (!needle) return null;
  const words = await readCol(K.words);
  return words.find((w) =>
    w.userId === profile.id &&
    w.languageCode === languageCode &&
    w.cefrLevel === cefrLevel &&
    w.letterKey === letterKey &&
    w.id !== excludeId &&
    w.word.toLowerCase() === needle
  ) || null;
}

export async function createWord(data) {
  const profile = await requireProfile();
  const lang = getLanguage(data.languageCode);
  if (!lang) throw new DataError('Unknown learning language');
  if (!isCefrLevel(data.cefrLevel)) throw new DataError('Invalid CEFR level');
  if (!isValidLetter(lang, data.letterKey)) throw new DataError(`"${data.letterKey}" is not in the ${lang.name} alphabet`);
  if (!normalizeText(data.word)) throw new DataError('The word is required');
  if (!normalizeText(data.meaning)) throw new DataError('The meaning is required');

  const today = todayInTZ(profile.timeZone);
  const learningDate = data.learningDate && isValidDateStr(data.learningDate) ? data.learningDate : today;
  const now = new Date().toISOString();
  const record = {
    id: uid(),
    userId: profile.id,
    languageCode: data.languageCode,
    cefrLevel: data.cefrLevel,
    letterKey: data.letterKey,
    word: normalizeText(data.word),
    meaning: normalizeText(data.meaning),
    exampleSentence: normalizeText(data.exampleSentence),
    sentenceTranslation: normalizeText(data.sentenceTranslation),
    difficulty: ['easy', 'medium', 'hard'].includes(data.difficulty) ? data.difficulty : 'medium',
    isFrequentlyForgotten: Boolean(data.isFrequentlyForgotten),
    learningStatus: ['not_learned', 'learning', 'learned'].includes(data.learningStatus) ? data.learningStatus : 'not_learned',
    notes: normalizeText(data.notes),
    learningDate,
    srsStreak: 0,
    createdAt: now,
    updatedAt: now,
  };
  const words = await readCol(K.words);
  words.push(record);
  await writeCol(K.words, words);
  await logActivity({ type: 'word_added', wordId: record.id, detail: record.word });
  return record;
}

export async function updateWord(id, patch) {
  const profile = await requireProfile();
  const words = await readCol(K.words);
  const idx = words.findIndex((w) => w.id === id && w.userId === profile.id);
  if (idx === -1) throw new DataError('Word not found');
  const prev = words[idx];
  const next = { ...prev, updatedAt: new Date().toISOString() };

  if ('word' in patch) next.word = normalizeText(patch.word) || prev.word;
  if ('meaning' in patch) next.meaning = normalizeText(patch.meaning) || prev.meaning;
  for (const f of ['exampleSentence', 'sentenceTranslation', 'notes']) {
    if (f in patch) next[f] = normalizeText(patch[f]);
  }
  if ('difficulty' in patch && ['easy', 'medium', 'hard'].includes(patch.difficulty)) next.difficulty = patch.difficulty;
  if ('learningStatus' in patch && ['not_learned', 'learning', 'learned'].includes(patch.learningStatus)) next.learningStatus = patch.learningStatus;
  if ('cefrLevel' in patch && patch.cefrLevel !== next.cefrLevel) {
    if (!isCefrLevel(patch.cefrLevel)) throw new DataError('Invalid CEFR level');
    next.cefrLevel = patch.cefrLevel;
  }
  if ('letterKey' in patch && patch.letterKey !== next.letterKey) {
    const lang = getLanguage(next.languageCode);
    if (!lang || !isValidLetter(lang, patch.letterKey)) {
      throw new DataError(`"${patch.letterKey}" is not in the ${lang ? lang.name : 'target'} alphabet`);
    }
    next.letterKey = patch.letterKey;
  }
  if ('isFrequentlyForgotten' in patch) next.isFrequentlyForgotten = Boolean(patch.isFrequentlyForgotten);
  // The learning date is intentionally immutable from ordinary edits — a
  // word never silently moves to another day (spec data rule).
  if ('learningDate' in patch && isValidDateStr(patch.learningDate)) next.learningDate = patch.learningDate;
  if ('srsStreak' in patch) next.srsStreak = Math.max(0, Number(patch.srsStreak) || 0);

  words[idx] = next;
  await writeCol(K.words, words);
  await logActivity({ type: 'word_updated', wordId: next.id, detail: next.word });
  return { prev, word: next };
}

export async function deleteWord(id) {
  const profile = await requireProfile();
  const words = await readCol(K.words);
  const idx = words.findIndex((w) => w.id === id && w.userId === profile.id);
  if (idx === -1) throw new DataError('Word not found');
  const [removed] = words.splice(idx, 1);
  await writeCol(K.words, words);

  const reviews = await readCol(K.reviews).then((r) => r.filter((rv) => rv.wordId !== id));
  await writeCol(K.reviews, reviews);
  await logActivity({ type: 'word_deleted', detail: removed.word });
  return removed;
}

// ------------------------------------------------------------------ reviews

export async function listReviews(filter = {}) {
  const profile = await requireProfile();
  let reviews = await readCol(K.reviews);
  reviews = reviews.filter((r) => r.userId === profile.id);
  if (Array.isArray(filter.wordIds)) {
    const set = new Set(filter.wordIds);
    reviews = reviews.filter((r) => set.has(r.wordId));
  }
  return reviews.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** Map of wordId -> most recent review. */
export async function latestReviews() {
  const reviews = await listReviews();
  const map = new Map();
  for (const r of reviews) {
    const prev = map.get(r.wordId);
    if (!prev || r.createdAt > prev.createdAt) map.set(r.wordId, r);
  }
  return map;
}

export async function createReview({ wordId, rating }) {
  if (!['again', 'hard', 'good', 'easy'].includes(rating)) throw new DataError('Invalid recall rating');
  const profile = await requireProfile();
  const word = await getWord(wordId);
  if (!word || word.userId !== profile.id) throw new DataError('Word not found');
  const settings = await getSettings();
  const today = todayInTZ(profile.timeZone);
  const { intervalDays, streak } = nextReview(rating, word.srsStreak || 0, settings.srs);
  const now = new Date().toISOString();
  const review = {
    id: uid(),
    userId: profile.id,
    wordId,
    rating,
    reviewedAt: today,
    nextReviewAt: addDays(today, intervalDays),
    createdAt: now,
  };
  const reviews = await readCol(K.reviews);
  reviews.push(review);
  await writeCol(K.reviews, reviews);

  word.srsStreak = streak;
  word.updatedAt = now;
  const words = await readCol(K.words);
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx !== -1) words[idx] = word;
  await writeCol(K.words, words);

  await logActivity({ type: 'review', wordId, detail: word.word });
  return { review, word };
}

// ------------------------------------------------------------ notifications

export async function listNotifications() {
  const profile = await requireProfile();
  const items = (await getAdapter().read(K.notifications)) || [];
  return items
    .filter((n) => n.userId === profile.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Creates a notification unless one with the same key already exists. */
export async function createNotification({ type = 'system', title, message, key }) {
  const profile = await requireProfile();
  const items = (await getAdapter().read(K.notifications)) || [];
  if (key && items.some((n) => n.key === key)) return null;
  const record = {
    id: uid(),
    userId: profile.id,
    type, title, message,
    key: key || null,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  items.push(record);
  await getAdapter().write(K.notifications, items);
  emitChanged();
  return record;
}

export async function markAllNotificationsRead() {
  const profile = await requireProfile();
  const items = (await getAdapter().read(K.notifications)) || [];
  let changed = false;
  for (const n of items) {
    if (n.userId === profile.id && !n.isRead) { n.isRead = true; changed = true; }
  }
  if (changed) await getAdapter().write(K.notifications, items);
  emitChanged();
}

export async function unreadCount() {
  const items = await listNotifications();
  return items.filter((n) => !n.isRead).length;
}

// ----------------------------------------------------------------- activity

export async function logActivity({ type, wordId = null, detail = '' }) {
  const profile = await requireProfile();
  const items = (await getAdapter().read(K.activity)) || [];
  items.push({
    id: uid(),
    userId: profile.id,
    type, wordId, detail,
    at: new Date().toISOString(),
  });
  const trimmed = items.slice(-ACTIVITY_LIMIT);
  await getAdapter().write(K.activity, trimmed);
  emitChanged();
}

export async function listActivity(limit = 12) {
  const profile = await requireProfile();
  const items = (await getAdapter().read(K.activity)) || [];
  return items
    .filter((a) => a.userId === profile.id)
    .slice(-limit)
    .reverse();
}

// ----------------------------------------------------------------- derived

export function requireProfileSyncGuard(profile) {
  if (!profile) throw new DataError('No profile — sign in first');
  return profile;
}

async function requireProfile() {
  const profile = await getProfile();
  if (!profile) throw new DataError('No profile — sign in first');
  return profile;
}

/** { letterKey: count } for one level of one language. */
export async function countsByLetter(languageCode, level) {
  const words = await listWords({ language: languageCode, level });
  const counts = {};
  for (const w of words) counts[w.letterKey] = (counts[w.letterKey] || 0) + 1;
  return counts;
}

/** Per-level { words, learned } for one language. */
export async function levelStats(languageCode) {
  const words = await listWords({ language: languageCode });
  const byLevel = {};
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) byLevel[level] = { words: 0, learned: 0 };
  for (const w of words) {
    if (!byLevel[w.cefrLevel]) continue;
    byLevel[w.cefrLevel].words += 1;
    if (w.learningStatus === 'learned') byLevel[w.cefrLevel].learned += 1;
  }
  return byLevel;
}

/**
 * Everything the Overview needs, all computed from real saved records.
 * Streak scope: the active language (the dashboard is language-scoped).
 */
export async function overviewStats(languageCode, todayStr) {
  const settings = await getSettings();
  const words = await listWords({ language: languageCode });
  const latest = await latestReviews();

  const queue = [];
  for (const w of words) {
    const reason = queueReason(w, latest.get(w.id), todayStr);
    if (reason) queue.push({ word: w, reason });
  }
  queue.sort((a, b) =>
    (REASON_ORDER[a.reason] - REASON_ORDER[b.reason]) ||
    b.word.learningDate.localeCompare(a.word.learningDate)
  );

  const activityDates = new Set();
  for (const w of words) activityDates.add(w.learningDate);
  const reviews = await listReviews();
  const mine = new Set(words.map((w) => w.id));
  for (const r of reviews) {
    if (mine.has(r.wordId) && r.reviewedAt) activityDates.add(r.reviewedAt);
  }

  const totalStudy = Object.values(settings.studyTime || {}).reduce((s, v) => s + (v || 0), 0);

  return {
    today: todayStr,
    totalWords: words.length,
    learnedWords: words.filter((w) => w.learningStatus === 'learned').length,
    wordsToday: words.filter((w) => w.learningDate === todayStr).length,
    queue,
    streak: computeStreak(activityDates, todayStr),
    studyTodaySec: settings.studyTime?.[todayStr] || 0,
    studyTotalSec: totalStudy,
    dailyGoal: settings.dailyGoal,
  };
}

/**
 * System notifications generated from real data — once per day per key:
 * a review reminder when words are due, streak milestone celebrations.
 */
export async function ensureDailyNotifications(languageCode, todayStr) {
  const stats = await overviewStats(languageCode, todayStr);
  const dueCount = stats.queue.filter((q) => q.reason === 'due' || q.reason === 'forgotten').length;

  if (dueCount > 0) {
    await createNotification({
      type: 'review_reminder',
      title: `${dueCount} word${dueCount === 1 ? '' : 's'} due for review`,
      message: 'Your review queue has words waiting. A short session keeps them fresh.',
      key: `due:${languageCode}:${todayStr}`,
    });
  }
  const milestones = [3, 7, 14, 30, 60, 100];
  if (milestones.includes(stats.streak)) {
    await createNotification({
      type: 'streak',
      title: `${stats.streak}-day learning streak`,
      message: `You have learned or reviewed something every day for ${stats.streak} days.`,
      key: `streak:${stats.streak}:${todayStr}`,
    });
  }
}

// -------------------------------------------------------------- data tools

export async function exportData() {
  const a = getAdapter();
  const out = { exportedAt: new Date().toISOString(), collections: {} };
  for (const key of await a.keys()) {
    out.collections[key] = await a.read(key);
  }
  return out;
}

export async function clearAllData() {
  const a = getAdapter();
  for (const key of await a.keys()) await a.remove(key);
  clearCache();
  emitChanged();
}

/**
 * Explicit demo mode (Settings → Learning). Adds a small set of realistic
 * German A1 words spread over the last three days plus some review history.
 * Never runs automatically; never touches non-demo records.
 */
export async function seedDemoData() {
  const profile = await requireProfile();
  const today = todayInTZ(profile.timeZone);
  const days = [0, -1, -2].map((d) => addDays(today, d));

  const german = getLanguage('de');
  if (!german) throw new DataError('German language config missing');
  const mine = await listLanguages();
  if (!mine.some((l) => l.languageCode === 'de')) await addLanguage('de');

  const samples = [
    { letter: 'A', word: 'der Apfel', meaning: 'apple / আপেল', example: 'Ich esse einen Apfel.', translation: 'I am eating an apple.', difficulty: 'easy', status: 'learned', day: 0 },
    { letter: 'A', word: 'die Arbeit', meaning: 'work / কাজ', example: 'Ich gehe zur Arbeit.', translation: 'I am going to work.', difficulty: 'hard', forgotten: true, status: 'learning', day: 0 },
    { letter: 'B', word: 'die Banana', meaning: 'banana / কলা', example: 'Die Banana ist gelb.', translation: 'The banana is yellow.', difficulty: 'easy', status: 'not_learned', day: 0 },
    { letter: 'B', word: 'das Buch', meaning: 'book / বই', example: 'Ich lese ein Buch.', translation: 'I am reading a book.', difficulty: 'medium', status: 'learning', day: 1 },
    { letter: 'B', word: 'bitte', meaning: 'please / অনুগ্রহ করে', example: 'Ein Wasser, bitte.', translation: 'A water, please.', difficulty: 'easy', status: 'learned', day: 1 },
    { letter: 'D', word: 'danke', meaning: 'thank you / ধন্যবাদ', example: 'Danke für deine Hilfe.', translation: 'Thank you for your help.', difficulty: 'easy', status: 'learned', day: 1 },
    { letter: 'H', word: 'das Haus', meaning: 'house / বাড়ি', example: 'Das Haus ist groß.', translation: 'The house is big.', difficulty: 'medium', forgotten: true, status: 'learning', day: 2 },
    { letter: 'W', word: 'das Wasser', meaning: 'water / জল', example: 'Ich trinke Wasser.', translation: 'I drink water.', difficulty: 'easy', status: 'not_learned', day: 2 },
  ];

  for (const s of samples) {
    const existing = await findDuplicate({ languageCode: 'de', cefrLevel: 'A1', letterKey: s.letter, word: s.word });
    if (existing) continue;
    const word = await createWord({
      languageCode: 'de',
      cefrLevel: 'A1',
      letterKey: s.letter,
      word: s.word,
      meaning: s.meaning,
      exampleSentence: s.example,
      sentenceTranslation: s.translation,
      difficulty: s.difficulty,
      isFrequentlyForgotten: Boolean(s.forgotten),
      learningStatus: s.status,
      learningDate: days[s.day],
    });
    // Give two of the sample words a bit of review history.
    if (s.word === 'bitte' || s.word === 'danke') {
      await createReview({ wordId: word.id, rating: 'good' });
    }
  }
  await logActivity({ type: 'system', detail: 'Demo data loaded' });
}
