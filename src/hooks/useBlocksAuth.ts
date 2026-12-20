import { useEffect, useState } from 'react';
import { isBlocksAuthenticated } from '@/lib/blocks/auth';

export type BlocksAuthStatus = 'checking' | 'signedIn' | 'signedOut';

/**
 * One-shot session check on mount. IAM is the source of truth (the hosted
 * flow holds no locally readable token), so this asks IAM directly rather
 * than inspecting storage. Ongoing visibility/polling refresh can be layered
 * on later without changing callers.
 */
export function useBlocksAuth(): BlocksAuthStatus {
  const [status, setStatus] = useState<BlocksAuthStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    void isBlocksAuthenticated().then((ok) => {
      if (!cancelled) setStatus(ok ? 'signedIn' : 'signedOut');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return status;
}
