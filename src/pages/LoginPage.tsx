import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { startLogin } from '@/lib/blocks/auth';
import { isLoginConfigured, loginCallbackUrl } from '@/lib/blocks/config';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';

/**
 * Pre-authentication gate: one hosted sign-in button. When configuration is
 * missing it explains exactly what to register instead of failing on click.
 */
export default function LoginPage() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLocalization();
  const configured = isLoginConfigured();

  async function onSignIn() {
    setError(null);
    setPending(true);
    try {
      await startLogin(); // navigates the browser to IAM on success
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : 'Could not start sign-in.');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-app px-4">
      <main
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-float"
        aria-labelledby="login-title"
      >
        <h1 id="login-title" className="text-xl font-semibold text-fg">
          {t('login.title', 'Sign in to Lexio')}
        </h1>
        <p className="mt-2 text-sm text-fg2">
          {t('login.subtitle', 'Your vocabulary, review schedule and progress are tied to your Lexio account.')}
        </p>

        {!configured ? (
          <div className="mt-4" role="alert">
            <p className="text-sm text-fg2">
              {t('login.setupPrefix', 'Login is not configured in this build. Register this exact callback URL on the OIDC client, then set')}{' '}
              <code>VITE_BLOCKS_OIDC_CLIENT_ID</code> {t('login.setupSuffix', 'in .env:')}
            </p>
            <p className="mt-2 break-all rounded-lg border border-line bg-app px-3 py-2 font-mono text-xs text-fg">
              {loginCallbackUrl()}
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={pending}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
            ) : (
              <LogIn size={18} aria-hidden="true" />
            )}
            {pending ? t('login.redirecting', 'Redirecting…') : t('login.signIn', 'Sign in')}
          </button>
        )}

        {error ? (
          <p className="mt-4 text-sm text-red-500" role="alert">
            {error}
          </p>
        ) : null}
      </main>
    </div>
  );
}
