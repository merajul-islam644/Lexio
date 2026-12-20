/**
 * Global search across word, meaning, example sentence and notes — with
 * filters (language scope, level, letter, difficulty, forgotten, status,
 * date range). Results deep-link to the word's exact location (spec §9).
 */
import { el, clear, fmt, debounce, errorPanel, emptyState } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { getProfile, listWords, getActiveLanguage } from '../store/db.js';
import { getLanguage, isCefrLevel } from '../data/languages.js';
import { formatDateMedium, isValidDateStr } from '../utils/dates.js';
import { bus } from '../bus.js';
import { renderNotFound } from './notFound.js';

const state = { q: '', scope: 'active', level: '', letter: '', difficulty: '', forgotten: '', status: '', from: '', to: '' };
let unsubscribe = null;

export function destroySearch() {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
}

function buildSnippet(word, q) {
  const fields = [
    ['Word', word.word],
    ['Meaning', word.meaning],
    ['Example', word.exampleSentence],
    ['Notes', word.notes],
  ];
  const needle = q.toLowerCase();
  for (const [label, text] of fields) {
    if (!text) continue;
    const idx = text.toLowerCase().indexOf(needle);
    if (idx !== -1) {
      const start = Math.max(0, idx - 30);
      const end = Math.min(text.length, idx + q.length + 30);
      const prefix = (start > 0 ? '…' : '') + text.slice(start, idx);
      const match = text.slice(idx, idx + q.length);
      const suffix = text.slice(idx + q.length, end) + (end < text.length ? '…' : '');
      return { label, node: el('span', {}, `${label}: ${prefix}`, el('mark', {}, match), suffix) };
    }
  }
  return null;
}

function highlightMatch(text, q) {
  if (!q) return [text];
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return [text];
  return [
    text.slice(0, idx),
    el('mark', {}, text.slice(idx, idx + q.length)),
    text.slice(idx + q.length),
  ];
}

export async function renderSearch(root, info) {
  try {
    destroySearch();
    const active = await getActiveLanguage();
    const lang = active ? getLanguage(active.languageCode) : null;
    if (!lang) { renderNotFound(root); return; }
    const profile = await getProfile();

    const page = el('section', { class: 'page page-search' });
    page.appendChild(el('div', { class: 'search-header' },
      el('h1', { class: 'page-title' }, 'Search'),
      el('p', { class: 'page-sub' }, 'Across words, meanings, example sentences and notes.'),
    ));

    // Search input
    const inputWrap = el('div', { class: 'search-box' },
      el('span', { class: 'search-box-icon', html: icon('search', 18) }),
    );
    const input = el('input', {
      class: 'input search-input', type: 'search', id: 'search-q',
      placeholder: `Search your ${lang.name} vocabulary…`,
      value: state.q, 'aria-label': 'Search vocabulary', 'data-autofocus': '',
    });
    inputWrap.appendChild(input);
    page.appendChild(inputWrap);

    // Filters
    const toolbar = el('div', { class: 'panel search-toolbar' });
    const controls = el('div', { class: 'search-toolbar-fields' });
    const run = () => refreshResults();

    function selectControl(label, key, options) {
      const sel = el('select', { class: 'select select-sm', 'aria-label': label });
      for (const opt of options) sel.appendChild(el('option', { value: opt.value, selected: String(state[key]) === String(opt.value) }, opt.label));
      sel.addEventListener('change', () => { state[key] = sel.value; run(); });
      return el('label', { class: 'toolbar-field' }, el('span', { class: 'toolbar-label' }, label), sel);
    }

    controls.appendChild(selectControl('Language scope', 'scope', [
      { value: 'active', label: `This language (${lang.name})` },
      { value: 'all', label: 'All languages' },
    ]));
    controls.appendChild(selectControl('CEFR level', 'level', [
      { value: '', label: 'All levels' },
      ...['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => ({ value: l, label: l })),
    ]));
    controls.appendChild(selectControl('Letter', 'letter', [
      { value: '', label: 'All letters' },
      ...lang.alphabet.map((l) => ({ value: l.key, label: l.display })),
    ]));
    controls.appendChild(selectControl('Difficulty', 'difficulty', [
      { value: '', label: 'Any difficulty' },
      { value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' },
    ]));
    controls.appendChild(selectControl('Forgotten flag', 'forgotten', [
      { value: '', label: 'Any' },
      { value: 'yes', label: 'Forgotten often' }, { value: 'no', label: 'Not marked' },
    ]));
    controls.appendChild(selectControl('Status', 'status', [
      { value: '', label: 'Any status' },
      { value: 'not_learned', label: 'Not learned' }, { value: 'learning', label: 'Learning' }, { value: 'learned', label: 'Learned' },
    ]));

    const dateFrom = el('input', { class: 'input input-sm', type: 'date', value: state.from, 'aria-label': 'Added from' });
    dateFrom.addEventListener('change', () => { state.from = dateFrom.value; run(); });
    const dateTo = el('input', { class: 'input input-sm', type: 'date', value: state.to, 'aria-label': 'Added to' });
    dateTo.addEventListener('change', () => { state.to = dateTo.value; run(); });
    controls.appendChild(el('label', { class: 'toolbar-field' }, el('span', { class: 'toolbar-label' }, 'Added from'), dateFrom));
    controls.appendChild(el('label', { class: 'toolbar-field' }, el('span', { class: 'toolbar-label' }, 'Added to'), dateTo));

    const clearBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Reset');
    clearBtn.addEventListener('click', () => {
      Object.assign(state, { q: '', scope: 'active', level: '', letter: '', difficulty: '', forgotten: '', status: '', from: '', to: '' });
      renderSearch(root, info);
    });
    controls.appendChild(el('div', { class: 'toolbar-field toolbar-field-btn' }, clearBtn));
    toolbar.appendChild(controls);
    page.appendChild(toolbar);

    const countLine = el('p', { class: 'search-count muted', 'aria-live': 'polite' });
    const results = el('div', { class: 'search-results' });
    page.appendChild(countLine);
    page.appendChild(results);
    clear(root).appendChild(page);

    const debouncedRun = debounce(run, 250);
    input.addEventListener('input', () => { state.q = input.value; debouncedRun(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); state.q = input.value; run(); } });

    async function refreshResults() {
      const q = state.q.trim();
      const filter = {
        language: state.scope === 'active' ? lang.code : undefined,
        level: state.level || undefined,
        letter: state.letter || undefined,
        difficulty: state.difficulty || undefined,
        status: state.status || undefined,
        forgotten: state.forgotten === '' ? undefined : state.forgotten === 'yes',
        q: q || undefined,
        dateFrom: isValidDateStr(state.from) ? state.from : undefined,
        dateTo: isValidDateStr(state.to) ? state.to : undefined,
      };
      const words = await listWords(filter);

      countLine.textContent = q
        ? `${fmt(words.length)} result${words.length === 1 ? '' : 's'} for “${q}”`
        : state.level || state.letter || state.difficulty || state.forgotten || state.status || state.from || state.to
          ? `${fmt(words.length)} word${words.length === 1 ? '' : 's'} match the filters`
          : `${fmt(words.length)} word${words.length === 1 ? '' : 's'} in view`;

      clear(results);
      if (words.length === 0) {
        results.appendChild(emptyState({
          icon: 'search',
          title: q ? `Nothing matches “${q}”` : 'No words match',
          text: 'Search covers the word, its meaning, example sentences and notes. Try a shorter query or fewer filters.',
        }));
        return;
      }

      for (const w of words) {
        const wLang = getLanguage(w.languageCode);
        const snippet = q ? buildSnippet(w, q) : null;
        const row = el('a', {
          class: 'search-row',
          href: `#/language/${w.languageCode}/${w.cefrLevel}/${encodeURIComponent(w.letterKey)}?w=${encodeURIComponent(w.id)}`,
        },
        el('span', { class: 'lang-mark lang-mark-sm', title: wLang?.name }, wLang?.mark || '?'),
        el('span', { class: 'search-row-main' },
          el('span', { class: 'search-row-word', lang: w.languageCode }, ...highlightMatch(w.word, q)),
          el('span', { class: 'search-row-meaning muted' }, w.meaning),
          snippet ? el('span', { class: 'search-row-snippet' }, snippet.node) : null,
        ),
        el('span', { class: 'search-row-meta muted' },
          `${w.cefrLevel} / ${w.letterKey} · ${formatDateMedium(w.learningDate)}`),
        );
        results.appendChild(row);
      }
    }

    await run();

    // Live-refresh results when words change elsewhere — without rebuilding
    // this page (the search input keeps its value and focus).
    unsubscribe = bus.on('data', () => { refreshResults(); });
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'Search could not be loaded.', () => renderSearch(root, info)));
  }
}
