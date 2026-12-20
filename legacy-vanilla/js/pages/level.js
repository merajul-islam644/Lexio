/**
 * CEFR level landing page — header + alphabet grid for the active language.
 */
import { el, fmt, clear, errorPanel } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { getProfile, listWords, getActiveLanguage } from '../store/db.js';
import { getLanguage, getCefrLevel, isCefrLevel } from '../data/languages.js';
import { renderNotFound } from './notFound.js';
import { getSettings } from '../store/db.js';

export async function renderLevel(root, info) {
  try {
    const lang = getLanguage(info.params.language);
    const level = isCefrLevel(info.params.level) ? getCefrLevel(info.params.level) : null;
    const active = await getActiveLanguage();
    if (!lang || !level || !active || active.languageCode !== lang.code) {
      renderNotFound(root, { language: info.params.language, level: info.params.level });
      return;
    }

    const [words, profile, settings] = await Promise.all([
      listWords({ language: lang.code, level: level.id }),
      getProfile(),
      getSettings(),
    ]);

    const learnedByLetter = {};
    const countByLetter = {};
    for (const w of words) {
      countByLetter[w.letterKey] = (countByLetter[w.letterKey] || 0) + 1;
      if (w.learningStatus === 'learned') learnedByLetter[w.letterKey] = (learnedByLetter[w.letterKey] || 0) + 1;
    }
    const target = Number(settings.levelTargets?.[level.id]) || 0;
    const pct = target > 0 ? Math.min(100, Math.round((words.length / target) * 100)) : null;

    const page = el('section', { class: 'page page-level' });

    // Header
    const header = el('div', { class: 'level-header' },
      el('div', { class: 'level-header-main' },
        el('p', { class: 'level-header-context' },
          el('span', { class: 'lang-mark lang-mark-sm' }, lang.mark),
          ` ${lang.name} · personal vocabulary`,
        ),
        el('h1', { class: 'page-title' }, `${level.id} — ${level.label}`),
        el('p', { class: 'page-sub' }, level.description),
        el('div', { class: 'level-header-stats' },
          el('span', { class: 'stat-chip' }, el('strong', {}, fmt(words.length)), ' words saved'),
          el('span', { class: 'stat-chip' }, el('strong', {}, fmt(words.filter((w) => w.learningStatus === 'learned').length)), ' learned'),
          target > 0
            ? el('span', { class: 'stat-chip stat-chip-wide' },
                el('span', { class: 'progress progress-inline' }, el('span', { class: 'progress-bar', style: `width:${pct}%` })),
                `${pct}% of ${fmt(target)} target`)
            : null,
        ),
      ),
    );
    page.appendChild(header);

    // Alphabet grid
    const grid = el('div', { class: 'letter-grid', role: 'list', 'aria-label': `${lang.name} alphabet, ${level.id}` });
    for (const letter of lang.alphabet) {
      const count = countByLetter[letter.key] || 0;
      const learned = learnedByLetter[letter.key] || 0;
      const complete = count > 0 && learned === count;
      const tile = el('a', {
        class: `letter-tile${count > 0 ? ' letter-tile-has' : ''}`,
        href: `#/language/${lang.code}/${level.id}/${encodeURIComponent(letter.key)}`,
        role: 'listitem',
        'aria-label': `Letter ${letter.display} — ${count} ${count === 1 ? 'word' : 'words'}${complete ? ', all learned' : ''}`,
      },
      el('span', { class: 'letter-tile-char' }, letter.display),
      el('span', { class: `letter-tile-count${count === 0 ? ' muted' : ''}` },
        count > 0 ? `${count} ${count === 1 ? 'word' : 'words'}` : '—'),
      complete ? el('span', { class: 'letter-tile-done', title: 'All words learned', html: icon('check-circle', 15) }) : null,
      );
      grid.appendChild(tile);
    }
    page.appendChild(grid);

    if (words.length === 0) {
      page.appendChild(el('p', { class: 'level-empty-note muted' },
        `Nothing in ${level.id} yet. Pick a letter and add your first word.`));
    }

    clear(root).appendChild(page);
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'This level could not be loaded.', () => renderLevel(root, info)));
  }
}
