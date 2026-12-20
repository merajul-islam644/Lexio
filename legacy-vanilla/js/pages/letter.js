/**
 * Letter page — the main learning workspace. A date-based timeline:
 * one accordion section per calendar day (learner's timezone), newest
 * first, today expanded by default. Sections are derived by grouping words
 * by learningDate — no duplicate rows possible on refresh (spec data rule).
 */
import { el, clear, fmt, errorPanel, skeletonRows } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import {
  getProfile, getSettings, updateSettings, listWords, getActiveLanguage,
} from '../store/db.js';
import { getLanguage, getCefrLevel, isCefrLevel, isValidLetter } from '../data/languages.js';
import { todayInTZ, addDays, formatDateLong, formatDateMedium } from '../utils/dates.js';
import { getSupportLanguage } from '../data/languages.js';
import { openWordForm } from '../features/wordForm.js';
import { renderWordCard } from '../features/wordCard.js';
import { renderNotFound } from './notFound.js';

const INITIAL_DATES = 10;

// Visible-date windows persist across data refreshes so adding a word never
// collapses sections the learner has already opened.
const visibleWindows = {};

export async function renderLetter(root, info) {
  let lang;
  try {
    lang = getLanguage(info.params.language);
    const level = isCefrLevel(info.params.level) ? getCefrLevel(info.params.level) : null;
    const active = await getActiveLanguage();
    if (!lang || !level || !active || active.languageCode !== lang.code || !isValidLetter(lang, info.params.letter)) {
      renderNotFound(root, { language: info.params.language, level: info.params.level, letter: info.params.letter });
      return;
    }

    clear(root).appendChild(skeletonRows(4, 'date'));

    const letterKey = info.params.letter;
    const letterDisplay = lang.alphabet.find((l) => l.key === letterKey)?.display || letterKey;
    const [words, profile, settings] = await Promise.all([
      listWords({ language: lang.code, level: level.id, letter: letterKey }),
      getProfile(),
      getSettings(),
    ]);
    const today = todayInTZ(profile.timeZone);
    const locale = getSupportLanguage(profile.preferredSupportLanguage).locale;

    const page = el('section', { class: 'page page-letter' });

    // ------------------------------------------------------------ header
    const learnedCount = words.filter((w) => w.learningStatus === 'learned').length;
    const header = el('div', { class: 'letter-header' },
      el('div', { class: 'letter-header-main' },
        el('div', { class: 'letter-header-letter', 'aria-hidden': 'true' }, letterDisplay),
        el('div', {},
          el('h1', { class: 'page-title' }, `${letterKey} — ${level.id}`),
          el('p', { class: 'page-sub' }, `Words beginning with ${letterDisplay} · ${lang.name}`),
          el('div', { class: 'letter-header-stats' },
            el('span', { class: 'stat-chip' }, el('strong', {}, fmt(words.length)), ` ${words.length === 1 ? 'word' : 'words'} saved`),
            words.length > 0 ? el('span', { class: 'stat-chip' }, el('strong', {}, fmt(learnedCount)), ' learned') : null,
          ),
        ),
      ),
      el('button', { class: 'btn btn-primary', type: 'button', 'data-add-word': '' },
        el('span', { html: icon('plus', 16) }), 'Add word'),
    );
    page.appendChild(header);

    const listWrap = el('div', { class: 'date-list', 'aria-label': `Learning days for ${letterDisplay}` });
    page.appendChild(listWrap);

    clear(root).appendChild(page);

    const addWord = () => openWordForm({
      language: lang, level: level.id, letterKey,
      onSaved: async (saved) => {
        if (!saved) return;
        // Make sure today's section is open so the new word is visible.
        expanded.add(today);
        await persistExpanded();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
    header.querySelector('[data-add-word]').addEventListener('click', addWord);

    // ------------------------------------------------------------ groups
    const byDate = new Map();
    for (const w of words) {
      if (!byDate.has(w.learningDate)) byDate.set(w.learningDate, []);
      byDate.get(w.learningDate).push(w);
    }
    const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));
    if (!dates.includes(today)) dates.unshift(today); // today's section always exists

    // --------------------------------------------------- expanded state
    const expStateKey = `${lang.code}|${level.id}|${letterKey}`;
    const stored = settings.expandedDates?.[expStateKey];
    const expanded = new Set(Array.isArray(stored) ? stored : (dates.includes(today) ? [today] : []));
    async function persistExpanded() {
      const s = await getSettings();
      await updateSettings({ expandedDates: { ...s.expandedDates, [expStateKey]: [...expanded] } });
    }

    const windowKey = expStateKey;
    const visibleCount = visibleWindows[windowKey] || Math.min(INITIAL_DATES, dates.length);

    function buildList() {
      clear(listWrap);
      const showing = dates.slice(0, visibleCount);
      for (const dateStr of showing) {
        listWrap.appendChild(buildSection(dateStr, byDate.get(dateStr) || []));
      }
      const older = dates.length - showing.length;
      if (older > 0) {
        const more = el('button', { class: 'btn btn-ghost show-older', type: 'button' },
          `Show ${older} older date${older === 1 ? '' : 's'}`);
        more.addEventListener('click', () => {
          visibleWindows[windowKey] = visibleCount + 10;
          buildList();
        });
        listWrap.appendChild(more);
      }
    }

    function buildSection(dateStr, dayWords) {
      const isOpen = expanded.has(dateStr);
      const panelId = `date-panel-${dateStr}`;
      const section = el('section', { class: `date-section${isOpen ? ' date-section-open' : ''}` });

      const relative = dateStr === today ? 'Today'
        : dateStr === addDays(today, -1) ? 'Yesterday' : null;
      const countLabel = dayWords.length === 0 ? '' : `${dayWords.length} ${dayWords.length === 1 ? 'word' : 'words'}`;

      const toggle = el('button', {
        class: 'date-toggle', type: 'button',
        'aria-expanded': String(isOpen), 'aria-controls': panelId,
      },
      el('span', { class: 'date-chevron', html: icon('chevron-down', 16) }),
      el('span', { class: 'date-name' }, formatDateLong(dateStr, locale)),
      relative ? el('span', { class: `chip ${dateStr === today ? 'chip-accent' : 'chip-neutral'} chip-date` }, relative) : null,
      countLabel ? el('span', { class: 'date-count muted' }, countLabel) : null,
      );
      toggle.addEventListener('click', async () => {
        const open = section.classList.toggle('date-section-open');
        toggle.setAttribute('aria-expanded', String(open));
        if (open) expanded.add(dateStr); else expanded.delete(dateStr);
        panel.hidden = !open;
        await persistExpanded();
      });

      const head = el('div', { class: 'date-head' }, toggle);
      section.appendChild(head);

      const panel = el('div', { class: 'date-panel', id: panelId, hidden: !isOpen, role: 'region', 'aria-label': `Words from ${formatDateMedium(dateStr, locale)}` });
      const inner = el('div', { class: 'date-panel-inner' });

      if (dayWords.length === 0 && dateStr === today) {
        inner.appendChild(el('div', { class: 'date-empty' },
          el('div', { class: 'date-empty-icon', html: icon('book-open', 20) }),
          el('div', { class: 'date-empty-text' },
            el('p', { class: 'empty-state-title' }, 'Nothing logged today yet'),
            el('p', { class: 'empty-state-text' }, `This section appears every day automatically. Add your first “${letterDisplay}” word and it lands right here.`),
          ),
          el('button', { class: 'btn btn-primary btn-sm', type: 'button' },
            el('span', { html: icon('plus', 15) }), 'Add word'),
        ));
      } else {
        for (const w of dayWords) {
          inner.appendChild(renderWordCard(w, { language: lang, locale }));
        }
      }
      panel.appendChild(inner);
      section.appendChild(panel);
      return section;
    }

    buildList();

    // Wire the empty-today "Add word" button after the list exists.
    const emptyAddBtn = listWrap.querySelector('.date-empty button');
    if (emptyAddBtn) emptyAddBtn.addEventListener('click', addWord);

    // Deep link: /language/de/A1/A?w=<id> — expand that day, scroll, flash.
    const targetId = info.query?.w;
    if (targetId) {
      // Consume the link immediately so later data refreshes don't yank the
      // scroll back to the word every time.
      history.replaceState(null, '', `#/language/${lang.code}/${level.id}/${encodeURIComponent(letterKey)}`);
      const target = words.find((w) => w.id === targetId);
      if (target && !expanded.has(target.learningDate)) {
        expanded.add(target.learningDate);
        buildList();
        persistExpanded().catch(() => {});
      }
      requestAnimationFrame(() => {
        const card = root.querySelector(`[data-word-id="${CSS.escape(targetId)}"]`);
        if (card) {
          card.scrollIntoView({ block: 'center', behavior: 'smooth' });
          card.classList.add('word-card-flash');
          setTimeout(() => card.classList.remove('word-card-flash'), 2400);
        }
      });
    }
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'This page could not be loaded.', () => renderLetter(root, info)));
  }
}
