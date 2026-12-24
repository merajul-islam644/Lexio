/**
 * Entitlements — the ONE source of truth for what the current account may do.
 * Pure and date-string based (same 'YYYY-MM-DD' convention as utils/dates, so
 * lexicographic compare IS chronological compare). Every gate in the UI and
 * the store derives from here; nothing else may decide tier access.
 *
 * Two inputs decide everything:
 *   1. the subscription row from the gateway (null = never purchased), and
 *   2. the trial clock — the profile's createdAt, +TRIAL_DAYS days.
 * The trial needs no backend: until billing is wired, every account lives on
 * the clock alone and the UI is already correct the day webhooks land.
 */
import { addDaysStr, diffDaysStr, isValidDateStr } from '@/utils/dates';
import type { PlanName, SubscriptionRecord, SubscriptionStatus } from '@/types';

export type { PlanName, SubscriptionRecord, SubscriptionStatus };

/** The free window the landing page promises: "15-day free trial — no card". */
export const TRIAL_DAYS = 15;

export type Tier = 'trial' | 'pro' | 'expired';

export interface Entitlements {
  tier: Tier;
  /** Add words / capture into My words / generate lessons. */
  canCapture: boolean;
  /** AI coach, insights, imports, cloze — every gateway-backed assist. */
  canUseAi: boolean;
  /** Pro lifts the words-per-lesson cap; the trial keeps the daily goal. */
  unlimitedLessonWords: boolean;
  /** Expired: everything readable, nothing writable. */
  readOnly: boolean;
  /** Days of trial remaining, floored at 0. Paid plans read 0 (not in trial). */
  daysLeft: number;
  /** 'YYYY-MM-DD' the trial runs through; '' outside the trial. */
  trialEndsOn: string;
}

const PRO: Entitlements = {
  tier: 'pro',
  canCapture: true,
  canUseAi: true,
  unlimitedLessonWords: true,
  readOnly: false,
  daysLeft: 0,
  trialEndsOn: '',
};

const EXPIRED: Entitlements = {
  tier: 'expired',
  canCapture: false,
  canUseAi: false,
  unlimitedLessonWords: false,
  readOnly: true,
  daysLeft: 0,
  trialEndsOn: '',
};

function trialFrom(trialStart: string, todayStr: string): Entitlements {
  if (!isValidDateStr(trialStart)) {
    // A broken clock must never lock a learner out — day-zero trial, generous.
    return { ...PRO, tier: 'trial', unlimitedLessonWords: false, daysLeft: 0, trialEndsOn: '' };
  }
  const trialEndsOn = addDaysStr(trialStart, TRIAL_DAYS);
  const daysUsed = Math.max(0, diffDaysStr(trialStart, todayStr));
  const daysLeft = Math.max(0, TRIAL_DAYS - daysUsed);
  if (todayStr >= trialEndsOn) return { ...EXPIRED, trialEndsOn };
  return {
    tier: 'trial',
    canCapture: true,
    canUseAi: true,
    unlimitedLessonWords: false,
    readOnly: false,
    daysLeft,
    trialEndsOn,
  };
}

/**
 * Decide today's entitlements. `trialStart` is the profile's createdAt as a
 * calendar date ('YYYY-MM-DD'); `todayStr` comes from the learner's timezone
 * (todayInTZ). A subscription row, when present, always wins over the clock.
 */
export function computeEntitlements(
  sub: SubscriptionRecord | null,
  trialStart: string,
  todayStr: string,
): Entitlements {
  if (!sub) return trialFrom(trialStart, todayStr);
  // The webhook is the only writer; an explicit expired status ends it all.
  if (sub.status === 'expired') return EXPIRED;
  if (sub.plan === 'lifetime') return PRO;
  if (sub.plan === 'pro_monthly' || sub.plan === 'pro_yearly') {
    // past_due keeps access on purpose — the provider is retrying payment
    // (dunning) and will move the row to canceled/expired if it gives up;
    // the Plan section shows the warning, the wall stays down.
    if (sub.status === 'past_due') return PRO;
    const end = sub.currentPeriodEnd;
    if (!end || !isValidDateStr(end)) return PRO; // no period end yet = just paid
    if (end >= todayStr) return PRO;
    return EXPIRED;
  }
  // Unknown plan values never grant pro — fail closed.
  return EXPIRED;
}
