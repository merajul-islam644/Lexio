import { useRef, useState } from 'react';
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, LogOut, Moon, Monitor, Plus, Sun, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getLanguage, LANGUAGE_CATALOG, SUPPORT_LANGUAGES } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { exportAllData } from '@/services/db';
import { SRS_DEFAULTS } from '@/utils/srs';
import { localTimeZone } from '@/utils/dates';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/utils/cn';

type Tab = 'profile' | 'learning';

export default function SettingsPage() {
  const [params] = useSearchParams();
  const tab: Tab = params.get('tab') === 'learning' ? 'learning' : 'profile';
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const languages = useAppStore((s) => s.languages);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const navigate = useNavigate();

  return (
    <section className="animate-page-in">
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {tab === 'learning' ? 'Learning preferences' : 'Profile settings'}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">
          {tab === 'learning'
            ? 'Goals, targets, review schedule, and your data.'
            : 'Your identity, language for meanings, and appearance.'}
        </p>
      </div>

      <nav aria-label="Settings sections" className="mb-5 flex gap-1 border-b border-line">
        <NavLink
          to="/settings/profile"
          className={({ isActive }) => cn(
            '-mb-px rounded-t-md border-b-2 px-4 py-2 text-[14px] font-semibold no-underline hover:bg-surface-hover',
            isActive ? 'border-accent text-accent-strong' : 'border-transparent text-fg2',
          )}
        >
          Profile
        </NavLink>
        <NavLink
          to="/settings/learning"
          className={({ isActive }) => cn(
            '-mb-px rounded-t-md border-b-2 px-4 py-2 text-[14px] font-semibold no-underline hover:bg-surface-hover',
            isActive ? 'border-accent text-accent-strong' : 'border-transparent text-fg2',
          )}
        >
          Learning
        </NavLink>
      </nav>

      <div className="flex max-w-[720px] flex-col gap-4">
        {tab === 'profile' ? (
          <>
            <ProfileSection />
            <RegionSection />
            <AppearanceSection />
            <SessionSection />
          </>
        ) : (
          <>
            <GoalSection />
            <TargetsSection />
            <ScheduleSection />
            <LanguagesSection languages={languages} activeCode={activeLanguageCode} onNavigate={navigate} />
            <DataSection />
          </>
        )}
      </div>
    </section>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="mb-1.5">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {desc ? <p className="-mt-1 mb-3 text-[13px] text-fg2">{desc}</p> : null}
      {children}
    </Card>
  );
}

function ProfileSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const [name, setName] = useState(profile?.displayName ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [saving, setSaving] = useState(false);

  return (
    <Section title="Account" desc="How you appear inside your workspace.">
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="set-name" className="flex-col items-start gap-0.5"><span>Display name</span></Label>
          <Input id="set-name" className="max-w-[300px] flex-1" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="set-email" className="flex-col items-start gap-0.5">
            <span>Email</span>
            <span className="text-xs font-normal text-fg2">Never shared — stored locally only</span>
          </Label>
          <Input id="set-email" type="email" className="max-w-[300px] flex-1" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!name.trim()) {
                toast.error('Display name cannot be empty');
                return;
              }
              setSaving(true);
              try {
                await updateProfile({ displayName: name.trim(), email: email.trim() });
                toast('Profile saved');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not save');
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function RegionSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const [tz, setTz] = useState(profile?.timeZone ?? '');
  const [support, setSupport] = useState(profile?.preferredSupportLanguage ?? 'en');
  const [saving, setSaving] = useState(false);

  return (
    <Section title="Meanings & region">
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="set-support" className="flex-col items-start gap-0.5">
            <span>Support language</span>
            <span className="text-xs font-normal text-fg2">Used for the Meaning and Sentence translation fields</span>
          </Label>
          <Select id="set-support" className="max-w-[300px] flex-1" value={support} onChange={(e) => setSupport(e.target.value)}>
            {SUPPORT_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.nativeName}</option>)}
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label htmlFor="set-tz" className="flex-col items-start gap-0.5">
            <span>Time zone</span>
            <span className="text-xs font-normal text-fg2">Decides where “today” begins</span>
          </Label>
          <div className="flex max-w-[340px] flex-1 items-center gap-2">
            <Input id="set-tz" value={tz} onChange={(e) => setTz(e.target.value)} className="flex-1" />
            <Button variant="secondary" size="sm" onClick={() => setTz(localTimeZone())}>Detect</Button>
          </div>
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await updateProfile({ preferredSupportLanguage: support, timeZone: tz.trim() });
                toast('Saved');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not save');
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'Saving…' : 'Save region & language'}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function AppearanceSection() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);

  const options = [
    { value: 'light', label: 'Light', icon: <Sun className="h-4 w-4" /> },
    { value: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" /> },
    { value: 'system', label: 'System', icon: <Monitor className="h-4 w-4" /> },
  ] as const;

  return (
    <Section title="Appearance">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13.5px] font-semibold">Theme</span>
        <div role="radiogroup" aria-label="Theme" className="flex gap-1.5">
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
  return (
    <Section title="Session">
      <p className="mb-2.5 text-[13px] text-fg2">Signing out keeps all your words and progress on this device.</p>
      <Button
        variant="ghostDanger"
        onClick={async () => {
          await signOut();
          navigate('/welcome');
        }}
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </Button>
    </Section>
  );
}

function GoalSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [goal, setGoal] = useState(String(settings.dailyGoal));
  const [saving, setSaving] = useState(false);

  return (
    <Section title="Daily goal" desc="Drives the progress bar on the Overview. Words counted per calendar day.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor="set-goal">Words per day</Label>
        <Input id="set-goal" type="number" min={1} max={100} className="max-w-[120px]" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </div>
      <div>
        <Button
          disabled={saving}
          onClick={async () => {
            const v = Math.max(1, Math.min(100, parseInt(goal, 10) || 0));
            if (!v) {
              toast.error('Enter a goal between 1 and 100');
              return;
            }
            setSaving(true);
            try {
              await updateSettings({ dailyGoal: v });
              toast('Daily goal saved');
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? 'Saving…' : 'Save goal'}
        </Button>
      </div>
    </Section>
  );
}

function TargetsSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [saving, setSaving] = useState(false);

  return (
    <Section title="Level targets" desc="Optional personal word-count targets per CEFR level. Without a target, level pages show counts only.">
      <div className="grid grid-cols-3 gap-2.5 max-md:grid-cols-2">
        {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((level) => (
          <div key={level} className="flex items-center gap-2">
            <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">{level}</span>
            <Input
              ref={(n) => { inputs.current[level] = n; }}
              type="number"
              min={0}
              placeholder=""
              defaultValue={settings.levelTargets[level] ? String(settings.levelTargets[level]) : ''}
              className="flex-1 py-1.5 text-[13px]"
            />
          </div>
        ))}
      </div>
      <div>
        <Button
          disabled={saving}
          onClick={async () => {
            const next: Record<string, number> = {};
            for (const [level, el] of Object.entries(inputs.current)) {
              const v = parseInt(el?.value ?? '', 10);
              if (v > 0) next[level] = v;
            }
            setSaving(true);
            try {
              await updateSettings({ levelTargets: next });
              toast('Targets saved');
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? 'Saving…' : 'Save targets'}
        </Button>
      </div>
    </Section>
  );
}

function ScheduleSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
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

  const fields: [keyof typeof values, string, string][] = [
    ['again', '“Again” (days)', '0 = due again today'],
    ['hard', '“Hard” (days)', ''],
    ['good', '“Good” (days)', ''],
    ['easy', '“Easy” (days)', ''],
    ['multiplier', 'Growth multiplier', 'Interval growth per success'],
    ['maxInterval', 'Maximum interval (days)', ''],
  ];

  return (
    <Section title="Review schedule" desc="A simple interval schedule you can tune. Lexio does not claim it is scientifically optimal — review history is stored, so a better scheduler can be applied later.">
      <div className="flex flex-col divide-y divide-dashed divide-line">
        {fields.map(([key, label, hint]) => (
          <div key={key} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <Label htmlFor={`srs-${key}`} className="flex-col items-start gap-0">
              <span>{label}</span>
              {hint ? <span className="text-xs font-normal text-fg2">{hint}</span> : null}
            </Label>
            <Input
              id={`srs-${key}`}
              type="number"
              step={key === 'multiplier' ? '0.1' : '1'}
              min={0}
              className="max-w-[140px]"
              value={values[key]}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2.5">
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
              toast('Review schedule saved');
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? 'Saving…' : 'Save schedule'}
        </Button>
        <Button
          variant="ghost"
          onClick={() => setValues({
            again: String(SRS_DEFAULTS.again),
            hard: String(SRS_DEFAULTS.hard),
            good: String(SRS_DEFAULTS.good),
            easy: String(SRS_DEFAULTS.easy),
            multiplier: String(SRS_DEFAULTS.multiplier),
            maxInterval: String(SRS_DEFAULTS.maxInterval),
          })}
        >
          Restore defaults
        </Button>
      </div>
    </Section>
  );
}

function LanguagesSection({ languages, activeCode, onNavigate }: {
  languages: { id: string; languageCode: string; isActive: boolean }[];
  activeCode: string | null;
  onNavigate: (path: string) => void;
}) {
  const addLanguage = useAppStore((s) => s.addLanguage);
  const switchLanguage = useAppStore((s) => s.switchLanguage);
  const [showOptions, setShowOptions] = useState(false);
  const options = LANGUAGE_CATALOG.filter((l) => !languages.some((m) => m.languageCode === l.code));

  return (
    <Section title="Learning languages" desc="Each language keeps its own alphabet, letters, and vocabulary. Switching never mixes data.">
      {languages.map((rec) => {
        const cfg = getLanguage(rec.languageCode);
        return (
          <div key={rec.id} className="flex items-center gap-3 border-b border-dashed border-line py-2.5 last:border-b-0">
            <span className="inline-flex h-6 min-w-[30px] items-center justify-center rounded-md bg-accent-soft px-1.5 text-[11.5px] font-bold text-accent-strong">
              {cfg?.mark ?? '??'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold">{cfg?.name ?? rec.languageCode} · {cfg?.nativeName ?? ''}</p>
              <p className="text-xs text-fg2">{cfg?.alphabet.length ?? 0} letters</p>
            </div>
            {rec.isActive ? (
              <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-strong">Active</span>
            ) : null}
          </div>
        );
      })}
      {showOptions ? (
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-line p-3">
          {options.length === 0 ? (
            <p className="text-[13px] text-fg2">Every available language is already in your workspace.</p>
          ) : null}
          {options.map((lang) => (
            <div key={lang.code} className="flex items-center gap-3">
              <span className="inline-flex h-6 min-w-[30px] items-center justify-center rounded-md bg-accent-soft px-1.5 text-[11.5px] font-bold text-accent-strong">{lang.mark}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{lang.name} · {lang.nativeName}</p>
                <p className="text-[12.5px] text-fg2">{lang.description}</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await addLanguage(lang.code);
                  await switchLanguage(lang.code);
                  setShowOptions(false);
                  toast(`${lang.name} added`);
                  onNavigate(`/language/${lang.code}/A1`);
                }}
              >
                Add
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      <div>
        <Button variant="secondary" onClick={() => setShowOptions(!showOptions)}>
          <Plus className="h-4 w-4" />
          Add a language
        </Button>
        {activeCode ? null : null}
      </div>
    </Section>
  );
}

function DataSection() {
  const clearAllData = useAppStore((s) => s.clearAllData);
  const navigate = useNavigate();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [confirmingDemo, setConfirmingDemo] = useState(false);
  const seedDemoData = useAppStore((s) => s.seedDemoData);

  return (
    <Section title="Your data" desc="Everything lives on this device. Export creates a JSON backup.">
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="secondary"
          onClick={async () => {
            const json = await exportAllData();
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `lexio-export-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            toast('Export downloaded');
          }}
        >
          <Download className="h-4 w-4" />
          Export as JSON
        </Button>
        <Button variant="secondary" onClick={() => setConfirmingDemo(true)}>Load demo data</Button>
        <Button variant="ghostDanger" onClick={() => setConfirmingClear(true)}>
          <Trash2 className="h-4 w-4" />
          Delete everything
        </Button>
      </div>

      <ConfirmDialog
        open={confirmingDemo}
        title="Load demo data?"
        message="Adds about eight sample German A1 words spread over the last three days, plus a little review history. Your own words are never touched."
        confirmLabel="Load demo data"
        onOpenChange={setConfirmingDemo}
        onConfirm={async () => {
          try {
            await seedDemoData();
            toast('Demo data loaded — see A1 under German');
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not load demo data');
          }
        }}
      />
      <ConfirmDialog
        open={confirmingClear}
        title="Delete all data?"
        message="Removes your account, every word, all review history, and settings on this device. This cannot be undone."
        confirmLabel="Delete everything"
        onOpenChange={setConfirmingClear}
        onConfirm={async () => {
          await clearAllData();
          navigate('/welcome');
        }}
      />
    </Section>
  );
}
