import { useEffect } from 'react';
import { useAppStore } from '@/store/useAppStore';

/**
 * Real study-time tracking (spec: never fabricate metrics). A span counts
 * only while the tab is visible AND the window is focused — alt-tabbing to
 * another app pauses the meter, like standard time-on-task trackers. Every
 * state change (tick, hide, blur, close) first banks the elapsed span, so
 * the seconds before a switch are never dropped; spans over 90s are a
 * sleep or hidden stretch and are discarded instead of misattributed.
 *
 * There is deliberately no idle detection: silent reading is this app's
 * core activity, so a visible, focused page counts even with no input.
 */
export function useStudyTracker() {
  const addStudySeconds = useAppStore((s) => s.addStudySeconds);
  const profile = useAppStore((s) => s.profile);

  useEffect(() => {
    if (!profile) return;
    let last = Date.now();
    let counting = document.visibilityState === 'visible' && document.hasFocus();

    /** Bank the span that just ended (only if it was actually counted),
     *  then re-arm from the current visibility/focus state. */
    const flushAndRearm = () => {
      const wasCounting = counting;
      const delta = Date.now() - last;
      last = Date.now();
      counting = document.visibilityState === 'visible' && document.hasFocus();
      // Below 10s is a click-through blip — not worth a gateway write.
      if (wasCounting && delta >= 10000 && delta < 90000) {
        void addStudySeconds(Math.round(delta / 1000));
      }
    };

    const tick = window.setInterval(flushAndRearm, 30000);
    document.addEventListener('visibilitychange', flushAndRearm);
    window.addEventListener('blur', flushAndRearm);
    window.addEventListener('focus', flushAndRearm);
    // Tab/window close: bank whatever the learner actually studied.
    window.addEventListener('pagehide', flushAndRearm);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', flushAndRearm);
      window.removeEventListener('blur', flushAndRearm);
      window.removeEventListener('focus', flushAndRearm);
      window.removeEventListener('pagehide', flushAndRearm);
    };
  }, [profile, addStudySeconds]);
}
