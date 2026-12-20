import { useEffect } from 'react';
import { useAppStore } from '@/store/useAppStore';

/**
 * Real study-time tracking: while the tab is actually visible, bank elapsed
 * seconds every 30s (spec: never fabricate metrics).
 */
export function useStudyTracker() {
  const addStudySeconds = useAppStore((s) => s.addStudySeconds);
  const profile = useAppStore((s) => s.profile);

  useEffect(() => {
    if (!profile) return;
    let last = Date.now();

    const onVisibility = () => {
      last = Date.now();
    };
    const tick = window.setInterval(() => {
      const now = Date.now();
      const delta = now - last;
      last = now;
      if (document.visibilityState === 'visible' && delta > 0 && delta < 90000) {
        void addStudySeconds(Math.round(delta / 1000));
      }
    }, 30000);

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [profile, addStudySeconds]);
}
