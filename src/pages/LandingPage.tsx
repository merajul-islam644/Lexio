/** The public landing site (/learn) — reached from the login page's
 *  "Learn more" button. No auth, no app chrome: the product story — what
 *  Lexio does, how it works, and one door back to sign-in. Every color
 *  rides the theme tokens verified against BOTH themes: elevated surfaces
 *  use surface2, strokes use fg3, and accent-soft appears only as a chip
 *  behind accent-strong icons — the combinations the app already proves. */
import { useEffect, useState } from 'react';
import {
  ArrowRight, BookMarked, Check, Flame, FlipHorizontal2, Heart, Languages,
  MessageSquare, Moon, NotebookPen, RotateCcw, Sparkles, Sun, TrendingUp,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { Input, Textarea } from '@/components/ui/input';
import { submitFeedback } from '@/services/db';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { CEFR_ORDER, CURRICULUM_LEVEL_TARGETS } from '@/lib/levels';
import { getCefrLevel } from '@/config/languages';
import { fmt } from '@/utils/format';
import { LEVEL_FOCUS } from '@/components/learning/LevelTargetsDialog';

/** The per-level target ladder shown on the public page — the same single
 *  source the app's serial ladder reads, with running cumulative totals. */
const TARGET_ROWS = (() => {
  let cumulative = 0;
  return CEFR_ORDER.map((level) => {
    cumulative += CURRICULUM_LEVEL_TARGETS[level];
    return {
      level,
      target: CURRICULUM_LEVEL_TARGETS[level],
      cumulative,
      label: getCefrLevel(level)?.label ?? level,
    };
  });
})();

/** The Lexora brand mark, verbatim — the same one the sidebar carries. */
function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path d="M8 4v18h12" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="26" r="4" fill="#0F9D8A" />
      <circle cx="24" cy="8" r="2.5" fill="#7667D8" />
      <path d="M24 10.5v11.5" stroke="#7667D8" strokeWidth="1.6" strokeDasharray="2.5 3" />
    </svg>
  );
}

export default function LandingPage() {
  const { t } = useLocalization();
  // The billing-period toggle — the whole pricing demo hangs off it. The
  // charge itself is deliberately not wired up: this is a demo system.
  const [period, setPeriod] = useState<'monthly' | 'yearly' | 'lifetime'>('yearly');
  // Theme toggler for the public page: the landing is pre-auth, so it flips
  // the document token set and persists the choice the same way the app's
  // own picker does (ll.theme + ll.theme-set) — WITHOUT touching the
  // gateway, which a signed-out visitor cannot write to anyway.
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('ll.theme', next);
      localStorage.setItem('ll.theme-set', '1');
    } catch { /* private mode — the flip still applies for this visit */ }
    setTheme(next);
  };

  // The feedback form — one pipeline, four doors: feature requests,
  // improvements, wishes and plain feedback all land in the same inbox.
  const FB_TYPES = [
    { value: 'feature', label: t('site.typeFeature', 'Feature request'), icon: Sparkles },
    { value: 'improvement', label: t('site.typeImprovement', 'Improvement'), icon: TrendingUp },
    { value: 'wish', label: t('site.typeWish', 'Wish'), icon: Heart },
    { value: 'feedback', label: t('site.typeFeedback', 'Feedback'), icon: MessageSquare },
  ] as const;
  const [fbType, setFbType] = useState<string>('feedback');
  const [fbName, setFbName] = useState('');
  const [fbEmail, setFbEmail] = useState('');
  const [fbMessage, setFbMessage] = useState('');
  const [fbState, setFbState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [fbError, setFbError] = useState('');
  // Scroll-spy: whichever section currently crosses the viewport's upper
  // band lights up its nav link, so the reader always knows where they are.
  const [activeSection, setActiveSection] = useState('');
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>('section[id]'));
    if (sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);
  const NAV = [
    { id: 'features', label: t('site.navFeatures', 'Features') },
    { id: 'languages', label: t('site.navLanguages', 'Languages') },
    { id: 'how', label: t('site.navHow', 'How it works') },
    { id: 'targets', label: t('site.navTargets', 'Level targets') },
    { id: 'pricing', label: t('site.navPricing', 'Pricing') },
    { id: 'feedback', label: t('site.navFeedback', 'Feedback') },
  ];

  const submitFeedbackForm = async () => {
    if (!fbMessage.trim()) {
      setFbError(t('site.fbNeedMessage', 'Write a few words first — what should we build, improve or change?'));
      return;
    }
    setFbState('sending');
    setFbError('');
    try {
      await submitFeedback({ name: fbName.trim(), email: fbEmail.trim(), type: fbType, message: fbMessage.trim() });
      setFbState('sent');
    } catch (e) {
      setFbError(e instanceof Error ? e.message : t('site.fbErr', 'Could not send — try again in a moment.'));
      setFbState('error');
    }
  };

  const features = [
    {
      icon: Sparkles,
      title: t('site.f1t', 'AI-built daily lessons'),
      body: t('site.f1b', 'One tap builds a fresh lesson at your level — every word filed under today’s date, drawn first from the words you captured yourself.'),
    },
    {
      icon: Languages,
      title: t('site.f2t', 'Every alphabet, the real way'),
      body: t('site.f2b', 'Bengali consonants, German umlauts, Japanese kana, Arabic letters — words live under the letter they actually start with, in full scripts.'),
    },
    {
      icon: RotateCcw,
      title: t('site.f3t', 'Review that never slips'),
      body: t('site.f3b', 'A queue ranked by what you forgot, what is due, what is hard and what is brand new — spaced so nothing quietly disappears.'),
    },
    {
      icon: BookMarked,
      title: t('site.f4t', 'A grammar textbook on tap'),
      body: t('site.f4b', '92 chapters of German grammar with rules, tables, exercises and answer keys — drafted for your level and readable in your language.'),
    },
    {
      icon: FlipHorizontal2,
      title: t('site.f5t', 'Opposite words, paired'),
      body: t('site.f5b', 'Antonym pairs generated at your level, each word with a meaning and a short example sentence — saved as a collection you can read like a book.'),
    },
    {
      icon: Flame,
      title: t('site.f6t', 'Metrics that never lie'),
      body: t('site.f6b', 'Streaks built from real activity days, study time banked only while you actually read, and progress shown as word counts — never as a promise.'),
    },
  ];
  const scripts = ['Deutsch', 'বাংলা', 'Español', 'العربية', '日本語', 'हिन्दी', 'Français', 'Русский'];
  const steps = [
    { icon: NotebookPen, title: t('site.s1t', 'Capture'), body: t('site.s1b', 'Meet a word anywhere — drop it into My words with one tap, hints optional. The AI fills the rest later.') },
    { icon: Sparkles, title: t('site.s2t', 'Learn'), body: t('site.s2b', 'Your daily lesson places captured words, drafts fresh ones at your level, and reads them back to you like a book.') },
    { icon: RotateCcw, title: t('site.s3t', 'Review'), body: t('site.s3b', 'Rate what you remember — again, hard, good, easy — and the queue decides exactly when each word returns.') },
  ];

  return (
    <div className="min-h-screen bg-app">
      <style>{`
        @keyframes site-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        .site-rise { animation: site-rise .7s cubic-bezier(.2,.7,.3,1) both; }
        .site-rise-2 { animation-delay: .12s; }
        .site-rise-3 { animation-delay: .24s; }
        @media (prefers-reduced-motion: reduce) { .site-rise { animation: none !important; } }
      `}</style>

      {/* ------------------------------- header ------------------------------ */}
      <header className="sticky top-0 z-40 border-b border-line bg-app/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5">
          <a href="/" className="flex items-center gap-2.5 font-bold no-underline" aria-label="Lexio — back to sign in">
            <BrandMark />
            <span className="text-[17px] tracking-tight">Lexio</span>
          </a>
          <nav aria-label="Site" className="hidden items-center gap-7 text-[13.5px] font-medium text-fg2 sm:flex">
            {NAV.map(({ id, label }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={activeSection === id ? 'location' : undefined}
                className={cn(
                  'no-underline transition-colors',
                  activeSection === id ? 'font-semibold text-accent-strong' : 'hover:text-fg',
                )}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark'
                ? t('site.switchToLight', 'Switch to light mode')
                : t('site.switchToDark', 'Switch to dark mode')}
              title={theme === 'dark'
                ? t('site.switchToLight', 'Switch to light mode')
                : t('site.switchToDark', 'Switch to dark mode')}
              className="flex h-9 w-9 items-center justify-center rounded-btn border border-line bg-surface text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
            <a href="/" className="inline-flex h-9 items-center gap-2 rounded-btn bg-accent px-4 text-[13px] font-semibold text-on-accent no-underline transition-opacity hover:opacity-90">
              {t('site.getStarted', 'Get started')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      {/* -------------------------------- hero ------------------------------- */}
      <section className="relative overflow-hidden [background-image:radial-gradient(52vw_42vh_at_12%_-8%,var(--accent-soft)_0%,transparent_62%),radial-gradient(44vw_38vh_at_105%_4%,var(--accent-softer)_0%,transparent_58%)]">
        <div className="mx-auto grid max-w-[1100px] grid-cols-[1.05fr_1fr] items-center gap-12 px-5 py-20 max-lg:grid-cols-1 max-lg:gap-14 max-lg:py-14">
          <div>
            <span className="site-rise inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-semibold text-fg2">
              <Sparkles className="h-3.5 w-3.5 text-accent-strong" aria-hidden="true" />
              {t('site.heroBadge', 'A private workspace for real vocabulary')}
            </span>
            <h1 className="site-rise site-rise-2 mt-5 text-[42px] font-bold leading-[1.08] tracking-tight max-md:text-[32px]" style={{ textWrap: 'balance' }}>
              {t('site.heroTitleA', 'Learn a language,')}
              <br />
              <span
                className="text-transparent"
                style={{ backgroundImage: 'linear-gradient(92deg, var(--accent-strong), var(--accent))', WebkitBackgroundClip: 'text', backgroundClip: 'text' }}
              >
                {t('site.heroTitleB', 'one word at a time.')}
              </span>
            </h1>
            <p className="site-rise site-rise-3 mt-4 max-w-[52ch] text-[15.5px] leading-relaxed text-fg2">
              {t('site.heroSub', 'Lexio turns the words you meet into a daily lesson, keeps every alphabet honest, and reviews each word right before it slips away — with meanings written in your own language.')}
            </p>
            <div className="site-rise site-rise-3 mt-7 flex flex-wrap items-center gap-3">
              <a href="/" className="inline-flex h-11 items-center gap-2 rounded-btn bg-accent px-6 text-[14px] font-semibold text-on-accent no-underline transition-opacity hover:opacity-90">
                {t('site.ctaPrimary', 'Start learning free')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#features" className="inline-flex h-11 items-center gap-2 rounded-btn border border-line bg-surface px-6 text-[14px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg">
                {t('site.ctaSecondary', 'See what’s inside')}
              </a>
            </div>
            <p className="site-rise site-rise-3 mt-4 text-[12.5px] text-fg3">
              {t('site.heroNote', 'No trial timers, no ads — your words stay tied to your own account.')}
            </p>
          </div>

          {/* the app, as a small honest illustration */}
          <div className="site-rise site-rise-2 flex justify-center max-lg:justify-start">
            <div className="w-full max-w-[400px] rounded-card border border-line bg-surface p-5 shadow-float">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <span className="flex items-center gap-2 font-bold">
                  <BrandMark size={20} />
                  <span className="text-[14px] tracking-tight">Lexio</span>
                </span>
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-accent-strong">
                  {t('site.mockToday', 'Today')}
                </span>
              </div>
              <div className="mt-3.5 flex items-center justify-between">
                <span className="text-[14px] font-bold">{t('site.mockTitle', 'Today’s learning')}</span>
                <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-bold text-accent-strong">A1 · 30/65</span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
                <div className="h-full w-[46%] rounded-full bg-accent" />
              </div>
              <div className="mt-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-2.5 rounded-btn border border-line bg-surface2 px-3 py-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-[10px] font-bold text-accent-strong">A</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">der Apfel</span>
                  <span className="min-w-0 truncate text-[12px] text-fg2">apple / আপেল</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-btn border border-line bg-surface2 px-3 py-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-[10px] font-bold text-accent-strong">B</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">die Banana</span>
                  <span className="min-w-0 truncate text-[12px] text-fg2">banana / কলা</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-btn border border-dashed border-line px-3 py-2">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-strong" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg2">{t('site.mockFooter', 'AI lesson ready — 5 new words under A')}</span>
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-fg3" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------ features ----------------------------- */}
      <section id="features" className="mx-auto max-w-[1100px] px-5 py-16 max-md:py-12">
        <h2 className="text-[28px] font-bold tracking-tight" style={{ textWrap: 'balance' }}>
          {t('site.featuresTitle', 'Everything a word needs, in one place')}
        </h2>
        <p className="mt-2.5 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
          {t('site.featuresSub', 'No loose flashcards and no spreadsheets — Lexio keeps capture, lessons, review and grammar inside one workspace.')}
        </p>
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-4">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-card border border-line bg-surface p-5 transition-transform hover:-translate-y-1">
              <span className="flex h-9 w-9 items-center justify-center rounded-btn bg-accent-soft text-accent-strong">
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-[15px] font-bold">{title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-fg2">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------ languages ---------------------------- */}
      <section id="languages" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-[1100px] px-5 py-14 max-md:py-10">
          <h2 className="text-[24px] font-bold tracking-tight">{t('site.langsTitle', 'Real scripts, not transliterations')}</h2>
          <p className="mt-2 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
            {t('site.langsSub', '33 learning languages with full native alphabets — file Japanese under あ, Bengali under ক, German under Ä — plus meanings in your own language.')}
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {scripts.map((s) => (
              <span key={s} className="inline-flex h-9 items-center rounded-full border border-line bg-app px-4 text-[13.5px] font-semibold text-fg2">
                {s}
              </span>
            ))}
            <span className="inline-flex h-9 items-center rounded-full border border-dashed border-line px-4 text-[13.5px] font-semibold text-fg3">
              {t('site.langsMore', '+ 25 more')}
            </span>
          </div>
        </div>
      </section>

      {/* ---------------------------- how it works --------------------------- */}
      <section id="how" className="mx-auto max-w-[1100px] px-5 py-16 max-md:py-12">
        <h2 className="text-[28px] font-bold tracking-tight">{t('site.howTitle', 'Three moves, every day')}</h2>
        <p className="mt-2.5 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
          {t('site.howSub', 'The whole loop is small enough to finish before breakfast — and small enough to repeat tomorrow.')}
        </p>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, body }, i) => (
            <div key={title} className="relative rounded-card border border-line bg-surface p-6">
              <span className="absolute right-5 top-4 font-[system-ui] text-[30px] font-bold leading-none tracking-tight text-line" aria-hidden="true">
                {`0${i + 1}`}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-btn bg-accent-soft text-accent-strong">
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-[15.5px] font-bold">{title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-fg2">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------ targets ------------------------------ */}
      <section id="targets" className="mx-auto max-w-[1100px] px-5 py-16 max-md:py-12">
        <h2 className="text-[28px] font-bold tracking-tight">{t('site.targetsTitle', 'A clear goal for every level')}</h2>
        <p className="mt-2.5 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
          {t('targets.intro', 'CEFR describes what you can do at each level — it sets no official word counts. Lexio follows widely used curriculum estimates, so every level has a clear goal.')}
        </p>
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-4">
          {TARGET_ROWS.map((r) => (
            <div key={r.level} className="rounded-card border border-line bg-surface p-5 transition-transform hover:-translate-y-1">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">
                  {r.level}
                </span>
                <span className="min-w-0 truncate text-[14px] font-bold">{t(`level.${r.level}`, r.label)}</span>
                <span className="ml-auto shrink-0 text-right">
                  <span className="block text-[19px] font-bold leading-none tabular-nums">{fmt(r.target)}</span>
                  <span className="block text-[10.5px] text-fg3">{t('targets.newAtLevel', 'new words at this level')}</span>
                </span>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-fg2">{t(`levelFocus.${r.level}`, LEVEL_FOCUS[r.level])}</p>
              <p className="mt-2.5 border-t border-dashed border-line pt-2.5 text-[12px] tabular-nums text-fg3">
                {t('targets.totalByLevel', '{n} in total by this level', { n: fmt(r.cumulative) })}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-5 max-w-[80ch] text-[12.5px] leading-relaxed text-fg3">
          {t('targets.note', 'Word counts vary across research and frameworks — these are practical learning targets, not an official CEFR assessment.')}
        </p>
      </section>

      {/* ------------------------------- pricing ----------------------------- */}
      <section id="pricing" className="mx-auto max-w-[1100px] px-5 pb-16 max-md:pb-10">
        <h2 className="text-[28px] font-bold tracking-tight">{t('site.pricingTitle', 'Simple pricing, honest demo')}</h2>
        <p className="mt-2.5 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
          {t('site.pricingSub', 'Core learning starts with a 15-day free trial. Pick how you would rather pay for Pro — the toggle is live, the charge is not: billing is not wired up yet.')}
        </p>
        <div className="mt-6 inline-flex rounded-full border border-line bg-surface p-1" role="group" aria-label={t('site.pToggleAria', 'Billing period')}>
          {(['monthly', 'yearly', 'lifetime'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              aria-pressed={period === p}
              className={cn(
                'rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors',
                period === p ? 'bg-accent text-on-accent' : 'text-fg2 hover:text-fg',
              )}
            >
              {p === 'monthly' ? t('site.pMonthly', 'Monthly') : p === 'yearly' ? t('site.pYearly', 'Yearly') : t('site.pLifetime', 'Lifetime')}
            </button>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Free — static */}
          <div className="rounded-card border border-line bg-surface p-6">
            <h3 className="text-[16px] font-bold">{t('site.planFree', 'Free')}</h3>
            <p className="mt-1 text-[12.5px] text-fg2">{t('site.planFreeNote', 'Core learning — free for the first 15 days, no card.')}</p>
            <p className="mt-4 text-[34px] font-bold leading-none tracking-tight">$0</p>
            <p className="mt-1.5 text-[12px] font-semibold text-warning-strong">
              {t('site.freeTrialDays', '15-day free trial — then pick a plan to keep going.')}
            </p>
            <ul className="mt-5 flex flex-col gap-2.5 text-[13px] text-fg2">
              {[
                t('site.freePerk1', 'Daily AI lessons'),
                t('site.freePerk2', 'All 33 languages with real alphabets'),
                t('site.freePerk3', 'Spaced review queue'),
                t('site.freePerk4', 'Opposite-word collection'),
              ].map((perk) => (
                <li key={perk} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-strong" aria-hidden="true" />
                  {perk}
                </li>
              ))}
            </ul>
            <a href="/" className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-btn border border-line bg-surface px-4 text-[13.5px] font-semibold text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg">
              {t('site.planFreeCta', 'Start the 15-day trial')}
            </a>
          </div>
          {/* Pro / Lifetime — the featured card follows the toggle */}
          <div className="relative rounded-card border-[1.5px] border-accent bg-surface p-6 shadow-float">
            <span className="absolute -top-3 left-6 rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-on-accent">
              {period === 'lifetime' ? t('site.planOnceBadge', 'One payment') : t('site.planPopularBadge', 'Most popular')}
            </span>
            <h3 className="text-[16px] font-bold">
              {period === 'lifetime' ? t('site.planLifetime', 'Lifetime') : t('site.planPro', 'Pro')}
            </h3>
            <p className="mt-1 text-[12.5px] text-fg2">
              {period === 'monthly'
                ? t('site.planProMonthlyNote', 'Billed monthly — cancel anytime.')
                : period === 'yearly'
                  ? t('site.planProYearlyNote', 'Billed once a year — two months free.')
                  : t('site.planLifetimeNote', 'Pay once — every feature, forever.')}
            </p>
            <p className="mt-4 text-[34px] font-bold leading-none tracking-tight">
              {period === 'monthly' ? '$4.99' : period === 'yearly' ? '$39' : '$99'}
              <span className="ml-1.5 text-[13px] font-semibold text-fg2">
                {period === 'monthly' ? t('site.perMonth', '/ month') : period === 'yearly' ? t('site.perYear', '/ year') : t('site.once', 'once')}
              </span>
            </p>
            {period === 'yearly' ? (
              <p className="mt-1 text-[12px] font-semibold text-success-strong">{t('site.perMonthEq', '≈ $3.25 / month — save 35%')}</p>
            ) : null}
            <ul className="mt-5 flex flex-col gap-2.5 text-[13px] text-fg2">
              {[
                t('site.proPerk1', 'Everything in Free'),
                t('site.proPerk2', 'Unlimited words per lesson'),
                t('site.proPerk3', 'The full 92-chapter grammar textbook'),
                t('site.proPerk4', 'AI coach insights'),
                t('site.proPerk5', 'Priority support'),
              ].map((perk) => (
                <li key={perk} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-strong" aria-hidden="true" />
                  {perk}
                </li>
              ))}
            </ul>
            <a href="/" className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-btn bg-accent px-4 text-[13.5px] font-semibold text-on-accent no-underline transition-opacity hover:opacity-90">
              {period === 'lifetime' ? t('site.planLifetimeCta', 'Go Lifetime') : t('site.planProCta', 'Choose Pro')}
            </a>
          </div>
        </div>
        <p className="mt-5 text-center text-[12.5px] text-fg3">
          {t('site.pricingDemo', 'Demo pricing — billing is not wired up yet, nothing is charged.')}
        </p>
      </section>

      {/* ------------------------------ feedback ----------------------------- */}
      <section id="feedback" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-[760px] px-5 py-14 max-md:py-10">
          <h2 className="text-[24px] font-bold tracking-tight">{t('site.fbTitle', 'Tell us what to build next')}</h2>
          <p className="mt-2 max-w-[62ch] text-[14.5px] leading-relaxed text-fg2">
            {t('site.fbSub', 'Feature requests, improvements, wishes, plain feedback — every note lands in our inbox and gets read when we plan what comes next.')}
          </p>
          {fbState === 'sent' ? (
            <div className="mt-6 flex flex-col items-start gap-2.5 rounded-card border border-line bg-surface2 p-6" role="status">
              <span className="flex h-9 w-9 items-center justify-center rounded-btn bg-accent-soft text-accent-strong">
                <Check className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="text-[14px] font-semibold">{t('site.fbThanks', 'Thanks — your note landed in our inbox.')}</p>
              <p className="text-[13px] text-fg2">{t('site.fbThanksSub', 'We read every submission when we plan what to build next.')}</p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-1"
                onClick={() => { setFbState('idle'); setFbMessage(''); }}
              >
                {t('site.fbAnother', 'Send another')}
              </Button>
            </div>
          ) : (
            <form
              className="mt-6 flex flex-col gap-3.5"
              onSubmit={(e) => { e.preventDefault(); void submitFeedbackForm(); }}
            >
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('site.fbTypeAria', 'Feedback type')}>
                {FB_TYPES.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFbType(value)}
                    aria-pressed={fbType === value}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
                      fbType === value ? 'border-accent bg-accent text-on-accent' : 'border-line bg-app text-fg2 hover:text-fg',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Input
                  value={fbName}
                  onChange={(e) => setFbName(e.target.value)}
                  placeholder={t('site.fbName', 'Your name (optional)')}
                  aria-label={t('site.fbName', 'Your name (optional)')}
                  className="h-10"
                />
                <Input
                  value={fbEmail}
                  type="email"
                  onChange={(e) => setFbEmail(e.target.value)}
                  placeholder={t('site.fbEmail', 'Email (optional — if you want a reply)')}
                  aria-label={t('site.fbEmail', 'Email (optional — if you want a reply)')}
                  className="h-10"
                />
              </div>
              <Textarea
                rows={4}
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder={t('site.fbMessage', 'What should we build, improve or change?')}
                aria-label={t('site.fbMessage', 'What should we build, improve or change?')}
              />
              {fbError ? <p role="alert" className="text-[13px] text-danger-strong">{fbError}</p> : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={fbState === 'sending'}>
                  {fbState === 'sending' ? t('site.fbSending', 'Sending…') : t('site.fbSend', 'Send feedback')}
                </Button>
                <span className="text-[12px] text-fg3">{t('site.fbNote', 'Name and email are optional.')}</span>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* ------------------------------ final CTA ---------------------------- */}
      <section className="mx-auto max-w-[1100px] px-5 pb-20 pt-16 max-md:pt-12">
        <div className="relative overflow-hidden rounded-card border border-line bg-surface px-8 py-12 text-center [background-image:radial-gradient(40vw_30vh_at_18%_0%,var(--accent-soft)_0%,transparent_60%),radial-gradient(36vw_28vh_at_100%_100%,var(--accent-softer)_0%,transparent_58%)] max-md:px-5 max-md:py-9">
          <h2 className="mx-auto max-w-[24ch] text-[30px] font-bold leading-[1.12] tracking-tight" style={{ textWrap: 'balance' }}>
            {t('site.finalTitle', 'Your first lesson is one sign-in away')}
          </h2>
          <p className="mx-auto mt-3 max-w-[52ch] text-[14.5px] leading-relaxed text-fg2">
            {t('site.finalSub', 'Sign in and Lexio builds your workspace from your account — capture a word, make a lesson, keep the streak honest.')}
          </p>
          <div className="mt-7 flex justify-center">
            <Button size="lg" onClick={() => { window.location.href = '/'; }}>
              {t('site.finalCta', 'Open Lexio')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>

      {/* ------------------------------- footer ------------------------------ */}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-5 py-6 max-md:flex-col max-md:text-center">
          <span className="flex items-center gap-2.5 font-bold">
            <BrandMark size={22} />
            <span className="text-[15px] tracking-tight">Lexio</span>
          </span>
          <p className="text-[12.5px] text-fg2">
            {t('site.footerTag', 'A private language-learning workspace, built on SELISE Blocks.')}
          </p>
          <p className="text-[12.5px] text-fg3">© 2026 Lexio</p>
        </div>
      </footer>
    </div>
  );
}
