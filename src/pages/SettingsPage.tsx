import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getLanguage, LANGUAGE_CATALOG } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { exportAllData } from '@/services/db';
import { SRS_DEFAULTS } from '@/utils/srs';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Section } from '@/components/common/SectionCard';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';

/** Learning preferences — the sidebar "Settings" page. Identity, region,
 * appearance and session live on the Profile page (/profile). */
export default function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const languages = useAppStore((s) => s.languages);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const navigate = useNavigate();
  const { t } = useLocalization();

  return (
    <section className="animate-page-in">
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {t('profile.learningPrefs', 'Learning preferences')}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">
          {t('settings.subLearning', 'Goals, targets, review schedule, and your data.')}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <GoalSection />
        <TargetsSection />
        <ScheduleSection />
        <LanguagesSection languages={languages} activeCode={activeLanguageCode} onNavigate={navigate} />
        <DataSection />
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor="set-goal">{t('settings.wordsPerDay', 'Words per day')}</Label>
        <Input id="set-goal" type="number" min={1} max={100} className="max-w-[120px]" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </div>
      <div>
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
          {saving ? t('words.saving', 'Saving…') : t('settings.saveGoal', 'Save goal')}
        </Button>
      </div>
    </Section>
  );
}

function TargetsSection() {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const { t } = useLocalization();
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [saving, setSaving] = useState(false);

  return (
    <Section title={t('settings.targetsTitle', 'Level targets')} desc={t('settings.targetsDesc', 'Optional personal word-count targets per CEFR level. Without a target, level pages show counts only.')}>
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
              toast(t('settings.targetsSavedToast', 'Targets saved'));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? t('words.saving', 'Saving…') : t('settings.saveTargets', 'Save targets')}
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
              toast(t('settings.scheduleSavedToast', 'Review schedule saved'));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? t('words.saving', 'Saving…') : t('settings.saveSchedule', 'Save schedule')}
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
          {t('settings.restoreDefaults', 'Restore defaults')}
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
  const { t } = useLocalization();
  const [showOptions, setShowOptions] = useState(false);
  const options = LANGUAGE_CATALOG.filter((l) => !languages.some((m) => m.languageCode === l.code));

  return (
    <Section title={t('settings.languagesTitle', 'Learning languages')} desc={t('settings.languagesDesc', 'Each language keeps its own alphabet, letters, and vocabulary. Switching never mixes data.')}>
      {languages.map((rec) => {
        const cfg = getLanguage(rec.languageCode);
        return (
          <div key={rec.id} className="flex items-center gap-3 border-b border-dashed border-line py-2.5 last:border-b-0">
            <span className="inline-flex h-6 min-w-[30px] items-center justify-center rounded-md bg-accent-soft px-1.5 text-[11.5px] font-bold text-accent-strong">
              {cfg?.mark ?? '??'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold">{cfg?.name ?? rec.languageCode} · {cfg?.nativeName ?? ''}</p>
              <p className="text-xs text-fg2">{t('settings.lettersCount', '{n} letters', { n: cfg?.alphabet.length ?? 0 })}</p>
            </div>
            {rec.isActive ? (
              <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-strong">{t('settings.active', 'Active')}</span>
            ) : null}
          </div>
        );
      })}
      {showOptions ? (
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-line p-3">
          {options.length === 0 ? (
            <p className="text-[13px] text-fg2">{t('lang.allAdded', 'Every available language is already in your workspace.')}</p>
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
                  toast(t('lang.addedToast', '{name} added', { name: lang.name }));
                  onNavigate(`/language/${lang.code}/A1`);
                }}
              >
                {t('settings.addLang', 'Add')}
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      <div>
        <Button variant="secondary" onClick={() => setShowOptions(!showOptions)}>
          <Plus className="h-4 w-4" />
          {t('lang.addLanguage', 'Add a language')}
        </Button>
        {activeCode ? null : null}
      </div>
    </Section>
  );
}

function DataSection() {
  const clearAllData = useAppStore((s) => s.clearAllData);
  const navigate = useNavigate();
  const { t } = useLocalization();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [confirmingDemo, setConfirmingDemo] = useState(false);
  const seedDemoData = useAppStore((s) => s.seedDemoData);

  return (
    <Section title={t('settings.dataTitle', 'Your data')} desc={t('settings.dataDesc', 'Everything lives on this device. Export creates a JSON backup.')}>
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
            toast(t('settings.exportToast', 'Export downloaded'));
          }}
        >
          <Download className="h-4 w-4" />
          {t('settings.exportJson', 'Export as JSON')}
        </Button>
        <Button variant="secondary" onClick={() => setConfirmingDemo(true)}>{t('settings.loadDemo', 'Load demo data')}</Button>
        <Button variant="ghostDanger" onClick={() => setConfirmingClear(true)}>
          <Trash2 className="h-4 w-4" />
          {t('settings.deleteAll', 'Delete everything')}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmingDemo}
        title={t('settings.demoConfirmTitle', 'Load demo data?')}
        message={t('settings.demoConfirmText', 'Adds about eight sample German A1 words spread over the last three days, plus a little review history. Your own words are never touched.')}
        confirmLabel={t('settings.loadDemo', 'Load demo data')}
        onOpenChange={setConfirmingDemo}
        onConfirm={async () => {
          try {
            await seedDemoData();
            toast(t('settings.demoLoadedToast', 'Demo data loaded — see A1 under German'));
          } catch (err) {
            toast.error(err instanceof Error ? err.message : t('settings.demoFailedToast', 'Could not load demo data'));
          }
        }}
      />
      <ConfirmDialog
        open={confirmingClear}
        title={t('settings.clearConfirmTitle', 'Delete all data?')}
        message={t('settings.clearConfirmText', 'Removes your account, every word, all review history, and settings on this device. This cannot be undone.')}
        confirmLabel={t('settings.deleteAll', 'Delete everything')}
        onOpenChange={setConfirmingClear}
        onConfirm={async () => {
          await clearAllData();
          navigate('/welcome');
        }}
      />
    </Section>
  );
}
