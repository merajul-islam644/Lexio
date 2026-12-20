/**
 * Overview — the personal dashboard. Every number here is computed from
 * real saved records (spec principle 4); nothing is fabricated.
 */
import { el, fmt, fmtDuration, timeAgo, emptyState, errorPanel, clear } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import {
  getProfile, getSettings, overviewStats, levelStats, listActivity,
  listWords, getActiveLanguage,
} from '../store/db.js';
import { getLanguage, getSupportLanguage, getCefrLevel } from '../data/languages.js';
import { todayInTZ, formatDateLong } from '../utils/dates.js';
import { openWordForm } from '../features/wordForm.js';
import { openWordReview } from '../features/reviewSession.js';
import { navigate } from '../router.js';
import { QUEUE_REASONS } from '../utils/srs.js';

const ENCOURAGEMENTS = [
  'A few words a day quietly add up.',
  'Today’s words are tomorrow’s easy recall.',
  'Short and steady beats long and rare.',
  'Every review makes the next one lighter.',
  'Write it once, meet it again soon.',
];

function hourInTZ(tz) {
  try {
    const s = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date());
    return parseInt(s, 10) || 0;
  } catch {
    return new Date().getHours();
  }
}

const ACTIVITY_META = {
  word_added: { icon: 'plus', text: (d) => `Added “${d}”` },
  word_updated: { icon: 'pencil', text: (d) => `Updated “${d}”` },
  word_deleted: { icon: 'trash', text: (d) => `Deleted “${d}”` },
  word_learned: { icon: 'check-circle', text: (d) => `Marked “${d}” as learned` },
  review: { icon: 'rotate-ccw', text: (d) => `Reviewed “${d}”` },
  system: { icon: 'bell', text: (d) => d },
};

export async function renderOverview(root, info) {
  try {
    const profile = await getProfile();
    const settings = await getSettings();
    const active = await getActiveLanguage();
    if (!active || !profile) return;
    const lang = getLanguage(active.languageCode);
    const today = todayInTZ(profile.timeZone);
    const locale = getSupportLanguage(profile.preferredSupportLanguage).locale;
    const stats = await overviewStats(lang.code, today);
    const byLevel = await levelStats(lang.code);
    const activity = await listActivity(8);

    const page = el('section', { class: 'page page-overview' });

    // ---------------------------------------------------------- welcome
    const hour = hourInTZ(profile.timeZone);
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const line = ENCOURAGEMENTS[Math.abs(daysSinceEpoch(today)) % ENCOURAGEMENTS.length];

    page.appendChild(el('div', { class: 'welcome-header' },
      el('div', {},
        el('p', { class: 'welcome-date' }, formatDateLong(today, locale)),
        el('h1', { class: 'welcome-title' }, `${greeting}, ${profile.displayName.split(' ')[0]}`),
        el('p', { class: 'welcome-sub' },
          el('span', { class: 'lang-mark lang-mark-sm' }, lang.mark),
          ` Learning ${lang.name} — ${line}`,
        ),
      ),
    ));

    // ----------------------------------------------------- summary cards
    const caughtUp = stats.queue.length === 0;
    const forgottenCount = stats.queue.filter((q) => q.reason === 'forgotten').length;
    const dueCount = stats.queue.filter((q) => q.reason === 'due').length;

    const cards = el('div', { class: 'summary-cards' });
    cards.appendChild(summaryCard({
      icon: 'book-open', label: 'Words saved', value: fmt(stats.totalWords),
      sub: `${fmt(stats.learnedWords)} marked as learned`,
      href: `#/language/${lang.code}/A1`,
    }));
    cards.appendChild(summaryCard({
      icon: 'rotate-ccw', label: 'To review', value: fmt(stats.queue.length),
      sub: caughtUp ? 'You’re all caught up' : `${forgottenCount} forgotten · ${dueCount} due`,
      href: '#/review',
    }));
    cards.appendChild(summaryCard({
      icon: 'flame', label: 'Learning streak', value: fmt(stats.streak),
      sub: stats.streak > 0 ? `${fmt(stats.streak)} ${stats.streak === 1 ? 'day' : 'days'} in a row` : 'Learn or review today to start one',
    }));
    cards.appendChild(summaryCard({
      icon: 'clock', label: 'Study time', value: fmtDuration(stats.studyTodaySec) || '—',
      sub: stats.studyTotalSec > 0 ? `${fmtDuration(stats.studyTotalSec)} in total` : 'Tracked while Lexio is open',
    }));
    page.appendChild(cards);

    // --------------------------------------------------------- main grid
    const grid = el('div', { class: 'overview-grid' });
    const colMain = el('div', { class: 'overview-col-main' });
    const colSide = el('div', { class: 'overview-col-side' });

    colMain.appendChild(buildTodayPanel({ lang, today, locale, stats }));
    colMain.appendChild(buildCefrPanel({ lang, byLevel, settings }));
    colMain.appendChild(buildActivityPanel(activity, locale));
    colSide.appendChild(buildQueuePanel({ stats, lang }));
    grid.appendChild(colMain);
    grid.appendChild(colSide);
    page.appendChild(grid);

    clear(root).appendChild(page);
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'The dashboard could not be loaded.', () => renderOverview(root, info)));
  }
}

function daysSinceEpoch(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function summaryCard({ icon: ic, label, value, sub, href }) {
  const body = el('div', { class: 'summary-card' },
    el('div', { class: 'summary-card-top' },
      el('span', { class: 'summary-card-icon', html: icon(ic, 18) }),
      el('span', { class: 'summary-card-label' }, label),
    ),
    el('p', { class: 'summary-card-value' }, value),
    el('p', { class: 'summary-card-sub' }, sub || ''),
  );
  return href ? el('a', { class: 'summary-card-link', href }, body) : body;
}

// ----------------------------------------------------------- today's panel

function buildTodayPanel({ lang, today, locale, stats }) {
  const panel = el('section', { class: 'panel', 'aria-labelledby': 'today-heading' });
  panel.appendChild(el('div', { class: 'panel-head' },
    el('h2', { class: 'panel-title', id: 'today-heading' }, 'Today’s learning'),
    el('span', { class: 'panel-side muted' }, formatDateLong(today, locale)),
  ));

  const pct = Math.min(100, Math.round((stats.wordsToday / Math.max(1, stats.dailyGoal)) * 100));
  const goalMet = stats.wordsToday >= stats.dailyGoal;

  const body = el('div', { class: 'panel-body' });
  if (stats.totalWords === 0) {
    body.appendChild(emptyState({
      icon: 'book-open',
      title: 'No words yet',
      text: 'Add your first word — it takes under a minute and starts today’s log.',
      actionLabel: 'Add your first word',
      onAction: () => openDefaultWordForm(lang),
    }));
    panel.appendChild(body);
    return panel;
  }

  body.appendChild(el('div', { class: 'today-progress' },
    el('div', { class: 'today-progress-text' },
      el('strong', {}, `${fmt(stats.wordsToday)} word${stats.wordsToday === 1 ? '' : 's'} added today`),
      el('span', { class: 'muted' }, goalMet ? `Daily goal of ${stats.dailyGoal} reached` : `Daily goal: ${stats.dailyGoal}`),
    ),
    el('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(stats.dailyGoal), 'aria-valuenow': String(stats.wordsToday), 'aria-label': 'Today’s goal progress' },
      el('div', { class: `progress-bar${goalMet ? ' progress-bar-success' : ''}`, style: `width:${pct}%` }),
    ),
  ));

  body.appendChild(el('div', { class: 'today-actions' },
    el('button', {
      class: 'btn btn-primary', type: 'button',
      onclick: () => continueToday(lang, today),
    }, el('span', { html: icon('arrow-right', 16) }), 'Continue today’s learning'),
    el('button', {
      class: 'btn btn-secondary', type: 'button',
      onclick: () => openDefaultWordForm(lang),
    }, el('span', { html: icon('plus', 16) }), 'Add a word'),
  ));
  panel.appendChild(body);
  return panel;
}

async function continueToday(lang, today) {
  const words = await listWords({ language: lang.code });
  const todays = words.filter((w) => w.learningDate === today);
  const target = todays[0] || words[0];
  if (!target) return;
  navigate(`/language/${lang.code}/${target.cefrLevel}/${encodeURIComponent(target.letterKey)}`);
}

async function openDefaultWordForm(lang) {
  const { getProfile } = await import('../store/db.js');
  const profile = await getProfile();
  const first = lang.alphabet[0];
  openWordForm({ language: lang, level: 'A1', letterKey: first.key });
  void profile;
}

// ------------------------------------------------------------ CEFR progress

function buildCefrPanel({ lang, byLevel, settings }) {
  const panel = el('section', { class: 'panel', 'aria-labelledby': 'cefr-heading' });
  panel.appendChild(el('div', { class: 'panel-head' },
    el('h2', { class: 'panel-title', id: 'cefr-heading' }, 'Vocabulary by level'),
    el('a', { class: 'muted panel-side', href: '#/settings/learning' }, 'Set targets'),
  ));
  const body = el('div', { class: 'panel-body' });
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
    const s = byLevel[level] || { words: 0, learned: 0 };
    const meta = getCefrLevel(level);
    const target = Number(settings.levelTargets?.[level]) || 0;
    const pct = target > 0 ? Math.min(100, Math.round((s.words / target) * 100)) : null;
    const row = el('a', { class: 'cefr-row', href: `#/language/${lang.code}/${level}` },
      el('span', { class: 'nav-level-tag' }, level),
      el('span', { class: 'cefr-row-label' }, meta?.label || level),
      el('span', { class: 'cefr-row-counts' },
        s.words > 0
          ? el('span', {}, el('strong', {}, fmt(s.words)), el('span', { class: 'muted' }, ` / ${fmt(s.learned)} learned`))
          : el('span', { class: 'muted' }, 'No words yet'),
      ),
      pct !== null
        ? el('span', { class: 'cefr-row-bar progress', title: `${s.words} of ${target} target` },
            el('span', { class: 'progress-bar', style: `width:${pct}%` }))
        : el('span', { class: 'cefr-row-noTarget muted' }, 'No target'),
    );
    body.appendChild(row);
  }
  body.appendChild(el('p', { class: 'panel-note' },
    'Personal vocabulary progress — word counts, not an official CEFR assessment.'));
  panel.appendChild(body);
  return panel;
}

// --------------------------------------------------------------- queue side

function buildQueuePanel({ stats, lang }) {
  const panel = el('section', { class: 'panel', 'aria-labelledby': 'queue-heading' });
  panel.appendChild(el('div', { class: 'panel-head' },
    el('h2', { class: 'panel-title', id: 'queue-heading' }, 'Review queue'),
    el('a', { class: 'panel-side', href: '#/review' }, 'View all'),
  ));
  const body = el('div', { class: 'panel-body panel-body-flush' });
  if (stats.queue.length === 0) {
    body.appendChild(emptyState({
      icon: 'check-circle', title: 'Nothing waiting',
      text: 'No forgotten, hard, or due words right now. Add a word or come back tomorrow.',
      small: true,
    }));
  }
  for (const { word, reason } of stats.queue.slice(0, 6)) {
    const item = el('button', { class: 'queue-item', type: 'button', title: 'Review this word now' },
      el('span', { class: 'queue-item-main' },
        el('span', { class: 'queue-item-word' }, word.word),
        el('span', { class: 'queue-item-meaning muted' }, word.meaning),
      ),
      el('span', { class: `chip chip-reason chip-reason-${reason}` }, QUEUE_REASONS[reason]),
      el('span', { class: 'queue-item-action', html: icon('rotate-ccw', 15) }),
    );
    item.addEventListener('click', () => openWordReview(word, { onDone: () => void lang }));
    body.appendChild(item);
  }
  panel.appendChild(body);
  return panel;
}

// ------------------------------------------------------------- activity log

function buildActivityPanel(activity, locale) {
  const panel = el('section', { class: 'panel', 'aria-labelledby': 'activity-heading' });
  panel.appendChild(el('div', { class: 'panel-head' },
    el('h2', { class: 'panel-title', id: 'activity-heading' }, 'Recent activity'),
  ));
  const body = el('div', { class: 'panel-body' });
  if (activity.length === 0) {
    body.appendChild(emptyState({
      icon: 'clock', title: 'No activity yet',
      text: 'Added words, edits, and reviews will show up here.', small: true,
    }));
  }
  for (const a of activity) {
    const meta = ACTIVITY_META[a.type] || ACTIVITY_META.system;
    body.appendChild(el('div', { class: 'activity-row' },
      el('span', { class: 'activity-icon', html: icon(meta.icon, 15) }),
      el('span', { class: 'activity-text' }, meta.text(a.detail)),
      el('span', { class: 'activity-time muted' }, timeAgo(a.at, locale)),
    ));
  }
  panel.appendChild(body);
  return panel;
}
