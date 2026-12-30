/**
 * Application store (Zustand). Owns all persisted-domain state; components
 * subscribe with selectors. Mutations flow through the data service so
 * storage stays centralized and userId-scoped.
 */
import { create } from 'zustand';
import * as db from '@/services/db';
import { signOutBlocks } from '@/lib/blocks/auth';
import { blocksClient } from '@/lib/blocks/client';
import { findExistingCapture } from '@/lib/levels';
import { computeEntitlements } from '@/lib/entitlements';
import { detectSupportLanguage } from '@/config/languages';
import { createLocalStorageAdapter, isPersistent, setAdapter, uid } from '@/services/storage';
import { addDaysStr, localTimeZone, todayInTZ } from '@/utils/dates';
import type {
  ActivityEntry, AppNotification, AppSettings, CefrLevel, LearningLanguageRecord,
  LearningWord, PoolWord, RecallRating, SubscriptionRecord, ThemePreference, UserProfile, WordFormValues, WordReview,
} from '@/types';

setAdapter(createLocalStorageAdapter());

export interface WordFormTarget {
  languageCode: string;
  level: CefrLevel;
  letterKey: string;
  word?: LearningWord | null;
  /** Pool mode: the modal saves a captured word into "My words" instead of a letter page — the lesson decides placement later. */
  pool?: boolean;
  /** Where the dialog was opened from — the reading page shows its own capture hint. */
  origin?: 'reading';
}

interface AppState {
  booted: boolean;
  booting: boolean;
  profile: UserProfile | null;
  hasSession: boolean;
  settings: AppSettings;
  languages: LearningLanguageRecord[];
  activeLanguageCode: string | null;
  words: LearningWord[];
  reviews: WordReview[];
  notifications: AppNotification[];
  activity: ActivityEntry[];
  pool: PoolWord[];
  /** The account's plan row (null = never purchased / billing not synced) —
   *  the entitlements layer reads this plus the trial clock. */
  subscription: SubscriptionRecord | null;
  storagePersistent: boolean;

  // Lesson-builder run state — store-level so the live per-letter progress
  // survives navigating away from Overview mid-run (and the button cannot
  // be double-clicked into a second concurrent run).
  lessonRun: {
    making: boolean;
    statuses: Record<string, 'queued' | 'making' | 'done' | 'empty' | 'failed'>;
    note: string | null;
    /** The 'YYYY-MM-DD' the current statuses were produced on — statuses from
     *  an older day are stale (a new day may fill those letters after all). */
    day: string;
    /** The language + level that produced these statuses — the rendered
     *  outcome belongs to its own surface and is never lent across
     *  languages or levels (a German "done" chip must not dress a fresh
     *  French page; a dry letter proven in one language must not satisfy
     *  another's goal). */
    lang: string;
    level: string;
  };
  setLessonRun(patch: Partial<{ making: boolean; statuses: Record<string, 'queued' | 'making' | 'done' | 'empty' | 'failed'>; note: string | null; day: string; lang: string; level: string }>): void;

  // Word form dialog (UI state)
  wordForm: (WordFormTarget & { open: boolean }) | null;

  bootstrap(): Promise<void>;
  createAccount(input: { displayName: string; email: string; supportLanguage: string; firstLanguageCode: string; withDemo: boolean }): Promise<void>;
  signInExisting(): Promise<void>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<UserProfile>): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  applyTheme(theme: ThemePreference): void;
  setDateSectionExpanded(key: string, dateStr: string, expanded: boolean): Promise<void>;
  addStudySeconds(seconds: number): Promise<void>;
  addLanguage(code: string): Promise<void>;
  switchLanguage(code: string): Promise<void>;
  openWordForm(target: WordFormTarget): void;
  closeWordForm(): void;
  saveWord(values: WordFormValues, target: WordFormTarget, source?: 'ai' | 'user', ignorePoolId?: string): Promise<LearningWord>;
  editWord(id: string, patch: Partial<LearningWord> & Partial<WordFormValues>, opts?: { quiet?: boolean }): Promise<LearningWord>;
  deleteWord(id: string): Promise<void>;
  submitReview(word: LearningWord, rating: RecallRating): Promise<void>;
  addPoolWord(input: { languageCode: string; word: string; meaning?: string; exampleSentence?: string; sentenceTranslation?: string; source: 'user' | 'ai'; cefrLevel?: string; letterKey?: string; difficulty?: string; notes?: string }): Promise<PoolWord>;
  updatePoolWord(id: string, patch: Partial<PoolWord>): Promise<void>;
  removePoolWord(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  seedDemoData(): Promise<void>;
  /** Re-read Recent activity from the gateway — callers that log entries in
   *  bulk (lesson builder, batch imports) refresh so the list is never stale
   *  until the next full boot. */
  refreshActivity(): Promise<void>;
}

async function loadUserData() {
  const { readProfile, readSettings, readLanguages, readWords, readReviews, readNotifications, readActivity, readWordPool, readSubscription, addLanguage, ensureDailyNotifications } = await import('@/services/db');
  const profile = await readProfile();
  if (!profile) return null;
  let languages = await db.readLanguages(profile.id);
  // An account with no language rows (e.g. legacy data wipe) would leave
  // activeLanguageCode null and blank every page — heal it with the default
  // learning language instead.
  if (languages.length === 0) {
    languages = await addLanguage(profile.id, 'de');
  }
  const [settings, words, reviews, notifications, activity, pool, subscription] = await Promise.all([
    db.readSettings(),
    db.readWords(profile.id),
    db.readReviews(profile.id),
    db.readNotifications(profile.id),
    // The list fetch already pages through everything; a wide window keeps
    // today's lesson provenance (AI-added markers) in memory for the
    // Overview reading gate even after other languages' lessons run.
    db.readActivity(profile.id, 500),
    // One quiet retry: a pool read dropped at boot (the gateway's WAF
    // occasionally swallows a request) must not leave the one-duplicate
    // rule blind to My words for the whole session.
    readWordPool().catch(async () => {
      await new Promise((r) => setTimeout(r, 1500));
      return readWordPool().catch(() => [] as PoolWord[]);
    }),
    // Null when the Subscription schema isn't synced to this environment —
    // readSubscription swallows the miss, the trial clock decides instead.
    readSubscription(),
  ]);
  const active = languages.find((l) => l.isActive) ?? languages[0] ?? null;
  if (active) {
    // Reuse the just-read words for the notification stats — no second read.
    const activeWords = words.filter((w) => w.languageCode === active.languageCode);
    await ensureDailyNotifications(profile.id, active.languageCode, profile.timeZone, settings, activeWords).catch(() => {});
  }
  // The last lesson run's outcome rides in with the activity — a reload
  // rehydrates the day's "Today's lesson created" state without redoing the
  // work. Absent row = first boot of the day: the store keeps its empty run.
  const storedRun = lessonRunStateFromActivity(activity);
  return {
    profile,
    settings,
    languages,
    activeLanguageCode: active?.languageCode ?? null,
    words,
    reviews,
    notifications,
    activity,
    pool,
    subscription,
    ...(storedRun ? { lessonRun: storedRun } : {}),
  };
}

/** The plan gate, evaluated against the store's current subscription and the
 *  profile's trial clock. Every learning-content write passes through one of
 *  the guarded actions below — a lapsed trial throws with planBlocked so the
 *  surfaces open the Plans dialog instead of reporting a failure. */
function planGate(store: { subscription: SubscriptionRecord | null; profile: UserProfile | null }): void {
  const profile = store.profile;
  if (!profile) return; // no profile — the store's own null-guard fires first
  const ent = computeEntitlements(store.subscription, (profile.createdAt || '').slice(0, 10), todayInTZ(profile.timeZone));
  if (!ent.canCapture) {
    throw new db.DataError('Your trial has ended — pick a plan to keep learning.', true);
  }
}

/** Lesson-run persistence — the day's run outcome (done chips, the dry "–"
 *  letters, a failed letter's retry) rides the gateway as one internal
 *  ActivityEntry (`lesson_run_state`, detail = JSON), so a reload on any
 *  device lands back on the same "Today's lesson created" state instead of
 *  asking the builder to redo finished work. `making` is never stored or
 *  restored — a reload can never resume an in-flight run. */
type LessonRunStatus = 'queued' | 'making' | 'done' | 'empty' | 'failed';
const LESSON_RUN_STATES: readonly string[] = ['queued', 'making', 'done', 'empty', 'failed'];
function lessonRunStateFromActivity(entries: ActivityEntry[]): AppState['lessonRun'] | null {
  const latest = entries.find((a) => a.type === 'lesson_run_state');
  if (!latest) return null;
  try {
    const parsed = JSON.parse(latest.detail) as { day?: unknown; statuses?: unknown; lang?: unknown; level?: unknown };
    if (typeof parsed.day !== 'string' || typeof parsed.statuses !== 'object' || parsed.statuses === null) return null;
    const statuses = Object.fromEntries(
      Object.entries(parsed.statuses as Record<string, unknown>)
        .filter(([, v]) => LESSON_RUN_STATES.includes(v as string))
        .map(([k, v]) => [k, v as LessonRunStatus] as const),
    );
    return {
      making: false,
      statuses,
      note: null,
      day: parsed.day,
      lang: typeof parsed.lang === 'string' ? parsed.lang : '',
      level: typeof parsed.level === 'string' ? parsed.level : '',
    };
  } catch {
    return null;
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  booted: false,
  booting: false,
  profile: null,
  hasSession: false,
  settings: db.DEFAULT_SETTINGS,
  languages: [],
  activeLanguageCode: null,
  words: [],
  reviews: [],
  notifications: [],
  activity: [],
  pool: [],
  subscription: null,
  storagePersistent: isPersistent(),
  lessonRun: { making: false, statuses: {}, note: null, day: '', lang: '', level: '' },
  wordForm: null,

  async bootstrap() {
    // Strict Mode / hot reloads can double-invoke bootstrap — one boot at a
    // time, or two racing bootstraps would create two workspaces for a new
    // account.
    if (get().booting) return;
    set({ booting: true });
    const attempt = async (): Promise<void> => {
      const hasSession = await db.readSession();
      let data = hasSession ? await loadUserData() : null;
      if (!data) {
        // No local workspace yet — if the browser holds a Lexio account
        // session, create the workspace from the account's own details
        // (the old setup form is gone; sign-in IS the setup). Session
        // identity comes from the cookie-backed auth/me endpoint — iam.me()
        // would need a bearer token this hosted flow never holds. The
        // answer is flat OIDC claims ({ sub, name, email, … }).
        try {
          const me = await blocksClient.auth.userInfo() as {
            email?: string;
            preferred_username?: string;
            name?: string;
            firstName?: string;
            lastName?: string;
          } | null;
          const d = (me ?? {}) as {
            email?: string;
            preferred_username?: string;
            firstName?: string;
            lastName?: string;
            name?: string;
          };
          const email = d.email ?? d.preferred_username;
          if (email) {
            const parts = String(d.name ?? '').split(' ').filter(Boolean);
            // get(), never this — bootstrap is invoked as a bare function
            // (destructured off the store), so `this` would be undefined.
            await get().createAccount({
              displayName: [d.firstName ?? parts[0], d.lastName ?? parts.slice(1).join(' ')].filter(Boolean).join(' ') || email.split('@')[0],
              email,
              // The device's language is the best guess for the language the
              // learner reads meanings in — a bn-BD browser starts Bengali.
              supportLanguage: detectSupportLanguage(),
              firstLanguageCode: 'de',
              withDemo: false,
            });
            data = await loadUserData();
          }
        } catch { /* not signed in to the Lexio account — show the sign-in card */ }
      }
      if (!data) {
        set({ booted: true, hasSession: false, profile: null });
        return;
      }
      set({ booted: true, hasSession: true, ...data });
    };
    try {
      await attempt();
    } catch {
      // One quiet retry before giving up: a single dropped request (the
      // gateway's WAF occasionally swallows one mid-burst) must never kick
      // a signed-in user to the sign-in card.
      await new Promise((r) => setTimeout(r, 1500));
      try {
        await attempt();
      } catch {
        set({ booted: true, hasSession: false, profile: null });
      }
    } finally {
      set({ booting: false });
    }
  },

  async createAccount(input) {
    const profile = await db.createProfile({
      displayName: input.displayName,
      email: input.email,
      supportLanguage: input.supportLanguage,
      timeZone: localTimeZone(),
    });
    await db.addLanguage(profile.id, input.firstLanguageCode);
    if (input.withDemo) await db.seedDemoData(profile.id, profile.timeZone);
    await db.writeSession();
    // First-login moment: a brand-new workspace was just born (this only
    // runs when no workspace existed) — arm the language-switcher welcome
    // animation so the learner's very first Overview visit celebrates it.
    try { localStorage.setItem('ll.switcher-hint-armed', '1'); } catch {}
    const data = await loadUserData();
    set({ hasSession: true, ...(data ?? { profile: null, hasSession: false }) });
  },

  async signInExisting() {
    await db.writeSession();
    const data = await loadUserData();
    if (!data) {
      set({ hasSession: false });
      return;
    }
    set({ hasSession: true, ...data });
  },

  async signOut() {
    await signOutBlocks(); // end the IAM session too, best-effort
    await db.clearSession();
    set({ hasSession: false, profile: null, words: [], reviews: [], notifications: [], activity: [], pool: [], languages: [], activeLanguageCode: null, subscription: null });
  },

  async updateProfile(patch) {
    const profile = get().profile;
    if (!profile) return;
    const next = await db.updateProfile(patch);
    set({ profile: next });
  },

  async updateSettings(patch) {
    const next = await db.writeSettings(patch);
    set({ settings: next });
  },

  applyTheme(theme) {
    const resolved = theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : theme;
    document.documentElement.dataset.theme = resolved;
    // Store the learner's preference, not the resolved value — a System
    // choice must stay System, and an untouched app must stay on its light
    // default instead of freezing whatever the OS happened to be. The
    // marker records that the picker was actually used, so legacy rows
    // still sitting on the old 'system' default can migrate to light
    // without ever overriding an explicit System choice.
    try {
      localStorage.setItem('ll.theme', theme);
      localStorage.setItem('ll.theme-set', '1');
    } catch {}
    void get().updateSettings({ theme });
  },

  async setDateSectionExpanded(key, dateStr, expanded) {
    const cutoff = addDaysStr(todayInTZ(get().profile?.timeZone ?? 'UTC'), -30);
    const map: Record<string, string[]> = {};
    // Prune: drop dates older than ~30 days and keys left empty, so the
    // settings row cannot grow without bound.
    for (const [k, dates] of Object.entries(get().settings.expandedDates)) {
      const kept = dates.filter((d) => d >= cutoff);
      if (kept.length > 0) map[k] = kept;
    }
    const list = new Set(map[key] ?? []);
    if (expanded) list.add(dateStr);
    else list.delete(dateStr);
    map[key] = [...list];
    await get().updateSettings({ expandedDates: map });
  },

  async addStudySeconds(seconds) {
    const profile = get().profile;
    const languageCode = get().activeLanguageCode;
    // No active language, no attribution — skip the bank rather than file
    // real time under a guessed language.
    if (!profile || !languageCode || !seconds) return;
    const next = await db.addStudySeconds(seconds, todayInTZ(profile.timeZone), languageCode);
    set({ settings: next });
  },

  async addLanguage(code) {
    const profile = get().profile;
    if (!profile) return;
    const languages = await db.addLanguage(profile.id, code);
    const active = languages.find((l) => l.isActive) ?? languages[0] ?? null;
    set({ languages, activeLanguageCode: active?.languageCode ?? null });
  },

  async switchLanguage(code) {
    const profile = get().profile;
    if (!profile) return;
    const languages = await db.setActiveLanguage(profile.id, code);
    set({ languages, activeLanguageCode: code });
  },

  openWordForm(target) {
    set({ wordForm: { ...target, open: true } });
  },

  closeWordForm() {
    set({ wordForm: null });
  },

  async saveWord(values, target, source: 'ai' | 'user' = 'user', ignorePoolId?: string) {
    const profile = get().profile;
    if (!profile) throw new db.DataError('No profile');
    planGate(get());
    // The one-duplicate rule at the chokepoint: EVERY word creation passes
    // through this action, so no caller — present or future — can file the
    // same normalized word twice, even by mistake. In-memory over the
    // already-loaded store: no gateway roundtrip.
    const hit = findExistingCapture(values.word, target.languageCode, get().words, get().pool, target.level);
    // The lesson's pool placement passes ignorePoolId: the entry it is
    // placing is, by definition, still sitting in My words at that moment —
    // that pool hit is the source, not a duplicate, and the caller removes
    // the entry right after the save. Every OTHER pool hit (and any
    // vocabulary hit) still throws.
    if (hit && !(hit.where === 'pool' && ignorePoolId && hit.word.id === ignorePoolId)) {
      throw new db.DataError(hit.where === 'lesson'
        ? `"${hit.word.word}" already exists in the vocabulary (${hit.word.cefrLevel} · letter ${hit.word.letterKey})`
        : `"${hit.word.word}" is already waiting in My words`);
    }
    const word = await db.createWord(profile.id, profile.timeZone, {
      ...values,
      languageCode: target.languageCode,
      source,
    });
    set((s) => ({ words: sortWords([word, ...s.words]) }));
    // Ensure today's section is open so the new word is visible.
    const key = `${target.languageCode}|${values.cefrLevel}|${target.letterKey}`;
    await get().setDateSectionExpanded(key, word.learningDate, true);
    return word;
  },

  async editWord(id, patch, opts) {
    const profile = get().profile;
    if (!profile) throw new db.DataError('No profile');
    planGate(get());
    // The update round-trips through the gateway, whose CreatedDate can sit
    // a beat away from the local createdAt this session sorted by — keeping
    // the store's original createdAt keeps every ordering exactly where it
    // was, so an edit never visually moves a word.
    const existing = get().words.find((w) => w.id === id);
    const updated = await db.updateWord(profile.id, id, patch, opts);
    const stable = existing ? { ...updated, createdAt: existing.createdAt } : updated;
    set((s) => ({ words: sortWords(s.words.map((w) => (w.id === id ? stable : w))) }));
    return updated;
  },

  async deleteWord(id) {
    const profile = get().profile;
    if (!profile) return;
    planGate(get());
    await db.deleteWord(profile.id, id);
    set((s) => ({
      words: s.words.filter((w) => w.id !== id),
      reviews: s.reviews.filter((r) => r.wordId !== id),
    }));
  },

  async submitReview(word, rating) {
    const profile = get().profile;
    if (!profile) return;
    planGate(get());
    const { review, word: updated } = await db.createReview(profile.id, profile.timeZone, get().settings.srs, {
      wordId: word.id,
      rating,
      word,
    });
    set((s) => ({
      reviews: [...s.reviews, review].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      words: sortWords(s.words.map((w) => (w.id === word.id ? updated : w))),
    }));
  },

  async markAllNotificationsRead() {
    const profile = get().profile;
    if (!profile) return;
    const notifications = await db.markAllNotificationsRead(profile.id);
    set({ notifications });
  },

  async seedDemoData() {
    const profile = get().profile;
    if (!profile) return;
    await db.seedDemoData(profile.id, profile.timeZone);
    const words = await db.readWords(profile.id);
    const languages = await db.readLanguages(profile.id);
    const activity = await db.readActivity(profile.id, 500);
    const active = languages.find((l) => l.isActive) ?? languages[0] ?? null;
    set({ words, languages, activity, activeLanguageCode: active?.languageCode ?? get().activeLanguageCode });
  },

  setLessonRun(patch) {
    set((s) => {
      const next = { ...s.lessonRun, ...patch };
      // Run ended: mirror the day's outcome to the gateway as one internal
      // activity row, so a reload lands back on "Today's lesson created"
      // instead of redoing finished work. Mid-run ticks stay in memory — an
      // interrupted run deserves its fresh start — and `making` is never
      // stored, since a reload can never resume an in-flight run.
      if (patch.making === false && next.day) {
        const userId = s.profile?.id;
        if (userId) {
          void db.logActivity(userId, {
            type: 'lesson_run_state',
            languageCode: s.activeLanguageCode ?? '',
            detail: JSON.stringify({ day: next.day, statuses: next.statuses, lang: next.lang, level: next.level }),
          }).catch(() => { /* the run itself still stands — only the reload-restore is lost */ });
        }
      }
      return { lessonRun: next };
    });
  },

  async refreshActivity() {
    const profile = get().profile;
    if (!profile) return;
    try {
      const activity = await db.readActivity(profile.id, 500);
      set({ activity });
    } catch { /* keep the current list on a failed read */ }
  },

  async addPoolWord(input) {
    const profile = get().profile;
    if (!profile) throw new db.DataError('No profile');
    planGate(get());
    // Chokepoint guard: My words never takes a word the vocabulary or the
    // pool already holds — same rule, same in-memory check.
    const hit = findExistingCapture(input.word, input.languageCode, get().words, get().pool);
    if (hit) {
      throw new db.DataError(hit.where === 'lesson'
        ? `"${hit.word.word}" already exists in the vocabulary (${hit.word.cefrLevel} · letter ${hit.word.letterKey})`
        : `"${hit.word.word}" is already waiting in My words`);
    }
    const created = await db.createPoolWord({
      languageCode: input.languageCode,
      word: input.word,
      meaning: input.meaning ?? '',
      exampleSentence: input.exampleSentence ?? '',
      sentenceTranslation: input.sentenceTranslation ?? '',
      source: input.source,
      cefrLevel: input.cefrLevel ?? '',
      letterKey: input.letterKey ?? '',
      difficulty: input.difficulty ?? '',
      notes: input.notes ?? '',
    });
    set((s) => ({ pool: [...s.pool, created] }));
    return created;
  },

  async updatePoolWord(id, patch) {
    await db.updatePoolWord(id, patch);
    set((s) => ({ pool: s.pool.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  },

  async removePoolWord(id) {
    await db.deletePoolWord(id);
    set((s) => ({ pool: s.pool.filter((p) => p.id !== id) }));
  },
}));

function sortWords(words: LearningWord[]): LearningWord[] {
  return [...words].sort((a, b) =>
    b.learningDate.localeCompare(a.learningDate) || b.createdAt.localeCompare(a.createdAt));
}

/** Convenience uid re-export for callers that create local ephemeral ids. */
export { uid };
