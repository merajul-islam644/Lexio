import { useState } from 'react';
import { BookOpen, BookOpenText, Calendar, Languages, LogIn, RotateCcw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { startLogin } from '@/lib/blocks/auth';
import { isLoginConfigured, loginCallbackUrl } from '@/lib/blocks/config';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Button } from '@/components/ui/button';

/** Pre-auth gate: the Lexio sign-in card. After a hosted sign-in the
 *  workspace is created automatically from the account's own details. */
export default function WelcomePage({ hasProfile }: { hasProfile: boolean }) {
  return hasProfile ? <WelcomeBack /> : <SignInCard />;
}

function SignInCard() {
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
    <div className="flex min-h-screen items-center justify-center bg-app p-8 [background-image:radial-gradient(52vw_42vh_at_12%_-8%,var(--accent-soft)_0%,transparent_62%),radial-gradient(44vw_38vh_at_105%_4%,var(--accent-softer)_0%,transparent_58%)] max-md:px-5">
      <div className="grid w-full max-w-[980px] grid-cols-[1.1fr_1fr] items-center gap-12 max-[860px]:grid-cols-1 max-[860px]:gap-8">
        <div>
          <div className="mb-5 flex items-center gap-3">
            <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
              <path d="M8 4v18h12" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="26" r="4" fill="#0F9D8A" />
              <circle cx="24" cy="8" r="2.5" fill="#7667D8" />
              <path d="M24 10.5v11.5" stroke="#7667D8" strokeWidth="1.6" strokeDasharray="2.5 3" />
            </svg>
            <span className="text-[20px] font-bold tracking-tight">Lexio</span>
          </div>
          <h1 className="max-w-[400px] text-[34px] font-bold leading-[1.15] tracking-tight max-[860px]:text-[27px]" style={{ textWrap: 'balance' }}>
            {t('welcome.heroTitleA', 'Learn a language,')}
            <br />
            <span
              className="text-transparent"
              style={{ backgroundImage: 'linear-gradient(92deg, var(--accent-strong), var(--accent))', WebkitBackgroundClip: 'text', backgroundClip: 'text' }}
            >
              {t('welcome.heroTitleB', 'one word at a time.')}
            </span>
          </h1>
          <p className="mt-3 max-w-[400px] text-[15.5px] text-fg2">
            {t('welcome.heroSub', 'Daily lessons, real alphabets, meanings in your own language, and smart review that keeps words from slipping away.')}
          </p>
          <ul className="mt-6 flex max-w-[420px] flex-col gap-3 p-0">
            <Point icon={<Calendar className="h-4 w-4" />} text={t('welcome.point1', 'A fresh lesson every day — new words file themselves under today’s date')} />
            <Point icon={<Languages className="h-4 w-4" />} text={t('welcome.point2', 'Every alphabet, written the real way — Bengali, Arabic, Japanese, Hindi… not just A–Z')} />
            <Point icon={<RotateCcw className="h-4 w-4" />} text={t('welcome.point3', 'Spaced review — hard and forgotten words come back right before you lose them')} />
            <Point icon={<Sparkles className="h-4 w-4" />} text={t('welcome.point4', 'Meanings in your language — write them in Bengali, English, Hindi, Spanish or Arabic')} />
          </ul>
          <p className="mt-6 text-[12.5px] text-fg2">{t('welcome.privacy', 'Private by default — your workspace is tied to your Lexio account.')}</p>
        </div>

        <div className="flex min-h-[320px] flex-col justify-center gap-4 rounded-card border border-line bg-surface p-8 shadow-pop">
          <h2 className="text-[20px] font-semibold">{t('login.title', 'Sign in to Lexio')}</h2>
          <p className="text-[13.5px] leading-relaxed text-fg2">
            {t('login.subtitle', 'Your words, meanings, review schedule and progress — all tied to your Lexio account.')}
          </p>

          {!configured ? (
            <div role="alert" className="text-[13px] text-fg2">
              {t('login.setupPrefix', 'Login is not configured in this build. Register this exact callback URL on the OIDC client, then set')}{' '}
              <code className="break-all rounded-md border border-line bg-app px-2 py-1 font-mono text-xs">{loginCallbackUrl()}</code>{' '}
              {t('login.setupSuffix', 'in .env:')}
            </div>
          ) : (
            <Button size="lg" className="mt-3" disabled={pending} onClick={() => void onSignIn()}>
              <LogIn className="h-4 w-4" />
              {pending ? t('login.redirecting', 'Redirecting…') : t('login.signIn', 'Sign in')}
            </Button>
          )}

          {error ? (
            <p role="alert" className="text-[13px] text-danger-strong">{error}</p>
          ) : null}

          {/* The door to the public landing site — a real path, so it works
              identically from the signed-out card and the setup notice. */}
          <a
            href="/learn"
            className="mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-btn border border-dotted border-line bg-surface px-4 text-[13.5px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg"
          >
            <BookOpenText className="h-4 w-4" aria-hidden="true" />
            {t('login.learnMore', 'Learn more')}
          </a>
        </div>
      </div>
    </div>
  );
}

function WelcomeBack() {
  const profile = useAppStore((s) => s.profile);
  const signInExisting = useAppStore((s) => s.signInExisting);
  const { t } = useLocalization();
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="flex w-full max-w-[420px] flex-col items-center gap-2.5 rounded-card border border-line bg-surface p-10 text-center shadow-pop max-sm:p-6">
        <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-on-accent">
          <BookOpen className="h-[22px] w-[22px]" />
        </span>
        <h1 className="text-2xl font-bold">{t('welcome.backTitle', 'Welcome back, {name}', { name: profile?.displayName.split(' ')[0] ?? t('profile.defaultName', 'Learner') })}</h1>
        <p className="text-[14px] text-fg2">{t('welcome.backSub', 'Your words and progress are right where you left them.')}</p>
        <Button
          size="lg"
          className="mt-2.5"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await signInExisting();
            } catch {
              setBusy(false);
              toast.error(t('welcome.signInFailedToast', 'Could not sign in — please try again'));
            }
          }}
        >
          {busy ? t('welcome.opening', 'Opening…') : t('welcome.continue', 'Continue learning')}
        </Button>
      </div>
    </div>
  );
}

function Point({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <li className="flex items-start gap-2.5 text-[14px] text-fg2">
      <span className="mt-0.5 flex shrink-0 text-accent-strong">{icon}</span>
      {text}
    </li>
  );
}
