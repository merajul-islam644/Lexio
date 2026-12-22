import { useEffect, useState } from 'react';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Button } from '@/components/ui/button';

const ARM_KEY = 'll.switcher-hint-armed';

/** First-login onboarding: an animated cartoon callout with a bouncing arrow
 *  pointing at the Overview page's learning-language switcher. A brand-new
 *  workspace (signup + very first login) arms the hint in createAccount; it
 *  then shows on the Overview until the learner taps Got it. Existing
 *  accounts and repeat logins never re-arm it. */
export function SwitcherHint() {
  const { t } = useLocalization();
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(ARM_KEY) === '1') setShow(true);
    } catch { /* storage blocked — skip the hint */ }
  }, []);

  const dismiss = () => {
    setShow(false);
    try { localStorage.removeItem(ARM_KEY); } catch { /* ignore */ }
  };

  if (!show) return null;

  return (
    <div className="relative">
      <style>{`
        @keyframes shPop { 0% { opacity: 0; transform: translateY(10px) scale(.88); } 60% { opacity: 1; transform: translateY(-3px) scale(1.03); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes shWave { 0%, 100% { transform: rotate(-10deg); } 50% { transform: rotate(14deg); } }
        @keyframes shGlow { 0%, 100% { box-shadow: 0 6px 18px rgba(91, 92, 226, .18); } 50% { box-shadow: 0 8px 26px rgba(91, 92, 226, .38); } }
      `}</style>
      <div
        role="status"
        className="absolute right-0 top-[calc(100%+16px)] z-[70] w-[264px] rounded-card border-2 border-accent bg-surface p-4 text-left shadow-pop [animation:shPop_.4s_cubic-bezier(.34,1.56,.64,1)_both,shGlow_2.4s_ease-in-out_1s_infinite]"
      >
        <span aria-hidden="true" className="absolute -top-[7px] right-6 h-3.5 w-3.5 rotate-45 animate-bounce border-l border-t border-accent bg-surface" />
        <div className="flex items-start gap-2.5">
          <span aria-hidden="true" className="select-none text-[28px] leading-none origin-bottom-left [animation:shWave_1.1s_ease-in-out_infinite]">🦜</span>
          <div className="min-w-0">
            <p className="text-[13.5px] font-bold leading-snug text-fg">
              {t('onboarding.switcherTitle', 'Pick your learning language!')}
            </p>
            <p className="mt-1 text-[12.5px] leading-snug text-fg2">
              {t('onboarding.switcherHint', 'Choose from this menu which language you want to learn — every word you save will live under it. Switch anytime!')}
            </p>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={dismiss}>
            {t('onboarding.gotIt', 'Got it')}
          </Button>
        </div>
      </div>
    </div>
  );
}
