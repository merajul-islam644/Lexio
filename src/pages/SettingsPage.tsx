import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { LANGUAGE_CATALOG } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { exportAllData } from '@/services/db';
import { SRS_DEFAULTS } from '@/utils/srs';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { notifyAiConfigChanged, readAiGateway, type AiGatewayConfig } from '@/lib/ai';
import { Section } from '@/components/common/SectionCard';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';

/** Learning preferences — the sidebar "Settings" page. Identity, region,
 * appearance and session live on the Profile page (/profile). */
export default function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const languages = useAppStore((s) => s.languages);
  const navigate = useNavigate();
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
        <TargetsSection />
        <ScheduleSection />
        <LanguagesSection languages={languages} onNavigate={navigate} />
        <AiGatewaySection />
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
      <div className="flex max-w-[520px] flex-col gap-1.5">
        <Label htmlFor="set-goal">{t('settings.wordsPerDay', 'Words per day')}</Label>
        <Input id="set-goal" type="number" min={1} max={100} className="max-w-[120px]" value={goal} onChange={(e) => setGoal(e.target.value)} />
      </div>
      <div className="mt-3">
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
      <div className="grid grid-cols-3 gap-x-6 gap-y-3 max-md:grid-cols-2">
        {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const).map((level) => (
          <div key={level} className="flex max-w-[160px] flex-col gap-1.5">
            <Label htmlFor={`target-${level}`} className="gap-2">
              <span className="inline-flex h-[22px] min-w-8 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">{level}</span>
              <span className="text-xs font-normal text-fg2">{t('settings.targetWords', 'words')}</span>
            </Label>
            <Input
              id={`target-${level}`}
              ref={(n) => { inputs.current[level] = n; }}
              type="number"
              min={0}
              placeholder="—"
              defaultValue={settings.levelTargets[level] ? String(settings.levelTargets[level]) : ''}
            />
          </div>
        ))}
      </div>
      <div className="mt-3">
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
              className="max-w-[160px]"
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

function LanguagesSection({ languages, onNavigate }: {
  languages: { id: string; languageCode: string; isActive: boolean }[];
  onNavigate: (path: string) => void;
}) {
  const addLanguage = useAppStore((s) => s.addLanguage);
  const switchLanguage = useAppStore((s) => s.switchLanguage);
  const { t } = useLocalization();
  const [adding, setAdding] = useState<string | null>(null);

  /** One scrollable list of every catalog language; "Start learning" makes
   *  a language active — adding it to the workspace first when needed. */
  const startLearning = async (code: string, name: string) => {
    if (adding) return;
    setAdding(code);
    try {
      const wasNew = !languages.some((m) => m.languageCode === code);
      await addLanguage(code);
      await switchLanguage(code);
      toast(wasNew
        ? t('lang.addedToast', '{name} added', { name })
        : t('settings.switchedToast', 'Now learning {name}', { name }));
      if (wasNew) onNavigate(`/language/${code}/A1`);
    } finally {
      setAdding(null);
    }
  };

  return (
    <Section title={t('settings.languagesTitle', 'Learning languages')} desc={t('settings.languagesDesc', 'Each language keeps its own alphabet, letters, and vocabulary. Switching never mixes data.')}>
      <div className="flex max-h-[280px] flex-col divide-y divide-dashed divide-line overflow-y-auto rounded-xl border border-line">
        {LANGUAGE_CATALOG.map((lang) => {
          const rec = languages.find((m) => m.languageCode === lang.code);
          return (
            <div key={lang.code} className="flex items-center gap-3 px-3 py-2.5">
              <span className="inline-flex h-6 min-w-[30px] items-center justify-center rounded-md bg-accent-soft px-1.5 text-[11.5px] font-bold text-accent-strong">
                {lang.mark}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{lang.name} · {lang.nativeName}</p>
                <p className="text-xs text-fg2">{t('settings.lettersCount', '{n} letters', { n: lang.alphabet.length })}</p>
              </div>
              {rec?.isActive ? (
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-strong">{t('settings.active', 'Learning now')}</span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={adding !== null}
                  onClick={() => void startLearning(lang.code, lang.name)}
                >
                  {adding === lang.code ? t('words.saving', 'Saving…') : t('settings.setActive', 'Start learning')}
                </Button>
              )}
            </div>
          );
        })}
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
      </div>
      <div className="mt-3 border-t border-dashed border-line pt-3">
        <Button variant="ghostDanger" onClick={() => setConfirmingClear(true)}>
          <Trash2 className="h-4 w-4" />
          {t('settings.deleteAll', 'Delete everything')}
        </Button>
        <p className="mt-1.5 text-[12.5px] text-fg2">{t('settings.deleteAllNote', 'Removes every word, review, and setting from your account. The confirmation dialog asks before it does anything.')}</p>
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

// ---------------------------------------------------------------- AI Gateway

/** The user's own OpenAI-compatible gateway. Session-local by design: the
 * config (including the API key) lives in sessionStorage, so it is gone when
 * the tab closes and never sits in the gateway database or a JSON export.
 * Reading happens through src/lib/ai.ts — every AI feature shares it. */

function AiGatewaySection() {
  const { t } = useLocalization();
  const [url, setUrl] = useState(() => readAiGateway()?.url ?? '');
  const [apiKey, setApiKey] = useState(() => readAiGateway()?.apiKey ?? '');
  const [model, setModel] = useState(() => readAiGateway()?.model ?? '');
  const [testing, setTesting] = useState(false);

  const collect = (): AiGatewayConfig => ({
    url: url.trim().replace(/\/+$/, ''),
    apiKey: apiKey.trim(),
    model: model.trim(),
  });

  /** True (and already toasted) when any of the three fields is missing/invalid. */
  const incomplete = (): boolean => {
    const c = collect();
    if (!c.url || !/^https?:\/\//i.test(c.url)) {
      toast.error(t('settings.aiUrlErr', 'Enter a gateway URL starting with http:// or https://'));
      return true;
    }
    if (!c.apiKey) {
      toast.error(t('settings.aiKeyErr', 'Enter the API key'));
      return true;
    }
    if (!c.model) {
      toast.error(t('settings.aiModelErr', 'Enter the model name'));
      return true;
    }
    return false;
  };

  /** One tiny chat completion against the configured gateway — proves URL,
   * key, and model together. Direct browser→gateway call, never through
   * Blocks, so no key travels anywhere else. */
  async function testConnection() {
    if (incomplete()) return;
    const c = collect();
    setTesting(true);
    try {
      const res = await fetch(`${c.url}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` },
        body: JSON.stringify({ model: c.model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        toast.success(t('settings.aiOkToast', 'Connection works — {model} responded.', { model: c.model }));
      } else {
        const detail = await res.text().then((x) => x.slice(0, 200)).catch(() => '');
        toast.error(`${t('settings.aiFailToast', 'Connection failed')} — HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`${t('settings.aiFailToast', 'Connection failed')} — ${msg}. ${t('settings.aiNetHint', 'If the URL looks right, the gateway may not allow direct browser calls (CORS).')}`);
    } finally {
      setTesting(false);
    }
  }

  function save() {
    if (incomplete()) return;
    try {
      sessionStorage.setItem('ll.aiGateway', JSON.stringify(collect()));
      notifyAiConfigChanged();
      toast(t('settings.aiSavedToast', 'AI Gateway settings saved'));
    } catch {
      toast.error(t('settings.aiSaveErr', 'Could not save — storage is blocked in this browser'));
    }
  }

  return (
    <Section title={t('settings.aiTitle', 'AI Gateway')} desc={t('settings.aiDesc', 'Connect an OpenAI-compatible gateway — used by AI features you enable later.')}>
      <div className="flex flex-col gap-3.5">
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-ai-url" className="flex-col items-start gap-0.5">
            <span>{t('settings.aiUrl', 'Gateway URL')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.aiUrlNote', 'OpenAI-compatible base URL, e.g. https://gw.example.com/v1')}</span>
          </Label>
          <Input id="set-ai-url" type="url" className="max-w-[520px] flex-1" placeholder="https://gw.example.com/v1" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-ai-key" className="flex-col items-start gap-0.5">
            <span>{t('settings.aiKey', 'API key')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.aiKeyNote', 'Stored on this device only — sent nowhere but your gateway.')}</span>
          </Label>
          <Input id="set-ai-key" type="password" autoComplete="off" className="max-w-[520px] flex-1" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-ai-model" className="flex-col items-start gap-0.5">
            <span>{t('settings.aiModel', 'Model name')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.aiModelNote', 'e.g. gpt-4o-mini')}</span>
          </Label>
          <Input id="set-ai-model" className="max-w-[520px] flex-1" placeholder="gpt-4o-mini" value={model} onChange={(e) => setModel(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" disabled={testing} onClick={() => void testConnection()}>
            {testing ? t('settings.aiTesting', 'Testing…') : t('settings.aiTest', 'Test connection')}
          </Button>
          <Button onClick={save}>{t('settings.aiSave', 'Save gateway')}</Button>
        </div>
      </div>
    </Section>
  );
}
