/**
 * Blocks Data Gateway access layer — the server-side counterpart of the
 * StorageAdapter seam. One row per entity collection; owner-only RLS
 * (CreatedBy == UserId policies deployed with the schema) means the gateway
 * already isolates every read/write to the signed-in user, so no userId
 * filter is needed here.
 *
 * Row mapping (system fields are platform-managed, never sent on writes):
 *   app id        <-> ItemId
 *   createdAt     <-> CreatedDate
 *   updatedAt     <-> LastUpdatedDate
 *   userId        <-> CreatedBy (read-only)
 */
import { blocksClient } from '@/lib/blocks/client';
import { SRS_DEFAULTS } from '@/utils/srs';
import type {
  ActivityEntry, AppNotification, AppSettings, CefrLevel, FeedbackRecord,
  LearningLanguageRecord, LearningWord, OppositePairRecord, PoolWord, SubscriptionRecord, UserProfile, WordReview,
} from '@/types';

type BlockRow = Record<string, unknown> & { ItemId?: string };

const words = blocksClient.data.collection<BlockRow>('LearningWord', { fields: ['languageCode','cefrLevel','letterKey','word','meaning','exampleSentence','sentenceTranslation','difficulty','learningStatus','notes','topic','learningDate','isFrequentlyForgotten','srsStreak'] });
const reviews = blocksClient.data.collection<BlockRow>('WordReview', { fields: ['wordId','rating','reviewedAt','nextReviewAt'] });
const languages = blocksClient.data.collection<BlockRow>('LearningLanguage', { fields: ['languageCode','languageName','isActive'] });
const profiles = blocksClient.data.collection<BlockRow>('UserProfile', { fields: ['displayName','email','avatarUrl','timeZone','preferredSupportLanguage'] });
const notifications = blocksClient.data.collection<BlockRow>('AppNotification', { fields: ['type','title','message','key','isRead'] });
const activity = blocksClient.data.collection<BlockRow>('ActivityEntry', { fields: ['type','wordId','languageCode','detail','at'] });
const wordPool = blocksClient.data.collection<BlockRow>('WordPool', { fields: ['languageCode','word','meaning','exampleSentence','sentenceTranslation','source','cefrLevel','letterKey','difficulty','notes'] });
const grammarChapters = blocksClient.data.collection<BlockRow>('GrammarChapter', { fields: ['topicId','chapterSlug','language','chapterNumber','partIndex','titleDe','titleEn','titleBn','contentMd','isPublished'] });
const oppositePairs = blocksClient.data.collection<BlockRow>('OppositePair', { fields: ['languageCode','cefrLevel','word','wordMeaning','wordExample','wordExampleTranslation','opposite','oppositeMeaning','oppositeExample','oppositeExampleTranslation','kind'] });
const feedback = blocksClient.data.collection<BlockRow>('Feedback', { fields: ['name','email','type','message'] });
let settingsItemId: string | undefined;
const settings = blocksClient.data.collection<BlockRow>('AppSettings', { fields: ['theme','dailyGoal','srsJson','levelTargetsJson','expandedDatesJson','studyTimeJson'] });
const subscriptions = blocksClient.data.collection<BlockRow>('Subscription', { fields: ['plan','status','currentPeriodEnd'] });

const sys = {
  id: (r: BlockRow) => r.ItemId ?? '',
  created: (r: BlockRow) => String(r.CreatedDate ?? new Date().toISOString()),
  updated: (r: BlockRow) => String(r.LastUpdatedDate ?? new Date().toISOString()),
  createdBy: (r: BlockRow) => String(r.CreatedBy ?? ''),
};

/** Strips system fields so a write never tries to set platform-managed values. */
function userFields(r: BlockRow): Record<string, unknown> {
  const { ItemId: _i, CreatedDate: _c, CreatedBy: _u, LastUpdatedDate: _lu, LastUpdatedBy: _lub,
    Language: _l, OrganizationId: _o, Tags: _t, ...rest } = r;
  return rest;
}

async function listAll(col: ReturnType<typeof blocksClient.data.collection<BlockRow>>, options: { filter?: Record<string, unknown> } = {}): Promise<BlockRow[]> {
  const out: BlockRow[] = [];
  let page = 1;
  for (;;) {
    const items = itemsOf(await col.list({ pageNo: page, pageSize: 100, ...options }));
    out.push(...items);
    if (items.length < 100) return out;
    page += 1;
  }
}

function one(rows: BlockRow[]): BlockRow | null { return rows[0] ?? null; }

/** The SDK returns the GraphQL envelope (`{ data: { insertX: { itemId } } }`) — dig the itemId out. */
function unwrap(res: unknown): { itemId?: string } {
  const r = res as { itemId?: string; data?: Record<string, { itemId?: string }> } | null;
  if (r?.itemId) return { itemId: r.itemId };
  const first = r?.data ? Object.values(r.data)[0] : undefined;
  return { itemId: first?.itemId };
}

/** list() may return `{items}` directly or the `{ data: { getX: { items } } }` envelope. */
function itemsOf(res: unknown): BlockRow[] {
  const r = res as { items?: BlockRow[]; data?: Record<string, { items?: BlockRow[] }> } | null;
  if (Array.isArray(r?.items)) return r.items;
  const inner = r?.data ? Object.values(r.data)[0] : undefined;
  return Array.isArray(inner?.items) ? inner.items : [];
}

/** get() may return the row directly, the `{ data: { getX: row } }` envelope,
 *  or a LIST envelope `{ data: { getXs: { items: [...] } } }` (the gateway
 *  answers single-ItemId filters with the plural query). The list shape was
 *  silently parsed as a row before, yielding hollow words — every field
 *  undefined — which made create read-backs "fail" and full-field updates
 *  wipe real rows. */
function rowOf(res: unknown): BlockRow | null {
  const r = res as { data?: Record<string, unknown>; ItemId?: string } | null;
  if (!r) return null;
  if (r.ItemId) return r;
  const inner = r.data ? Object.values(r.data)[0] : undefined;
  if (inner && Array.isArray((inner as { items?: BlockRow[] }).items)) {
    return (inner as { items: BlockRow[] }).items[0] ?? null;
  }
  return (inner as BlockRow | undefined) ?? null;
}

// ------------------------------------------------------------ mappers

export function mapProfile(r: BlockRow): UserProfile & { userId: string } {
  return {
    id: sys.id(r),
    userId: sys.createdBy(r),
    displayName: String(r.displayName ?? ''),
    email: String(r.email ?? ''),
    avatarUrl: (r.avatarUrl as string | null) ?? null,
    timeZone: String(r.timeZone ?? 'UTC'),
    preferredSupportLanguage: String(r.preferredSupportLanguage ?? 'en'),
    createdAt: sys.created(r),
    updatedAt: sys.updated(r),
  };
}

export function mapLanguage(r: BlockRow, userId: string): LearningLanguageRecord {
  return {
    id: sys.id(r), userId,
    languageCode: String(r.languageCode ?? ''),
    languageName: String(r.languageName ?? ''),
    isActive: Boolean(r.isActive),
    createdAt: sys.created(r),
  };
}

export function mapWord(r: BlockRow, userId: string): LearningWord {
  return {
    id: sys.id(r), userId,
    languageCode: String(r.languageCode ?? ''),
    cefrLevel: String(r.cefrLevel ?? 'A1') as LearningWord['cefrLevel'],
    letterKey: String(r.letterKey ?? ''),
    word: String(r.word ?? ''),
    meaning: String(r.meaning ?? ''),
    exampleSentence: String(r.exampleSentence ?? ''),
    sentenceTranslation: String(r.sentenceTranslation ?? ''),
    difficulty: (r.difficulty as LearningWord['difficulty']) ?? 'easy',
    isFrequentlyForgotten: Boolean(r.isFrequentlyForgotten),
    learningStatus: (r.learningStatus as LearningWord['learningStatus']) ?? 'not_learned',
    notes: String(r.notes ?? ''),
    topic: String(r.topic ?? ''),
    learningDate: String(r.learningDate ?? ''),
    srsStreak: Number(r.srsStreak ?? 0),
    createdAt: sys.created(r),
    updatedAt: sys.updated(r),
  };
}

export function mapReview(r: BlockRow, userId: string): WordReview {
  return {
    id: sys.id(r), userId,
    wordId: String(r.wordId ?? ''),
    rating: (r.rating as WordReview['rating']) ?? 'good',
    reviewedAt: String(r.reviewedAt ?? '').slice(0, 10),
    nextReviewAt: String(r.nextReviewAt ?? '').slice(0, 10),
    createdAt: sys.created(r),
  };
}

export function mapNotification(r: BlockRow, userId: string): AppNotification {
  return {
    id: sys.id(r), userId,
    type: (r.type as AppNotification['type']) ?? 'system',
    title: String(r.title ?? ''),
    message: String(r.message ?? ''),
    key: (r.key as string | null) ?? null,
    isRead: Boolean(r.isRead),
    createdAt: sys.created(r),
  };
}

export function mapActivity(r: BlockRow, userId: string): ActivityEntry {
  return {
    id: sys.id(r), userId,
    type: (r.type as ActivityEntry['type']) ?? 'system',
    wordId: (r.wordId as string | null) ?? null,
    languageCode: String(r.languageCode ?? ''),
    detail: String(r.detail ?? ''),
    at: String(r.at ?? sys.created(r)),
  };
}

export function mapPoolWord(r: BlockRow): PoolWord {
  return {
    id: sys.id(r),
    languageCode: String(r.languageCode ?? ''),
    word: String(r.word ?? ''),
    meaning: String(r.meaning ?? ''),
    exampleSentence: String(r.exampleSentence ?? ''),
    sentenceTranslation: String(r.sentenceTranslation ?? ''),
    source: String(r.source ?? 'user') === 'ai' ? 'ai' : 'user',
    cefrLevel: String(r.cefrLevel ?? ''),
    letterKey: String(r.letterKey ?? ''),
    difficulty: String(r.difficulty ?? ''),
    notes: String(r.notes ?? ''),
    addedAt: sys.created(r),
  };
}

/** One language version of a grammar chapter's textbook content — a chunk
 *  (part) of the chapter body: the gateway truncates write bodies over
 *  ~1KB, so long chapters are stored as several ordered parts. */
export interface GrammarChapterRow {
  topicId: string;
  chapterSlug: string;
  language: string;
  chapterNumber: number;
  partIndex: number;
  titleDe: string;
  titleEn: string;
  titleBn: string;
  contentMd: string;
  isPublished: boolean;
  id: string;
  updatedAt: string;
}

export function mapGrammarChapter(r: BlockRow): GrammarChapterRow {
  return {
    topicId: String(r.topicId ?? ''),
    chapterSlug: String(r.chapterSlug ?? ''),
    language: String(r.language ?? ''),
    chapterNumber: Number(r.chapterNumber ?? 0),
    partIndex: Number(r.partIndex ?? 0),
    titleDe: String(r.titleDe ?? ''),
    titleEn: String(r.titleEn ?? ''),
    titleBn: String(r.titleBn ?? ''),
    contentMd: String(r.contentMd ?? ''),
    isPublished: r.isPublished === true || r.isPublished === 'true',
    id: sys.id(r),
    updatedAt: sys.updated(r),
  };
}

export function mapOppositePair(r: BlockRow): OppositePairRecord {
  return {
    id: sys.id(r),
    languageCode: String(r.languageCode ?? ''),
    cefrLevel: String(r.cefrLevel ?? ''),
    word: String(r.word ?? ''),
    wordMeaning: String(r.wordMeaning ?? ''),
    wordExample: String(r.wordExample ?? ''),
    wordExampleTranslation: String(r.wordExampleTranslation ?? ''),
    opposite: String(r.opposite ?? ''),
    oppositeMeaning: String(r.oppositeMeaning ?? ''),
    oppositeExample: String(r.oppositeExample ?? ''),
    oppositeExampleTranslation: String(r.oppositeExampleTranslation ?? ''),
    kind: String(r.kind ?? '') === 'synonym' ? 'synonym' : 'antonym',
    createdAt: sys.created(r),
  };
}

export function mapFeedback(r: BlockRow): FeedbackRecord {
  return {
    id: sys.id(r),
    name: String(r.name ?? ''),
    email: String(r.email ?? ''),
    type: String(r.type ?? 'feedback'),
    message: String(r.message ?? ''),
    createdAt: sys.created(r),
  };
}

/** The account's plan row — written by the billing webhook, read-only here.
 *  Unknown plan/status values stay as-is on purpose: computeEntitlements
 *  fails closed on anything it does not recognize. */
export function mapSubscription(r: BlockRow): SubscriptionRecord {
  return {
    plan: String(r.plan ?? '') as SubscriptionRecord['plan'],
    status: String(r.status ?? 'active') as SubscriptionRecord['status'],
    currentPeriodEnd: r.currentPeriodEnd ? String(r.currentPeriodEnd).slice(0, 10) : null,
  };
}

/** The bucket holding pre-per-language study time — a flat date -> seconds
 *  map from before the tracker knew which language was being studied. */
export const LEGACY_STUDY_BUCKET = '_legacy';

/** Study time lives as language -> date -> seconds. Rows written before
 *  that shape existed parse as a flat date -> seconds map (values are
 *  numbers, not objects) — those move whole into the `_legacy` bucket. */
function parseStudyTime(v: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const legacy = (out[LEGACY_STUDY_BUCKET] ??= {});
      legacy[key] = value;
    } else if (value && typeof value === 'object') {
      const days: Record<string, number> = {};
      for (const [day, secs] of Object.entries(value as Record<string, unknown>)) {
        if (typeof secs === 'number' && Number.isFinite(secs) && secs > 0) days[day] = secs;
      }
      if (Object.keys(days).length > 0) out[key] = days;
    }
  }
  return out;
}

export function mapSettings(r: BlockRow): AppSettings | null {
  if (!r || !r.ItemId) return null;
  const parse = <T,>(v: unknown, fallback: T): T => {
    try { return v == null ? fallback : (typeof v === 'string' ? JSON.parse(v) : v) as T; }
    catch { return fallback; }
  };
  return {
    theme: (r.theme as AppSettings['theme']) ?? 'system',
    dailyGoal: Number(r.dailyGoal ?? 5),
    levelTargets: parse(r.levelTargetsJson, {}),
    srs: parse(r.srsJson, SRS_DEFAULTS),
    expandedDates: parse(r.expandedDatesJson, {}),
    studyTime: parseStudyTime(parse(r.studyTimeJson, {})),
    updatedAt: sys.updated(r),
  };
}

// ------------------------------------------------------------ read/write surface

export const data = {
  words: {
    list: async (userId: string) => (await listAll(words)).map((r) => mapWord(r, userId)),
    /** Server-side language filter — the gateway returns only that language's rows. */
    listByLanguage: async (userId: string, languageCode: string) =>
      (await listAll(words, { filter: { languageCode } })).map((r) => mapWord(r, userId)),
    getById: async (userId: string, itemId: string): Promise<LearningWord | null> => {
      const r = rowOf(await words.get(itemId));
      return r ? mapWord(r, userId) : null;
    },
    get: async (userId: string, id: string) => {
      const r = one(await listAll(words).then((rows) => rows.filter((x) => x.ItemId === id)));
      return r ? mapWord(r, userId) : null;
    },
    create: async (w: Omit<LearningWord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
      unwrap(await words.create(userFields({ ...w } as BlockRow))),
    update: async (id: string, patch: Partial<LearningWord>) =>
      words.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => words.delete(id),
  },
  reviews: {
    list: async (userId: string) => (await listAll(reviews)).map((r) => mapReview(r, userId)),
    create: async (v: Omit<WordReview, 'id' | 'userId' | 'createdAt'>) =>
      unwrap(await reviews.create(userFields({ ...v } as BlockRow))),
    delete: async (id: string) => reviews.delete(id),
  },
  languages: {
    list: async (userId: string) => (await listAll(languages)).map((r) => mapLanguage(r, userId)),
    create: async (l: Omit<LearningLanguageRecord, 'id' | 'userId' | 'createdAt'>) =>
      unwrap(await languages.create(userFields({ ...l } as BlockRow))),
    update: async (id: string, patch: Partial<LearningLanguageRecord>) =>
      languages.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => languages.delete(id),
  },
  profiles: {
    /** The caller's own profile row (RLS-scoped); null when none exists yet. */
    get: async (): Promise<(UserProfile & { userId: string }) | null> => {
      const r = one(await listAll(profiles));
      return r ? mapProfile(r) : null;
    },
    getById: async (itemId: string): Promise<(UserProfile & { userId: string }) | null> => {
      const r = rowOf(await profiles.get(itemId));
      return r ? mapProfile(r) : null;
    },
    create: async (p: Omit<UserProfile, 'id' | 'createdAt' | 'updatedAt'>) =>
      unwrap(await profiles.create(userFields({ ...p } as BlockRow))),
    update: async (id: string, patch: Partial<UserProfile>) =>
      profiles.update(id, userFields(patch as BlockRow)),
  },
  notifications: {
    list: async (userId: string) => (await listAll(notifications)).map((r) => mapNotification(r, userId)),
    create: async (n: Omit<AppNotification, 'id' | 'userId' | 'createdAt'>) =>
      unwrap(await notifications.create(userFields({ ...n } as BlockRow))),
    update: async (id: string, patch: Partial<AppNotification>) =>
      notifications.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => notifications.delete(id),
  },
  activity: {
    list: async (userId: string) => (await listAll(activity)).map((r) => mapActivity(r, userId)),
    create: async (a: Omit<ActivityEntry, 'id' | 'userId'>) =>
      unwrap(await activity.create(userFields({ ...a } as BlockRow))),
    update: async (id: string, patch: Partial<ActivityEntry>) =>
      activity.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => activity.delete(id),
  },
  wordPool: {
    list: async () => (await listAll(wordPool)).map(mapPoolWord),
    create: async (p: Omit<PoolWord, 'id' | 'addedAt'>) =>
      unwrap(await wordPool.create(userFields({ ...p } as BlockRow))),
    update: async (id: string, patch: Partial<PoolWord>) =>
      wordPool.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => wordPool.delete(id),
  },
  grammarChapters: {
    /** Every content chunk for (topic, chapter, UI language), ordered by
     *  partIndex — the reader joins them into one markdown body. */
    listParts: async (topicId: string, chapterSlug: string, language: string): Promise<GrammarChapterRow[]> => {
      const res = await grammarChapters.list({ pageNo: 1, pageSize: 200, filter: { topicId, chapterSlug, language } });
      return itemsOf(res).map(mapGrammarChapter).sort((a, b) => a.partIndex - b.partIndex);
    },
    get: async (topicId: string, chapterSlug: string, language: string): Promise<GrammarChapterRow | null> => {
      const res = await grammarChapters.list({ pageNo: 1, pageSize: 1, filter: { topicId, chapterSlug, language } });
      const row = rowOf(res);
      return row ? mapGrammarChapter(row) : null;
    },
    create: async (row: Omit<GrammarChapterRow, 'id' | 'updatedAt'>) =>
      unwrap(await grammarChapters.create(userFields({ ...row } as BlockRow))),
    update: async (id: string, patch: Partial<GrammarChapterRow>) =>
      grammarChapters.update(id, userFields(patch as BlockRow)),
    delete: async (id: string) => grammarChapters.delete(id),
  },
  oppositePairs: {
    list: async () => (await listAll(oppositePairs)).map(mapOppositePair),
    create: async (p: Omit<OppositePairRecord, 'id' | 'createdAt'>) =>
      unwrap(await oppositePairs.create(userFields({ ...p } as BlockRow))),
    delete: async (id: string) => oppositePairs.delete(id),
  },
  feedback: {
    /** Every submission — READ is User-level, so the signed-in owner sees
     *  all of them (this powers the Profile feedback inbox). */
    list: async () => (await listAll(feedback)).map(mapFeedback)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    /** Anonymous-friendly create: the schema's WRITE security is Public, so
     *  a landing-page visitor (x-blocks-key only, no session) can submit. */
    create: async (f: Omit<FeedbackRecord, 'id' | 'createdAt'>) =>
      unwrap(await feedback.create(userFields({ ...f } as BlockRow))),
  },
  settings: {
    get: async (): Promise<AppSettings | null> => mapSettings(one(await listAll(settings)) ?? {}),
    save: async (s: AppSettings): Promise<AppSettings> => {
      const payload: Record<string, unknown> = {
        theme: s.theme,
        dailyGoal: s.dailyGoal,
        srsJson: JSON.stringify(s.srs ?? {}),
        levelTargetsJson: JSON.stringify(s.levelTargets ?? {}),
        expandedDatesJson: JSON.stringify(s.expandedDates ?? {}),
        studyTimeJson: JSON.stringify(s.studyTime ?? {}),
      };
      // One settings row per user: cache its ItemId so every later save is an
      // update (re-listing after create races with read-after-write lag and
      // used to spawn duplicate rows).
      if (!settingsItemId) {
        const existing = one(await listAll(settings));
        settingsItemId = existing?.ItemId ?? undefined;
      }
      const res = (settingsItemId
        ? await settings.update(settingsItemId, payload)
        : await settings.create(payload)) as unknown as { itemId?: string } | null;
      settingsItemId = res?.itemId ?? settingsItemId;
      const saved = mapSettings({ ...payload, ItemId: settingsItemId });
      return saved ?? s;
    },
  },
  subscriptions: {
    /** The caller's own subscription row (RLS-scoped); null when the account
     *  never purchased. This app never writes it — the billing webhook does. */
    get: async (): Promise<SubscriptionRecord | null> => {
      const r = one(await listAll(subscriptions));
      return r ? mapSubscription(r) : null;
    },
  },
};

// --------------------------------------------------------------- avatar

/** Upload a profile picture into Blocks storage: cloud presign → provider
 *  PUT (the presign response's uploadCompletionRequired is false for this
 *  config, so no completion step is needed). Returns the fileId to store
 *  on the profile — the calling role must hold the file Endpoint
 *  permissions (Get Pre-Signed Upload URL, Get File), which the project
 *  admin grants via IAM. */
export async function uploadAvatar(file: File): Promise<string> {
  const presign = await blocksClient.data.files.presignedUploadUrl({
    name: file.name || 'avatar.png',
    configurationName: 'Default',
    accessModifier: 'Private',
  });
  if (!presign || typeof presign !== 'object') {
    throw new Error('Unexpected upload response');
  }
  const result = presign as { uploadUrl?: string; fileId?: string; isSuccess?: boolean; errors?: Record<string, string> };
  if (!result.isSuccess || !result.uploadUrl || !result.fileId) {
    throw new Error(result.errors ? JSON.stringify(result.errors) : 'Upload could not start');
  }
  await blocksClient.data.files.uploadToUrl({
    url: result.uploadUrl,
    body: file,
    contentType: file.type || 'image/png',
  });
  return result.fileId;
}

/** Resolve a stored fileId into a fresh download URL for <img src>. The
 *  provider URL is time-limited, so it is fetched at render time and never
 *  stored; null when the file is gone or unreadable (callers then fall back
 *  to the initials tile). The SDK returns the response envelope — the file
 *  fields (url, downloadUrl) may sit at the top level or under `data`,
 *  depending on the method, so both are probed (verified live). */
export async function resolveFileUrl(fileId: string): Promise<string | null> {
  try {
    const file = await blocksClient.data.files.get(fileId, { configurationName: 'Default' });
    if (!file || typeof file !== 'object') return null;
    const r = file as {
      url?: string;
      downloadUrl?: string;
      data?: { url?: string; downloadUrl?: string };
    };
    const inner = (r.data ?? r) as { url?: string; downloadUrl?: string };
    return inner.downloadUrl ?? inner.url ?? null;
  } catch {
    return null;
  }
}
