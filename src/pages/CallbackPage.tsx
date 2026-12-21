import { useEffect, useRef, useState } from 'react';
import { completeLogin } from '@/lib/blocks/auth';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';

/**
 * Handles the IAM redirect back to `<origin>/login/callback`. Lives outside
 * HashRouter (the OIDC redirect URI is a real path, not a hash route), so it
 * is mounted directly from App before the router. The one-shot effect is
 * ref-guarded so Strict Mode's double-invoke cannot exchange the code twice.
 */
export default function CallbackPage() {
  const [result, setResult] = useState<{ ok: boolean; message?: string } | null>(null);
  const { t } = useLocalization();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void completeLogin(window.location.href).then((r) => {
      setResult(r);
      if (r.ok) {
        // Full reload back into the app so the session gate re-checks with IAM.
        window.location.assign('/');
      }
    });
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4">
      <main
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-float"
        aria-live="polite"
      >
        {result === null ? (
          <>
            <span
              className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent"
              aria-hidden="true"
            />
            <h1 className="mt-4 text-lg font-semibold text-fg">{t('login.completing', 'Completing sign-in…')}</h1>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold text-fg">{t('login.failedTitle', 'Sign-in failed')}</h1>
            <p className="mt-2 text-sm text-fg2" role="alert">
              {result.message || t('login.failedText', 'The sign-in could not be completed.')}
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-app px-4 py-2.5 font-medium text-fg hover:bg-surface"
            >
              {t('login.backToSignIn', 'Back to sign-in')}
            </button>
          </>
        )}
      </main>
    </div>
  );
}
