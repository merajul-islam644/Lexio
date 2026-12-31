import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Moon, Monitor, Sun } from 'lucide-react';
import { SUPPORT_LANGUAGES } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { SRS_DEFAULTS } from '@/utils/srs';
import { localTimeZone } from '@/utils/dates';
import { cn } from '@/utils/cn';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Section } from '@/components/common/SectionCard';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';

/** Learning preferences, meanings language & region, and appearance — the
 * sidebar "Settings" page. Identity and session live on Profile (/profile). */
export default function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const { t } = useLocalization();

  return (
    <section className="animate-page-in">
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {t('nav.settings', 'Settings')}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">
          {t('settings.subLearning', 'Goals, targets, review schedule, and your data.')}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <GoalSection />
        <RegionSection />
        <ScheduleSection />
        <AppearanceSection />
      </div>
    </section>
  );
}

function GoalSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const { t } = useLocalization();
  const [goal, setGoal] = useState(String(settings.dailyGoal));
  const [saving, setSaving] = useState(false);

  return (
    <Section title={t('settings.goalTitle', 'Daily goal')} desc={t('settings.goalDesc', 'Drives the progress bar on the Overview. Words counted per calendar day.')}>
      <div className="flex max-w-[520px] flex-col gap-1.5">
        <Label htmlFor="set-goal">{t('settings.wordsPerDay', 'Words per day')}</Label>
        <Input id="set-goal" type="number" min={1} max={100} className="max-w-[120px] max-md:max-w-none" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </div>
      <div className="mt-3 flex justify-end">
        <Button
          disabled={saving}
          onClick={async () => {
            const v = Math.max(1, Math.min(100, parseInt(goal, 10) || 0));
            if (!v) {
              toast.error(t('settings.goalRangeErr', 'Enter a goal between 1 and 100'));
              return;
            }
            setSaving(true);
            try {
              await updateSettings({ dailyGoal: v });
              toast(t('settings.goalSavedToast', 'Daily goal saved'));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? t('words.saving', 'Saving…') : t('action.save', 'Save')}
        </Button>
      </div>
    </Section>
  );
}

function ScheduleSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const { t } = useLocalization();
  const [values, setValues] = useState<Record<string, string>>({
    again: String(settings.srs.again),
    hard: String(settings.srs.hard),
    good: String(settings.srs.good),
    easy: String(settings.srs.easy),
    multiplier: String(settings.srs.multiplier),
    maxInterval: String(settings.srs.maxInterval),
  });
  const [saving, setSaving] = useState(false);

  const num = (key: string, min: number, max: number, fallback: number) => {
    const raw = parseFloat(values[key]);
    return Number.isNaN(raw) ? fallback : Math.max(min, Math.min(max, raw));
  };

  const fields: [keyof typeof values, string, string, string][] = [
    ['again', t('settings.srsAgain', '“Again” (days)'), t('settings.srsAgainHint', '0 = due again today'), ''],
    ['hard', t('settings.srsHard', '“Hard” (days)'), '', ''],
    ['good', t('settings.srsGood', '“Good” (days)'), '', ''],
    ['easy', t('settings.srsEasy', '“Easy” (days)'), '', ''],
    ['multiplier', t('settings.srsMultiplier', 'Growth multiplier'), t('settings.srsMultiplierHint', 'Interval growth per success'), ''],
    ['maxInterval', t('settings.srsMaxInterval', 'Maximum interval (days)'), '', ''],
  ];

  return (
    <Section title={t('settings.scheduleTitle', 'Review schedule')} desc={t('settings.scheduleDesc', 'A simple interval schedule you can tune. Lexio does not claim it is scientifically optimal — review history is stored, so a better scheduler can be applied later.')}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 max-sm:grid-cols-1">
        {fields.map(([key, label, hint]) => (
          <div key={key} className="flex flex-col gap-1.5">
            <Label htmlFor={`srs-${key}`} className="flex-col items-start gap-0">
              <span>{label}</span>
              {hint ? <span className="text-xs font-normal text-fg2">{hint}</span> : null}
            </Label>
            <Input
              id={`srs-${key}`}
              type="number"
              step={key === 'multiplier' ? '0.1' : '1'}
              min={0}
              className="max-w-[160px] max-md:max-w-none"
              value={values[key]}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2.5">
        {/* Restore sits left of Save — Save keeps the bottom-right slot in
            every section. */}
        <Button
          variant="secondary"
          onClick={() => setValues({
            again: String(SRS_DEFAULTS.again),
            hard: String(SRS_DEFAULTS.hard),
            good: String(SRS_DEFAULTS.good),
            easy: String(SRS_DEFAULTS.easy),
            multiplier: String(SRS_DEFAULTS.multiplier),
            maxInterval: String(SRS_DEFAULTS.maxInterval),
          })}
        >
          {t('settings.restoreDefaults', 'Restore defaults')}
        </Button>
        <Button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await updateSettings({
                srs: {
                  again: num('again', 0, 7, SRS_DEFAULTS.again),
                  hard: num('hard', 1, 30, SRS_DEFAULTS.hard),
                  good: num('good', 1, 30, SRS_DEFAULTS.good),
                  easy: num('easy', 1, 60, SRS_DEFAULTS.easy),
                  multiplier: num('multiplier', 1, 4, SRS_DEFAULTS.multiplier),
                  maxInterval: num('maxInterval', 7, 365, SRS_DEFAULTS.maxInterval),
                },
              });
              toast(t('settings.scheduleSavedToast', 'Review schedule saved'));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? t('words.saving', 'Saving…') : t('action.save', 'Save')}
        </Button>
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
            <span className="text-xs font-normal text-fg2">{t('settings.tzNote', 'Decides where \u201Ctoday\u201D begins')}</span>
          </Label>
          <div className="flex items-center gap-2">
            <Input id="set-tz" value={tz} onChange={(e) => setTz(e.target.value)} className="flex-1" />
            <Button variant="secondary" size="sm" onClick={() => setTz(localTimeZone())}>{t('settings.detect', 'Detect')}</Button>
          </div>
        </div>
        <div className="mt-1 flex justify-end">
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
            {saving ? t('words.saving', 'Saving…') : t('action.save', 'Save')}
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
        <div role="radiogroup" aria-label={t('theme.label', 'Theme')} className="flex flex-wrap gap-1.5">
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
