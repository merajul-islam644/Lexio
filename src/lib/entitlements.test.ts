import { describe, expect, it } from 'vitest';
import { TRIAL_DAYS, computeEntitlements, type SubscriptionRecord } from './entitlements';

const sub = (patch: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  plan: 'pro_yearly',
  status: 'active',
  currentPeriodEnd: '2030-01-31',
  ...patch,
});

describe('TRIAL_DAYS', () => {
  it('matches the 15-day trial the landing page promises', () => {
    expect(TRIAL_DAYS).toBe(15);
  });
});

describe('computeEntitlements — trial derived from the profile clock', () => {
  it('a fresh account (created today) sits on day one of the trial with 15 days left', () => {
    const ent = computeEntitlements(null, '2026-12-24', '2026-12-24');
    expect(ent.tier).toBe('trial');
    expect(ent.daysLeft).toBe(15);
    expect(ent.trialEndsOn).toBe('2027-01-08');
    expect(ent.canCapture).toBe(true);
    expect(ent.canUseAi).toBe(true);
    expect(ent.readOnly).toBe(false);
  });

  it('ten days in, 5 days remain', () => {
    const ent = computeEntitlements(null, '2026-12-14', '2026-12-24');
    expect(ent.daysLeft).toBe(5);
    expect(ent.readOnly).toBe(false);
  });

  it('the 15th day itself is still free — the last trial day', () => {
    const ent = computeEntitlements(null, '2026-12-10', '2026-12-24');
    expect(ent.daysLeft).toBe(1);
    expect(ent.canCapture).toBe(true);
    expect(ent.readOnly).toBe(false);
  });

  it('the day after the trial window ends, the workspace turns read-only', () => {
    const ent = computeEntitlements(null, '2026-12-09', '2026-12-24');
    expect(ent.daysLeft).toBe(0);
    expect(ent.tier).toBe('expired');
    expect(ent.canCapture).toBe(false);
    expect(ent.canUseAi).toBe(false);
    expect(ent.readOnly).toBe(true);
  });

  it('a missing or invalid trial start still lets the learner in (day-zero trial, generous)', () => {
    const broken = computeEntitlements(null, '', '2026-12-24');
    expect(broken.tier).toBe('trial');
    expect(broken.daysLeft).toBe(0);
    expect(broken.canCapture).toBe(true);
    expect(broken.readOnly).toBe(false);
  });
});

describe('computeEntitlements — paid plans from the subscription row', () => {
  it('lifetime is pro forever, regardless of any period end', () => {
    const ent = computeEntitlements(sub({ plan: 'lifetime', currentPeriodEnd: null }), '2010-01-01', '2040-06-01');
    expect(ent.tier).toBe('pro');
    expect(ent.canCapture).toBe(true);
    expect(ent.canUseAi).toBe(true);
    expect(ent.unlimitedLessonWords).toBe(true);
    expect(ent.readOnly).toBe(false);
  });

  it('an active plan with a future period end is pro', () => {
    const ent = computeEntitlements(sub({ currentPeriodEnd: '2027-01-31' }), '2020-01-01', '2026-12-24');
    expect(ent.tier).toBe('pro');
    expect(ent.unlimitedLessonWords).toBe(true);
    expect(ent.readOnly).toBe(false);
  });

  it('a period ending today is still paid through the day', () => {
    const ent = computeEntitlements(sub({ currentPeriodEnd: '2026-12-24' }), '2020-01-01', '2026-12-24');
    expect(ent.tier).toBe('pro');
    expect(ent.canCapture).toBe(true);
  });

  it('a period that ended yesterday is expired — read-only, no AI', () => {
    const ent = computeEntitlements(sub({ currentPeriodEnd: '2026-12-23' }), '2020-01-01', '2026-12-24');
    expect(ent.tier).toBe('expired');
    expect(ent.canCapture).toBe(false);
    expect(ent.canUseAi).toBe(false);
    expect(ent.readOnly).toBe(true);
  });

  it('a canceled plan keeps running until its period end, then expires', () => {
    const inGrace = computeEntitlements(sub({ status: 'canceled', currentPeriodEnd: '2027-01-31' }), '2020-01-01', '2026-12-24');
    expect(inGrace.tier).toBe('pro');
    expect(inGrace.readOnly).toBe(false);
    const after = computeEntitlements(sub({ status: 'canceled', currentPeriodEnd: '2026-11-30' }), '2020-01-01', '2026-12-24');
    expect(after.tier).toBe('expired');
    expect(after.readOnly).toBe(true);
  });

  it('past_due keeps access (provider grace) — the row, not the wall, warns', () => {
    const ent = computeEntitlements(sub({ status: 'past_due', currentPeriodEnd: '2026-12-20' }), '2020-01-01', '2026-12-24');
    expect(ent.tier).toBe('pro');
    expect(ent.canCapture).toBe(true);
    expect(ent.canUseAi).toBe(true);
  });

  it('an explicit expired status expires even with a live-looking period end', () => {
    const ent = computeEntitlements(sub({ status: 'expired', currentPeriodEnd: '2030-01-01' }), '2020-01-01', '2026-12-24');
    expect(ent.tier).toBe('expired');
    expect(ent.readOnly).toBe(true);
  });

  it('an unknown plan never grants pro', () => {
    // Values arrive over the wire — TypeScript's union cannot vouch for them.
    const ent = computeEntitlements(sub({ plan: 'free' as SubscriptionRecord['plan'], currentPeriodEnd: null }), '2010-01-01', '2026-12-24');
    expect(ent.tier).toBe('expired');
    expect(ent.canCapture).toBe(false);
  });
});

describe('computeEntitlements — trial caps lessons, pro does not', () => {
  it('the trial keeps the daily-goal cap', () => {
    const ent = computeEntitlements(null, '2026-12-20', '2026-12-24');
    expect(ent.unlimitedLessonWords).toBe(false);
  });

  it('monthly and yearly both lift the cap', () => {
    expect(computeEntitlements(sub({ plan: 'pro_monthly' }), '2020-01-01', '2026-12-24').unlimitedLessonWords).toBe(true);
    expect(computeEntitlements(sub({ plan: 'pro_yearly' }), '2020-01-01', '2026-12-24').unlimitedLessonWords).toBe(true);
  });
});
