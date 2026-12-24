import { useMemo } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { computeEntitlements, type Entitlements } from '@/lib/entitlements';
import { localTimeZone, todayInTZ } from '@/utils/dates';

/**
 * Today's entitlements for the signed-in account: the subscription row
 * decides when one exists, the trial clock decides until then. Recomputed
 * only when the profile or the subscription changes — the math itself is
 * cheap and pure.
 */
export function useEntitlements(): Entitlements {
  const profile = useAppStore((s) => s.profile);
  const subscription = useAppStore((s) => s.subscription);
  return useMemo(() => {
    const tz = profile?.timeZone ?? localTimeZone();
    return computeEntitlements(subscription, (profile?.createdAt ?? '').slice(0, 10), todayInTZ(tz));
  }, [profile, subscription]);
}
