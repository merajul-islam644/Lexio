/** The in-app Plans dialog — the landing site's pricing section, brought
 *  inside the product. Same two cards, same period toggle, same prices and
 *  copy (the site.* keys are shared so the two surfaces can never drift).
 *  Opens from the trial strip, the Profile plan section, and every plan gate
 *  — the gate ('trialEnded' reason) leads with the trial-ended notice.
 *
 *  The checkout itself is deliberately not wired yet: choosing a plan says
 *  so honestly instead of pretending to charge (the repo's no-fake-buttons
 *  rule). When the billing function lands, `choose()` becomes the checkout
 *  session call and nothing in this UI changes. */
import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Hourglass } from 'lucide-react';
import { TRIAL_DAYS } from '@/lib/entitlements';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { cn } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';

export type TrialTone = 'accent' | 'warning' | 'danger';

/** The trial clock as beads: one dot per day, filled dots are days used.
 *  The text next to it always carries the number — the dots only let the
 *  eye feel how much of the window is gone. */
export function TrialDots({ daysLeft, tone = 'accent', ariaLabel, className }: {
  daysLeft: number;
  tone?: TrialTone;
  ariaLabel?: string;
  className?: string;
}) {
  const used = Math.max(0, Math.min(TRIAL_DAYS, TRIAL_DAYS - daysLeft));
  return (
    <span className={cn('inline-flex items-center gap-[3.5px]', className)} role="img" aria-label={ariaLabel}>
      {Array.from({ length: TRIAL_DAYS }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cn(
            'h-[7px] w-[7px] rounded-full',
            i < used
              ? tone === 'danger' ? 'bg-danger-strong' : tone === 'warning' ? 'bg-warning-strong' : 'bg-accent'
              : 'bg-surface2',
          )}
        />
      ))}
    </span>
  );
}

export function PlansDialog() {
  const plans = useUiStore((s) => s.plans);
  const closePlans = useUiStore((s) => s.closePlans);
  const ent = useEntitlements();
  const { t } = useLocalization();
  // Same default the landing pricing opens on — the two toggles stay twins.
  const [period, setPeriod] = useState<'monthly' | 'yearly' | 'lifetime'>('yearly');

  const proOwned = ent.tier === 'pro';
  const gate = plans.reason === 'trialEnded' && ent.tier === 'expired';

  const sub = proOwned
    ? t('plan.dialogSubPro', 'You are on Pro — thank you for learning with Lexio.')
    : ent.tier === 'expired'
      ? t('plan.dialogSubEnded', 'Your free trial has ended. Pick a plan to keep learning.')
      : ent.daysLeft === 1
        ? t('plan.dialogSubTrialingOne', 'One day left in your free trial — see what Pro adds.')
        : t('plan.dialogSubTrialingMany', '{n} days left in your free trial — see what Pro adds.', { n: ent.daysLeft });

  /** The honest placeholder for the not-yet-wired checkout. Swapping this
   *  for the real checkout session call is the whole integration. */
  const choose = () => {
    toast(t('plan.checkoutSoon', 'Checkout is being connected — billing opens here soon.'));
  };

  const periodToggle = (
    <div className="mt-3 inline-flex max-w-full flex-wrap rounded-full border border-line bg-surface p-1" role="group" aria-label={t('site.pToggleAria', 'Billing period')}>
      {(['monthly', 'yearly', 'lifetime'] as const).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => setPeriod(p)}
          aria-pressed={period === p}
          className={cn(
            'rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors sm:px-4',
            period === p ? 'bg-accent text-on-accent' : 'text-fg2 hover:text-fg',
          )}
        >
          {p === 'monthly' ? t('site.pMonthly', 'Monthly') : p === 'yearly' ? t('site.pYearly', 'Yearly') : t('site.pLifetime', 'Lifetime')}
        </button>
      ))}
    </div>
  );

  return (
    <Dialog open={plans.open} onOpenChange={(o) => { if (!o) closePlans(); }}>
      <DialogContent size="lg">
        <DialogHeader title={t('plan.dialogTitle', 'Plans')} onClose={closePlans} />
        <DialogBody>
          {gate ? (
            <div role="alert" className="mb-4 flex items-start gap-3 rounded-card border border-danger bg-danger-soft px-4 py-3.5">
              <Hourglass className="mt-0.5 h-5 w-5 shrink-0 text-danger-strong" aria-hidden="true" />
              <div>
                <p className="text-[14px] font-semibold text-fg">{t('plan.gateTitle', 'Your 15-day trial ended')}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-fg2">
                  {t('plan.gateBody', 'Everything you learned stays right here, safe. Pick a plan below to keep adding words and lessons.')}
                </p>
              </div>
            </div>
          ) : null}
          <p className="text-[13.5px] text-fg2">{sub}</p>
          {periodToggle}
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Free — the trial the learner is standing in, not a pitch */}
            <div className="rounded-card border border-line bg-surface p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold">{t('site.planFree', 'Free')}</h3>
                {ent.tier === 'trial' ? <Badge variant="neutral">{t('plan.trialBadge', 'Trial')}</Badge> : null}
              </div>
              <p className="mt-1 text-[12.5px] text-fg2">{t('site.planFreeNote', 'Core learning — free for the first 15 days, no card.')}</p>
              <p className="mt-3.5 text-[28px] font-bold leading-none tracking-tight">$0</p>
              {ent.tier === 'trial' ? (
                <div className="mt-3">
                  <TrialDots
                    daysLeft={ent.daysLeft}
                    tone={ent.daysLeft <= 3 ? 'warning' : 'accent'}
                    ariaLabel={t('plan.dotsAria', '{used} of {total} trial days used', { used: TRIAL_DAYS - ent.daysLeft, total: TRIAL_DAYS })}
                  />
                  <p className={cn('mt-1.5 text-[12px] font-semibold', ent.daysLeft <= 3 ? 'text-warning-strong' : 'text-fg2')}>
                    {ent.daysLeft === 1
                      ? t('plan.trialDaysOne', '{n} day left', { n: ent.daysLeft })
                      : t('plan.trialDaysMany', '{n} days left', { n: ent.daysLeft })}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-[12px] font-semibold text-warning-strong">
                  {t('site.freeTrialDays', '15-day free trial — then pick a plan to keep going.')}
                </p>
              )}
              <ul className="mt-4 flex flex-col gap-2 text-[13px] text-fg2">
                {(['freePerk1', 'freePerk2', 'freePerk3', 'freePerk4'] as const).map((perk) => (
                  <li key={perk} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-strong" aria-hidden="true" />
                    {t(`site.${perk}`, {
                      freePerk1: 'Daily AI lessons',
                      freePerk2: 'All 33 languages with real alphabets',
                      freePerk3: 'Spaced review queue',
                      freePerk4: 'Opposite-word collection',
                    }[perk])}
                  </li>
                ))}
              </ul>
            </div>
            {/* Pro / Lifetime — the featured card follows the toggle */}
            <div className="relative rounded-card border-[1.5px] border-accent bg-surface p-5 shadow-float">
              <span className="absolute -top-3 left-5 rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-on-accent">
                {proOwned
                  ? t('plan.currentBadge', 'Your plan')
                  : period === 'lifetime'
                    ? t('site.planOnceBadge', 'One payment')
                    : t('site.planPopularBadge', 'Most popular')}
              </span>
              <h3 className="text-[15px] font-bold">
                {period === 'lifetime' ? t('site.planLifetime', 'Lifetime') : t('site.planPro', 'Pro')}
              </h3>
              <p className="mt-1 text-[12.5px] text-fg2">
                {period === 'monthly'
                  ? t('site.planProMonthlyNote', 'Billed monthly — cancel anytime.')
                  : period === 'yearly'
                    ? t('site.planProYearlyNote', 'Billed once a year — two months free.')
                    : t('site.planLifetimeNote', 'Pay once — every feature, forever.')}
              </p>
              <p className="mt-3.5 text-[28px] font-bold leading-none tracking-tight">
                {period === 'monthly' ? '$4.99' : period === 'yearly' ? '$39' : '$99'}
                <span className="ml-1.5 text-[13px] font-semibold text-fg2">
                  {period === 'monthly' ? t('site.perMonth', '/ month') : period === 'yearly' ? t('site.perYear', '/ year') : t('site.once', 'once')}
                </span>
              </p>
              {period === 'yearly' ? (
                <p className="mt-1 text-[12px] font-semibold text-success-strong">{t('site.perMonthEq', '≈ $3.25 / month — save 35%')}</p>
              ) : null}
              <ul className="mt-4 flex flex-col gap-2 text-[13px] text-fg2">
                {(['proPerk1', 'proPerk2', 'proPerk3', 'proPerk4', 'proPerk5'] as const).map((perk) => (
                  <li key={perk} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-strong" aria-hidden="true" />
                    {t(`site.${perk}`, {
                      proPerk1: 'Everything in Free',
                      proPerk2: 'Unlimited words per lesson',
                      proPerk3: 'The full 92-chapter grammar textbook',
                      proPerk4: 'AI coach insights',
                      proPerk5: 'Priority support',
                    }[perk])}
                  </li>
                ))}
              </ul>
              <Button
                className="mt-5 w-full"
                variant={proOwned ? 'secondary' : 'default'}
                disabled={proOwned}
                onClick={choose}
              >
                {proOwned
                  ? t('plan.currentCta', 'Current plan')
                  : period === 'lifetime'
                    ? t('site.planLifetimeCta', 'Go Lifetime')
                    : t('site.planProCta', 'Choose Pro')}
              </Button>
            </div>
          </div>
        </DialogBody>
        {/* Phone: restore the hairline + padding the borderless override kills —
            mid-scroll the clipped body rows otherwise butt into the demo note.
            Desktop never scrolls here, so it keeps the borderless look. */}
        <DialogFooter className="justify-center border-t-0 pt-0 max-md:border-t max-md:border-line max-md:pt-3">
          <p className="text-center text-[12.5px] text-fg3">{t('site.pricingDemo', 'Demo pricing — billing is not wired up yet, nothing is charged.')}</p>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
