/** The trial strip on Overview — a quiet one-line account of where the
 *  learner stands. The 15-dot bead row shows the window at a glance; the
 *  text carries the number; the strip tints from accent through warning
 *  (last 3 days) to danger (expired — read-only, words safe). Paid plans
 *  render nothing at all: the strip exists only while the clock is running. */
import { useEntitlements } from '@/hooks/useEntitlements';
import { useUiStore } from '@/store/useUiStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/button';
import { TrialDots, type TrialTone } from './PlansDialog';

export function TrialStrip() {
  const ent = useEntitlements();
  const openPlans = useUiStore((s) => s.openPlans);
  const { t } = useLocalization();

  if (ent.tier === 'pro') return null;

  const expired = ent.tier === 'expired';
  const tone: TrialTone = expired ? 'danger' : ent.daysLeft <= 3 ? 'warning' : 'accent';

  const title = expired
    ? t('plan.trialEndedTitle', 'Trial ended')
    : t('plan.trialTitle', 'Free trial');
  const daysText = expired
    ? ''
    : ent.daysLeft === 1
      ? t('plan.trialDaysOne', '{n} day left', { n: ent.daysLeft })
      : t('plan.trialDaysMany', '{n} days left', { n: ent.daysLeft });
  const sub = expired
    ? t('plan.trialEndedSub', 'Your words are safe — pick a plan to keep learning.')
    : t('plan.trialSub', 'Your whole workspace, free for {days} days.', { days: 15 });

  return (
    <div
      role="status"
      className={cn(
        'mb-5 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-card border px-4 py-3',
        expired ? 'border-danger bg-danger-soft' : tone === 'warning' ? 'border-warning bg-warning-soft' : 'border-line bg-accent-soft',
      )}
    >
      <TrialDots
        daysLeft={ent.daysLeft}
        tone={tone}
        ariaLabel={t('plan.dotsAria', '{used} of {total} trial days used', { used: 15 - ent.daysLeft, total: 15 })}
        className="max-md:hidden"
      />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2.5 text-[13.5px] font-semibold text-fg">
          {title}
          {daysText ? (
            <span className={cn('font-bold', expired ? 'text-danger-strong' : tone === 'warning' ? 'text-warning-strong' : 'text-accent-strong')}>
              {daysText}
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-[12.5px] text-fg2">{sub}</p>
      </div>
      <Button
        size="sm"
        variant={expired ? 'default' : 'soft'}
        onClick={() => openPlans(expired ? 'trialEnded' : 'browse')}
      >
        {t('plan.seePlans', 'See plans')}
      </Button>
    </div>
  );
}
