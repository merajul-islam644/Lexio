import { useEffect, useRef } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { detectSupportLanguage, getLanguage, getSupportLanguage, supportLanguageFromTag } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { useBlocksAuth } from '@/hooks/useBlocksAuth';
import { LocalizationProvider, useLocalization } from '@/lib/i18n/LocalizationProvider';
import { AppLayout } from '@/components/layout/AppLayout';
import { ReviewSession } from '@/components/learning/ReviewSession';
import Overview from '@/pages/Overview';
import LevelPage from '@/pages/LevelPage';
import LetterPage from '@/pages/LetterPage';
import MyWordsPage from '@/pages/MyWordsPage';
import ReviewPage from '@/pages/ReviewPage';
import OppositesPage from '@/pages/OppositesPage';
import TopicsPage from '@/pages/TopicsPage';
import GrammarPage from '@/pages/GrammarPage';
import GrammarChapterPage from '@/pages/GrammarChapterPage';
import SearchPage from '@/pages/SearchPage';
import SettingsPage from '@/pages/SettingsPage';
import ProfilePage from '@/pages/ProfilePage';
import WelcomePage from '@/pages/WelcomePage';
import CallbackPage from '@/pages/CallbackPage';
import LandingPage from '@/pages/LandingPage';
import NotFoundPage from '@/pages/NotFoundPage';

/**
 * Top-level switch. Two paths bypass the hash router entirely: the OIDC
 * callback (`/login/callback`, the registered redirect URI) and the public
 * landing site (`/learn`, reached from the login page's Learn more button).
 * Both are real paths that the nginx/vite SPA fallback serves, and both
 * render without auth. App itself renders no hooks, keeping the conditional
 * return rule-safe.
 */
export default function App() {
  return (
    <LocalizationProvider>
      {window.location.pathname === '/login/callback' ? (
        <CallbackPage />
      ) : window.location.pathname === '/learn' ? (
        <LandingPage />
      ) : (
        <MainApp />
      )}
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
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { language, t } = useLocalization();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const healSupportRef = useRef(false);
  useEffect(() => {
    // One-time self-heal for accounts created before support language was
    // derived from the device: a profile still sitting on the untouched
    // 'en' default moves to the language the learner actually reads —
    // their UI language (or, failing that, the device language) when it is
    // one of the supported support languages. An explicit choice in Profile
    // sets the touched marker and is forever final; nothing re-heals after.
    if (!hasSession || !profile || healSupportRef.current) return;
    try {
      if (localStorage.getItem('ll.support-lang-touched') === '1') {
        healSupportRef.current = true;
        return;
      }
    } catch {
      healSupportRef.current = true;
      return;
    }
    if (profile.preferredSupportLanguage !== 'en') {
      healSupportRef.current = true;
      return;
    }
    const mapped = supportLanguageFromTag(language) ?? detectSupportLanguage();
    if (!mapped || mapped === 'en') return;
    healSupportRef.current = true;
    void (async () => {
      try {
        await updateProfile({ preferredSupportLanguage: mapped });
        try { localStorage.setItem('ll.support-lang-touched', '1'); } catch {}
        toast(t('settings.supportHealedToast', 'Meanings will now be in {lang} — change it anytime in Profile.', { lang: getSupportLanguage(mapped).nativeName }));
      } catch { /* keep the profile as-is; the Profile picker still works */ }
    })();
  }, [hasSession, profile, language, updateProfile, t]);

  if (!booted || blocksAuth === 'checking') {
    return <LoadingScreen label="Loading Lexio…" />;
  }

  // Hosted-login gate: unauthenticated users see the sign-in card.
  if (blocksAuth === 'signedOut') {
    return <WelcomePage hasProfile={false} />;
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
            <Route path="/my-words" element={<MyWordsPage />} />
            <Route path="/opposites" element={<OppositesPage mode="antonym" />} />
            <Route path="/synonyms" element={<OppositesPage mode="synonym" />} />
            <Route path="/topics" element={<TopicsPage />} />
            <Route path="/review" element={<ReviewPage />} />
            {/* Grammar has no landing page — /grammar lands on the first topic. */}
            <Route path="/grammar" element={<Navigate to="/grammar/basic-foundation" replace />} />
            <Route path="/grammar/:topic" element={<GrammarPage />} />
            <Route path="/grammar/:topic/:chapter" element={<GrammarChapterPage />} />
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
