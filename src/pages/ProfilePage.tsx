import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_LANGUAGES } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { localTimeZone } from '@/utils/dates';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Section } from '@/components/common/SectionCard';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/utils/cn';

/** The learner's own page — identity, meanings language & region, appearance, session. */
export default function ProfilePage() {
  const { t } = useLocalization();

  return (
    <section className="animate-page-in">
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {t('nav.me', 'Profile')}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">
          {t('settings.subProfile', 'Your identity, language for meanings, and appearance.')}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <ProfileSection />
        <RegionSection />
        <AppearanceSection />
        <SessionSection />
      </div>
    </section>
  );
}

function ProfileSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { t } = useLocalization();
  const [name, setName] = useState(profile?.displayName ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [saving, setSaving] = useState(false);

  return (
    <Section title={t('settings.accountTitle', 'Account')} desc={t('settings.accountDesc', 'How you appear inside your workspace.')}>
      <div className="flex flex-col gap-3.5">
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-name" className="flex-col items-start gap-0.5"><span>{t('settings.displayName', 'Display name')}</span></Label>
          <Input id="set-name" className="max-w-[520px] flex-1" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-email" className="flex-col items-start gap-0.5">
            <span>{t('settings.email', 'Email')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.emailNote', 'Never shared — stored locally only')}</span>
          </Label>
          <Input id="set-email" type="email" className="max-w-[520px] flex-1" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!name.trim()) {
                toast.error(t('settings.nameEmptyErr', 'Display name cannot be empty'));
                return;
              }
              setSaving(true);
              try {
                await updateProfile({ displayName: name.trim(), email: email.trim() });
                toast(t('settings.detailsDoneToast', 'Details updated'));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : t('settings.couldNotSave', 'Could not save'));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? t('words.saving', 'Saving…') : t('settings.saveProfile', 'Save profile')}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function RegionSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { t } = useLocalization();
  const [tz, setTz] = useState(profile?.timeZone ?? '');
  const [support, setSupport] = useState(profile?.preferredSupportLanguage ?? 'en');
  const [saving, setSaving] = useState(false);

  // Keep the picker in step with the profile — the boot-time support-language
  // heal may land after this section mounted.
  useEffect(() => {
    setSupport(profile?.preferredSupportLanguage ?? 'en');
  }, [profile?.preferredSupportLanguage]);

  return (
    <Section title={t('settings.regionTitle', 'Meanings & region')}>
      <div className="flex flex-col gap-3.5">
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-support" className="flex-col items-start gap-0.5">
            <span>{t('settings.supportLang', 'Support language')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.supportLangNote', 'Used for the Meaning and Sentence translation fields')}</span>
          </Label>
          <Select id="set-support" className="max-w-[520px] flex-1" value={support} onChange={(e) => setSupport(e.target.value)}>
            {SUPPORT_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.nativeName}</option>)}
          </Select>
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-tz" className="flex-col items-start gap-0.5">
            <span>{t('settings.timeZone', 'Time zone')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.tzNote', 'Decides where “today” begins')}</span>
          </Label>
          <div className="flex items-center gap-2">
            <Input id="set-tz" value={tz} onChange={(e) => setTz(e.target.value)} className="flex-1" />
            <Button variant="secondary" size="sm" onClick={() => setTz(localTimeZone())}>{t('settings.detect', 'Detect')}</Button>
          </div>
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await updateProfile({ preferredSupportLanguage: support, timeZone: tz.trim() });
                // An explicit choice here is final — the boot-time heal never
                // overrides a support language the learner picked themselves.
                try { localStorage.setItem('ll.support-lang-touched', '1'); } catch {}
                toast(t('settings.savedToast', 'Saved'));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : t('settings.couldNotSave', 'Could not save'));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? t('words.saving', 'Saving…') : t('settings.saveRegion', 'Save region & language')}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function AppearanceSection() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);
  const { t } = useLocalization();

  const options = [
    { value: 'light', label: t('theme.light', 'Light'), icon: <Sun className="h-4 w-4" /> },
    { value: 'dark', label: t('theme.dark', 'Dark'), icon: <Moon className="h-4 w-4" /> },
    { value: 'system', label: t('theme.system', 'System'), icon: <Monitor className="h-4 w-4" /> },
  ] as const;

  return (
    <Section title={t('settings.appearanceTitle', 'Appearance')}>
      <div className="flex max-w-[520px] flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">{t('theme.label', 'Theme')}</span>
        <div role="radiogroup" aria-label={t('theme.label', 'Theme')} className="flex gap-1.5">
          {options.map((o) => (
            <label
              key={o.value}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-btn border bg-surface px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
                theme === o.value ? 'border-accent bg-accent-softer text-accent-strong' : 'border-line hover:border-line2',
              )}
            >
              <input
                type="radio"
                name="set-theme"
                value={o.value}
                checked={theme === o.value}
                onChange={() => applyTheme(o.value)}
                className="sr-only"
              />
              <span className={cn('flex', theme === o.value ? 'text-accent-strong' : 'text-fg2')}>{o.icon}</span>
              {o.label}
            </label>
          ))}
        </div>
      </div>
    </Section>
  );
}

function SessionSection() {
  const signOut = useAppStore((s) => s.signOut);
  const navigate = useNavigate();
  const { t } = useLocalization();
  return (
    <Section title={t('settings.sessionTitle', 'Session')}>
      <p className="mb-2.5 text-[13px] text-fg2">{t('settings.sessionNote', 'Signing out ends your session. All your words and progress stay safe in your Blocks account — sign back in to continue.')}</p>
      <Button
        variant="ghostDanger"
        onClick={async () => {
          await signOut();
          navigate('/welcome');
        }}
      >
        <LogOut className="h-4 w-4" />
        {t('profile.signOut', 'Sign out')}
      </Button>
    </Section>
  );
}
