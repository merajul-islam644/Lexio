/**
 * Settings — profile/account and learning preferences. Auto-refresh is
 * disabled on this route so unsaved form edits survive background data
 * events; saves re-render explicitly.
 */
import { el, clear, errorPanel } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { confirmDialog } from '../ui/modal.js';
import {
  getProfile, updateProfile, getSettings, updateSettings, signOut,
  listLanguages, addLanguage, exportData, clearAllData, seedDemoData,
} from '../store/db.js';
import { applyTheme } from '../ui/shell.js';
import { openAddLanguageModal, refreshNavCounts } from '../ui/shell.js';
import { localTimeZone } from '../utils/dates.js';
import { getSupportLanguage, SUPPORT_LANGUAGES, LANGUAGE_CATALOG, getLanguage } from '../data/languages.js';
import { SRS_DEFAULTS } from '../utils/srs.js';

export async function renderSettings(root, info) {
  try {
    const tab = info.params.tab === 'learning' ? 'learning' : 'profile';
    const [profile, settings, langs] = await Promise.all([getProfile(), getSettings(), listLanguages()]);
    const locale = getSupportLanguage(profile?.preferredSupportLanguage || 'en').locale;

    const page = el('section', { class: 'page page-settings' });
    page.appendChild(el('div', { class: 'settings-header' },
      el('h1', { class: 'page-title' }, tab === 'learning' ? 'Learning preferences' : 'Profile settings'),
      el('p', { class: 'page-sub' }, tab === 'learning'
        ? 'Goals, targets, review schedule, and your data.'
        : 'Your identity, language for meanings, and appearance.'),
    ));

    const tabs = el('nav', { class: 'tabs', 'aria-label': 'Settings sections' },
      el('a', { class: `tab${tab === 'profile' ? ' tab-active' : ''}`, href: '#/settings/profile' }, 'Profile'),
      el('a', { class: `tab${tab === 'learning' ? ' tab-active' : ''}`, href: '#/settings/learning' }, 'Learning'),
    );
    page.appendChild(tabs);

    const content = el('div', { class: 'settings-content' });
    page.appendChild(content);
    clear(root).appendChild(page);

    if (tab === 'profile') renderProfileTab(content, { profile, settings, locale });
    else renderLearningTab(content, { profile, settings, langs, rerender: () => renderSettings(root, info) });
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'Settings could not be loaded.', () => renderSettings(root, info)));
  }
}

// ---------------------------------------------------------------- helpers

function panel(title, desc) {
  const p = el('section', { class: 'panel settings-panel' });
  p.appendChild(el('div', { class: 'panel-head' },
    el('h2', { class: 'panel-title' }, title),
  ));
  if (desc) p.appendChild(el('p', { class: 'settings-panel-desc muted' }, desc));
  const body = el('div', { class: 'panel-body' });
  p.appendChild(body);
  return { p, body };
}

function fieldRow(labelText, control, hint = null) {
  return el('div', { class: 'settings-row' },
    el('label', { class: 'settings-label', for: control.id },
      el('span', {}, labelText),
      hint ? el('span', { class: 'settings-hint muted' }, hint) : null,
    ),
    control,
  );
}

function saveButton(label, onSave) {
  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, label);
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await onSave();
    } catch (err) {
      toast(err.message || 'Could not save', 'error');
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

// ------------------------------------------------------------- profile tab

function renderProfileTab(content, { profile, settings, locale }) {
  // Account
  const nameInput = el('input', { class: 'input', type: 'text', id: 'set-name', value: profile.displayName || '' });
  const emailInput = el('input', { class: 'input', type: 'email', id: 'set-email', value: profile.email || '', placeholder: 'you@example.com' });
  const account = panel('Account', 'How you appear inside your workspace.');
  account.body.appendChild(fieldRow('Display name', nameInput));
  account.body.appendChild(fieldRow('Email', emailInput, 'Never shared — stored locally only'));
  account.body.appendChild(saveButton('Save profile', async () => {
    if (!nameInput.value.trim()) throw new Error('Display name cannot be empty');
    await updateProfile({ displayName: nameInput.value.trim(), email: emailInput.value.trim() });
    toast('Profile saved');
    await refreshNavCounts();
  }));
  content.appendChild(account.p);

  // Meanings language + timezone
  const supportSelect = el('select', { class: 'select', id: 'set-support' });
  for (const l of SUPPORT_LANGUAGES) {
    supportSelect.appendChild(el('option', { value: l.code, selected: profile.preferredSupportLanguage === l.code }, `${l.name} · ${l.nativeName}`));
  }
  const tzInput = el('input', { class: 'input', type: 'text', id: 'set-tz', value: profile.timeZone || '' });
  const detectBtn = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, 'Detect');
  detectBtn.addEventListener('click', () => { tzInput.value = localTimeZone(); });
  const region = panel('Meanings & region');
  region.body.appendChild(fieldRow('Support language', supportSelect, 'Used for the Meaning and Sentence translation fields'));
  region.body.appendChild(el('div', { class: 'settings-row' },
    el('label', { class: 'settings-label', for: 'set-tz' },
      el('span', {}, 'Time zone'),
      el('span', { class: 'settings-hint muted' }, 'Decides where “today” begins'),
    ),
    el('div', { class: 'settings-inline' }, tzInput, detectBtn),
  ));
  region.body.appendChild(saveButton('Save region & language', async () => {
    await updateProfile({ preferredSupportLanguage: supportSelect.value, timeZone: tzInput.value.trim() });
    toast('Saved');
  }));
  content.appendChild(region.p);

  // Appearance
  const appearance = panel('Appearance');
  const seg = el('div', { class: 'segmented segmented-compact', role: 'radiogroup', 'aria-label': 'Theme' });
  for (const [value, label, ic] of [
    ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System', 'monitor'],
  ]) {
    const id = `theme-${value}`;
    const radio = el('input', { class: 'segmented-input', type: 'radio', name: 'set-theme', value, id });
    radio.checked = settings.theme === value;
    radio.addEventListener('change', async () => {
      applyTheme(value);
      await updateSettings({ theme: value });
      toast(value === 'system' ? 'Theme follows your system' : `${label} theme on`, 'info');
    });
    seg.appendChild(el('label', { class: 'segmented-option segmented-option-icon', for: id },
      radio,
      el('span', { class: 'segmented-icon', html: icon(ic, 16) }),
      el('span', { class: 'segmented-label' }, label),
    ));
  }
  appearance.body.appendChild(el('div', { class: 'settings-row' },
    el('span', { class: 'settings-label' }, el('span', {}, 'Theme')),
    seg,
  ));
  content.appendChild(appearance.p);

  // Session
  const session = panel('Session');
  const outBtn = el('button', { class: 'btn btn-ghost-danger', type: 'button' },
    el('span', { html: icon('log-out', 16) }), 'Sign out');
  outBtn.addEventListener('click', async () => {
    await signOut();
    location.hash = '#/welcome';
    location.reload();
  });
  session.body.appendChild(el('p', { class: 'muted settings-note' },
    'Signing out keeps all your words and progress on this device.'));
  session.body.appendChild(outBtn);
  content.appendChild(session.p);
}

// ------------------------------------------------------------ learning tab

function renderLearningTab(content, { profile, settings, langs, rerender }) {
  // Daily goal
  const goalInput = el('input', { class: 'input input-sm', type: 'number', id: 'set-goal', min: '1', max: '100', value: String(settings.dailyGoal) });
  const goal = panel('Daily goal', 'Drives the progress ring on the Overview. Words counted per calendar day.');
  goal.body.appendChild(fieldRow('Words per day', goalInput));
  goal.body.appendChild(saveButton('Save goal', async () => {
    const v = Math.max(1, Math.min(100, parseInt(goalInput.value, 10) || 0));
    if (!v) throw new Error('Enter a goal between 1 and 100');
    await updateSettings({ dailyGoal: v });
    toast('Daily goal saved');
    rerender();
  }));
  content.appendChild(goal.p);

  // Level targets
  const targets = panel('Level targets', 'Optional personal word-count targets per CEFR level. Without a target, level pages show counts only.');
  const targetInputs = {};
  const grid = el('div', { class: 'settings-target-grid' });
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
    const input = el('input', { class: 'input input-sm', type: 'number', min: '0', id: `target-${level}`, value: settings.levelTargets?.[level] ? String(settings.levelTargets[level]) : '' });
    targetInputs[level] = input;
    grid.appendChild(el('div', { class: 'settings-target-item' },
      el('span', { class: 'nav-level-tag' }, level),
      input,
    ));
  }
  targets.body.appendChild(grid);
  targets.body.appendChild(saveButton('Save targets', async () => {
    const next = {};
    for (const [level, input] of Object.entries(targetInputs)) {
      const v = parseInt(input.value, 10);
      if (v > 0) next[level] = v;
    }
    await updateSettings({ levelTargets: next });
    toast('Targets saved');
    rerender();
  }));
  content.appendChild(targets.p);

  // Review schedule
  const srs = panel('Review schedule', 'A simple interval schedule you can tune. Lexio does not claim it is scientifically optimal — review history is stored, so a better scheduler can be applied later.');
  const srsInputs = {};
  for (const [key, label, hint] of [
    ['again', '“Again” (days)', '0 = due again today'],
    ['hard', '“Hard” (days)', ''],
    ['good', '“Good” (days)', ''],
    ['easy', '“Easy” (days)', ''],
    ['multiplier', 'Growth multiplier', 'Interval growth per success'],
    ['maxInterval', 'Maximum interval (days)', ''],
  ]) {
    srsInputs[key] = el('input', { class: 'input input-sm', type: 'number', step: key === 'multiplier' ? '0.1' : '1', min: '0', id: `srs-${key}`, value: String(settings.srs[key] ?? '') });
    srs.body.appendChild(fieldRow(label, srsInputs[key], hint));
  }
  const srsActions = el('div', { class: 'settings-actions' });
  srsActions.appendChild(saveButton('Save schedule', async () => {
    const num = (k, min, max, fallback) => {
      const raw = parseFloat(srsInputs[k].value);
      if (Number.isNaN(raw)) return fallback;
      return Math.max(min, Math.min(max, raw));
    };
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
    rerender();
  }));
  const resetSrs = el('button', { class: 'btn btn-ghost', type: 'button' }, 'Restore defaults');
  resetSrs.addEventListener('click', () => {
    for (const [k, v] of Object.entries(SRS_DEFAULTS)) srsInputs[k].value = String(v);
  });
  srsActions.appendChild(resetSrs);
  srs.body.appendChild(srsActions);
  content.appendChild(srs.p);

  // Languages
  const langPanel = panel('Learning languages', 'Each language keeps its own alphabet, letters, and vocabulary. Switching never mixes data.');
  for (const rec of langs) {
    const cfg = getLanguage(rec.languageCode);
    const row = el('div', { class: 'settings-lang-row' },
      el('span', { class: 'lang-mark' }, cfg?.mark || '??'),
      el('div', { class: 'settings-lang-info' },
        el('p', { class: 'settings-lang-name' }, `${cfg?.name || rec.languageCode} · ${cfg?.nativeName || ''}`),
        el('p', { class: 'muted settings-lang-sub' }, `${cfg?.alphabet.length || 0} letters`),
      ),
      rec.isActive ? el('span', { class: 'chip chip-accent' }, 'Active') : null,
    );
    langPanel.body.appendChild(row);
  }
  const addBtn = el('button', { class: 'btn btn-secondary', type: 'button' },
    el('span', { html: icon('plus', 16) }), 'Add a language');
  addBtn.addEventListener('click', () => openAddLanguageModal());
  langPanel.body.appendChild(addBtn);
  content.appendChild(langPanel.p);

  // Data
  const data = panel('Your data', 'Everything lives on this device. Export creates a JSON backup.');
  const exportBtn = el('button', { class: 'btn btn-secondary', type: 'button' },
    el('span', { html: icon('download', 16) }), 'Export as JSON');
  exportBtn.addEventListener('click', async () => {
    const data_ = await exportData();
    const blob = new Blob([JSON.stringify(data_, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `lexio-export-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Export downloaded');
  });
  data.body.appendChild(exportBtn);

  const demoBtn = el('button', { class: 'btn btn-secondary', type: 'button' }, 'Load demo data');
  demoBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Load demo data?',
      message: 'Adds about eight sample German A1 words spread over the last three days, plus a little review history. Your own words are never touched.',
      confirmLabel: 'Load demo data', danger: false,
    });
    if (!ok) return;
    try {
      await seedDemoData();
      toast('Demo data loaded — see A1 under German');
      await refreshNavCounts();
    } catch (err) {
      toast(err.message || 'Could not load demo data', 'error');
    }
  });
  data.body.appendChild(demoBtn);

  const clearBtn = el('button', { class: 'btn btn-ghost-danger', type: 'button' },
    el('span', { html: icon('trash', 16) }), 'Delete everything');
  clearBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete all data?',
      message: 'Removes your account, every word, all review history, and settings on this device. This cannot be undone.',
      confirmLabel: 'Delete everything',
    });
    if (!ok) return;
    await clearAllData();
    location.hash = '#/welcome';
    location.reload();
  });
  data.body.appendChild(clearBtn);
  content.appendChild(data.p);
}
