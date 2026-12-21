import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { useBlocksAuth } from '@/hooks/useBlocksAuth';
import { LocalizationProvider } from '@/lib/i18n/LocalizationProvider';
import { isLoginConfigured, loginCallbackUrl } from '@/lib/blocks/config';
import { AppLayout } from '@/components/layout/AppLayout';
import { ReviewSession } from '@/components/learning/ReviewSession';
import Overview from '@/pages/Overview';
import LevelPage from '@/pages/LevelPage';
import LetterPage from '@/pages/LetterPage';
import ReviewPage from '@/pages/ReviewPage';
import SearchPage from '@/pages/SearchPage';
import SettingsPage from '@/pages/SettingsPage';
import ProfilePage from '@/pages/ProfilePage';
import WelcomePage from '@/pages/WelcomePage';
import LoginPage from '@/pages/LoginPage';
import CallbackPage from '@/pages/CallbackPage';
import NotFoundPage from '@/pages/NotFoundPage';

/**
 * Top-level switch. The OIDC callback is a real path (`/login/callback`, the
 * registered redirect URI), which HashRouter cannot route — so it is handled
 * at the path level before the hash router mounts. App itself renders no
 * hooks, keeping the conditional return rule-safe.
 */
export default function App() {
  return (
    <LocalizationProvider>
      {window.location.pathname === '/login/callback' ? <CallbackPage /> : <MainApp />}
    </LocalizationProvider>
  );
}

function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app">
      <div className="flex items-center gap-3 text-fg2" role="status" aria-label={label}>
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" />
        {label}
      </div>
    </div>
  );
}

function MainApp() {
  const blocksAuth = useBlocksAuth();
  const booted = useAppStore((s) => s.booted);
  const hasSession = useAppStore((s) => s.hasSession);
  const profile = useAppStore((s) => s.profile);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const reviewSession = useUiStore((s) => s.reviewSession);
  const closeReviewSession = useUiStore((s) => s.closeReviewSession);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!booted || blocksAuth === 'checking') {
    return <LoadingScreen label="Loading Lexio…" />;
  }

  // Hosted-login gate: unauthenticated users only ever see the sign-in screen.
  if (blocksAuth === 'signedOut') {
    if (isLoginConfigured()) {
      return <LoginPage />;
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-app px-4">
        <main
          className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-float"
          role="alert"
        >
          <h1 className="text-lg font-semibold text-fg">Login is not configured</h1>
          <p className="mt-2 text-sm text-fg2">
            Register this exact callback URL on the OIDC client, then set{' '}
            <code>VITE_BLOCKS_OIDC_CLIENT_ID</code> in <code>.env</code>:
          </p>
          <p className="mt-2 break-all rounded-lg border border-line bg-app px-3 py-2 font-mono text-xs text-fg">
            {loginCallbackUrl()}
          </p>
        </main>
      </div>
    );
  }

  const signedIn = hasSession && Boolean(profile);

  return (
    <HashRouter>
      <Toaster position="bottom-center" richColors={false} toastOptions={{
        className: 'border-line bg-surface text-fg shadow-float',
      }} />
      {!signedIn ? (
        <Routes>
          <Route path="*" element={<WelcomePage hasProfile={Boolean(profile)} />} />
        </Routes>
      ) : (
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Navigate to="/overview" replace />} />
            <Route path="/overview" element={<Overview />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/language/:language/:level" element={<LevelPage />} />
            <Route path="/language/:language/:level/:letter" element={<LetterPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            {/* Old bookmarked settings URLs keep working through redirects. */}
            <Route path="/settings/profile" element={<Navigate to="/profile" replace />} />
            <Route path="/settings/learning" element={<Navigate to="/settings" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      )}
      {reviewSession ? (
        <ReviewSession
          words={reviewSession.words}
          language={getLanguage(activeLanguageCode)}
          title={reviewSession.title}
          onDone={closeReviewSession}
        />
      ) : null}
    </HashRouter>
  );
}
