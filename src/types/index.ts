/** Domain entities (conceptual model, spec §12). */

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type LearningStatus = 'not_learned' | 'learning' | 'learned';
export type RecallRating = 'again' | 'hard' | 'good' | 'easy';
export type ThemePreference = 'light' | 'dark' | 'system';
export type QueueReason = 'forgotten' | 'due' | 'hard' | 'new';
export type NotificationType = 'system' | 'review_reminder' | 'streak';
export type ActivityType = 'word_added' | 'word_added_ai' | 'word_updated' | 'word_deleted' | 'word_learned' | 'review' | 'system' | 'lesson_run_state';

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  timeZone: string;
  preferredSupportLanguage: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningLanguageRecord {
  id: string;
  userId: string;
  languageCode: string;
  languageName: string;
  isActive: boolean;
  createdAt: string;
}

export interface LearningWord {
  id: string;
  userId: string;
  languageCode: string;
  cefrLevel: CefrLevel;
  letterKey: string;
  word: string;
  meaning: string;
  exampleSentence: string;
  sentenceTranslation: string;
  difficulty: Difficulty;
  isFrequentlyForgotten: boolean;
  learningStatus: LearningStatus;
  notes: string;
  /** Topic label the AI organizer assigned — '' until "Words by topic"
   *  sorts the word; also '' on rows written before the field existed. */
  topic: string;
  /** Date-only 'YYYY-MM-DD' in the learner's timezone. Immutable on edit. */
  learningDate: string;
  srsStreak: number;
  createdAt: string;
  updatedAt: string;
}

export interface WordReview {
  id: string;
  userId: string;
  wordId: string;
  rating: RecallRating;
  reviewedAt: string;
  nextReviewAt: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  key: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  userId: string;
  type: ActivityType;
  wordId: string | null;
  /** The learning language the entry belongs to — '' on legacy rows and
   *  language-neutral system entries (written before this field existed). */
  languageCode: string;
  detail: string;
  at: string;
}

export interface SrsConfig {
  again: number;
  hard: number;
  good: number;
  easy: number;
  multiplier: number;
  maxInterval: number;
}

export interface AppSettings {
  theme: ThemePreference;
  dailyGoal: number;
  levelTargets: Partial<Record<CefrLevel, number>>;
  srs: SrsConfig;
  /** 'lang|level|letter' -> list of expanded date sections. */
  expandedDates: Record<string, string[]>;
  /** Language code -> date -> seconds actually studied while the tab was
   *  visible. Rows written before this shape existed keep their flat
   *  date -> seconds map under the `_legacy` bucket — real time, but
   *  unattributable to any language, so no language's card shows it. */
  studyTime: Record<string, Record<string, number>>;
  updatedAt: string | null;
}

export interface QueueItem {
  word: LearningWord;
  reason: QueueReason;
}

/** A captured word waiting in "My words" — not yet placed into a letter page.
 *  The next lesson consumes fitting entries; the AI decides the letter and
 *  fills any missing details. cefrLevel/letterKey/difficulty/notes are the
 *  capture-time hints the learner typed in — shown in the list, and handed
 *  to the lesson AI as context. cefrLevel also gates placement: an entry is
 *  offered only to the lesson run of the level it was captured for. */
export interface PoolWord {
  id: string;
  languageCode: string;
  word: string;
  meaning: string;
  exampleSentence: string;
  sentenceTranslation: string;
  source: 'user' | 'ai';
  cefrLevel: string;
  letterKey: string;
  difficulty: string;
  notes: string;
  addedAt: string;
}

export interface LetterCount {
  count: number;
  learned: number;
}

/** One visitor submission from the landing site's feedback form — the
 *  schema's WRITE security is Public, so anonymous visitors can send it. */
export interface FeedbackRecord {
  id: string;
  name: string;
  email: string;
  type: string;
  message: string;
  createdAt: string;
}

/** One saved word pair — the learner's own study material on the Antonym /
 *  Synonym pages, stored in one shared collection (owner-only RLS). */
export type PairKind = 'antonym' | 'synonym';

export interface OppositePairRecord {
  id: string;
  languageCode: string;
  cefrLevel: string;
  word: string;
  wordMeaning: string;
  wordExample: string;
  wordExampleTranslation: string;
  opposite: string;
  oppositeMeaning: string;
  oppositeExample: string;
  oppositeExampleTranslation: string;
  /** Rows written before the field existed read as 'antonym'. */
  kind: PairKind;
  createdAt: string;
}

export interface LevelSummary {
  total: number;
  learned: number;
  letters: Record<string, LetterCount>;
}

export interface OverviewStats {
  today: string;
  totalWords: number;
  learnedWords: number;
  wordsToday: number;
  queue: QueueItem[];
  streak: number;
  studyTodaySec: number;
  studyTotalSec: number;
  dailyGoal: number;
}

export interface WordFormValues {
  word: string;
  meaning: string;
  exampleSentence: string;
  sentenceTranslation: string;
  difficulty: Difficulty;
  isFrequentlyForgotten: boolean;
  learningStatus: LearningStatus;
  notes: string;
  cefrLevel: CefrLevel;
  letterKey: string;
}

/** Which paid plan a subscription row carries — 'free' never persists: the
 *  pre-purchase state is the trial, derived from the profile's clock. */
export type PlanName = 'pro_monthly' | 'pro_yearly' | 'lifetime';

/** Lifecycle of a subscription row (webhook-maintained). */
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

/** One subscription row per account (owner-scoped by RLS). Written by the
 *  billing webhook; read by the app to gate tiers. null = no purchase yet. */
export interface SubscriptionRecord {
  plan: PlanName;
  status: SubscriptionStatus;
  /** 'YYYY-MM-DD' the paid period runs through (renewal/cancel grace end). */
  currentPeriodEnd: string | null;
}

export interface LetterConfig {
  key: string;
  display: string;
}

export interface LanguageCatalogEntry {
  code: string;
  name: string;
  nativeName: string;
  mark: string;
  locale: string;
  dateLocale: string;
  /** ISO 15924 script code from Intl.Locale().maximize() — drives which
   *  alphabet the language gets and how words file (logographic scripts
   *  file by romanization, not a native alphabet). */
  script: string;
  description: string;
  alphabet: LetterConfig[];
}
