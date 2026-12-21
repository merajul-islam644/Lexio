import { useState } from 'react';
import { BookOpen, Calendar, Layers, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { LANGUAGE_CATALOG, SUPPORT_LANGUAGES } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';

/** Onboarding gate: creates the local account, picks a first language. */
export default function WelcomePage({ hasProfile }: { hasProfile: boolean }) {
  return hasProfile ? <WelcomeBack /> : <WelcomeForm />;
}

function WelcomeForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [support, setSupport] = useState('en');
  const [langCode, setLangCode] = useState('de');
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const createAccount = useAppStore((s) => s.createAccount);
  const { t } = useLocalization();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createAccount({ displayName: name, email, supportLanguage: support, firstLanguageCode: langCode, withDemo: demo });
    } catch (err) {
      setBusy(false);
      toast.error(err instanceof Error ? err.message : t('welcome.setupFailedToast', 'Setup failed — please try again'));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-app p-8 [background-image:radial-gradient(52vw_42vh_at_12%_-8%,var(--accent-soft)_0%,transparent_62%),radial-gradient(44vw_38vh_at_105%_4%,var(--accent-softer)_0%,transparent_58%)] max-md:px-5">
      <div className="grid w-full max-w-[980px] grid-cols-[1.1fr_1fr] items-center gap-12 max-[860px]:grid-cols-1 max-[860px]:gap-8">
        <div>
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-on-accent">
              <BookOpen className="h-[22px] w-[22px]" />
            </span>
            <span className="text-[20px] font-bold tracking-tight">Lexio</span>
          </div>
          <h1 className="text-[34px] font-bold leading-[1.15] tracking-tight max-[860px]:text-[27px]">
            {t('welcome.heroTitle', 'Your personal vocabulary workspace')}
          </h1>
          <p className="mt-3 max-w-[400px] text-[15.5px] text-fg2">
            {t('welcome.heroSub', 'Organize words by CEFR level and letter, log today’s learning, and revisit what slips away.')}
          </p>
          <ul className="mt-6 flex max-w-[420px] flex-col gap-3 p-0">
            <Point icon={<Calendar className="h-4 w-4" />} text={t('welcome.point1', 'A daily log per letter — today’s words file themselves under today’s date')} />
            <Point icon={<Layers className="h-4 w-4" />} text={t('welcome.point2', 'CEFR A1–C2, with each language’s real alphabet, not just A–Z')} />
            <Point icon={<RotateCcw className="h-4 w-4" />} text={t('welcome.point3', 'Spaced review for hard and often-forgotten words')} />
          </ul>
          <p className="mt-6 text-[12.5px] text-fg2">{t('welcome.privacy', 'Private by default — your workspace is tied to your Lexio account.')}</p>
        </div>

        <form onSubmit={submit} noValidate className="flex flex-col gap-3.5 rounded-card border border-line bg-surface p-6 shadow-pop">
          <h2 className="text-[18px] font-semibold">{t('welcome.formTitle', 'Set up your workspace')}</h2>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-name">
              <span>{t('welcome.name', 'Your name')}</span>
              <span className="ml-auto text-xs font-normal text-fg3">{t('welcome.optional', 'optional')}</span>
            </Label>
            <Input id="wl-name" placeholder="e.g. Nadia" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-email">
              <span>{t('welcome.email', 'Email')}</span>
              <span className="ml-auto text-xs font-normal text-fg3">{t('welcome.optional', 'optional')}</span>
            </Label>
            <Input id="wl-email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-support">{t('welcome.writeMeanings', 'I write meanings in')}</Label>
            <Select id="wl-support" value={support} onChange={(e) => setSupport(e.target.value)}>
              {SUPPORT_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.nativeName}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-lang">{t('welcome.learning', 'I’m learning')}</Label>
            <Select id="wl-lang" value={langCode} onChange={(e) => setLangCode(e.target.value)}>
              {LANGUAGE_CATALOG.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.nativeName}</option>)}
            </Select>
          </div>
          <label htmlFor="wl-demo" className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
            <input
              id="wl-demo"
              type="checkbox"
              className="h-[18px] w-[18px] cursor-pointer accent-accent"
              checked={demo}
              onChange={(e) => setDemo(e.target.checked)}
            />
            <span className="text-[14px]">{t('welcome.demo', 'Explore first with sample German words')}</span>
          </label>
          <Button type="submit" size="lg" disabled={busy} className="mt-1.5">
            {busy ? t('welcome.settingUp', 'Setting up…') : t('welcome.start', 'Start learning')}
          </Button>
        </form>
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
      <div className="flex w-full max-w-[420px] flex-col items-center gap-2.5 rounded-card border border-line bg-surface p-10 text-center shadow-pop">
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
