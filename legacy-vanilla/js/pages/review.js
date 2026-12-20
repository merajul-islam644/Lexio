/**
 * Review page — filtered queue + spaced-repetition sessions. Filters ride on
 * top of the queue rules in utils/srs.js; the queue always reflects real
 * saved data (due dates, forgotten flags, difficulty, unreviewed news).
 */
import { el, clear, fmt, errorPanel, emptyState } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import {
  getProfile, listWords, latestReviews, getActiveLanguage,
} from '../store/db.js';
import { getLanguage, isCefrLevel } from '../data/languages.js';
import { todayInTZ, formatDateMedium } from '../utils/dates.js';
import { queueReason, QUEUE_REASONS } from '../utils/srs.js';
import { startReviewSession } from '../features/reviewSession.js';
import { renderNotFound } from './notFound.js';

const REASON_ORDER = { forgotten: 0, due: 1, hard: 2, new: 3 };

// Filter state survives within the session, resets on reload.
const state = { level: '', letter: '', difficulty: '', status: '', forgotten: '', reason: '' };

function selectControl(label, value, options, onchange) {
  const sel = el('select', { class: 'select select-sm', 'aria-label': label });
  for (const opt of options) {
    sel.appendChild(el('option', { value: opt.value, selected: String(value) === String(opt.value) }, opt.label));
  }
  sel.addEventListener('change', () => onchange(sel.value));
  return el('label', { class: 'toolbar-field' }, el('span', { class: 'toolbar-label' }, label), sel);
}

function applyFilters(queue) {
  let out = queue;
  if (state.level) out = out.filter((q) => q.word.cefrLevel === state.level);
  if (state.letter) out = out.filter((q) => q.word.letterKey === state.letter);
  if (state.difficulty) out = out.filter((q) => q.word.difficulty === state.difficulty);
  if (state.status) out = out.filter((q) => q.word.learningStatus === state.status);
  if (state.forgotten) out = out.filter((q) => q.word.isFrequentlyForgotten === (state.forgotten === 'yes'));
  if (state.reason) out = out.filter((q) => q.reason === state.reason);
  return out;
}

export async function renderReview(root, info) {
  try {
    const active = await getActiveLanguage();
    const lang = active ? getLanguage(active.languageCode) : null;
    if (!lang) { renderNotFound(root, { language: info?.params?.language }); return; }
    const profile = await getProfile();
    const today = todayInTZ(profile.timeZone);
    let currentQueue = [];

    const page = el('section', { class: 'page page-review' });

    // ------------------------------------------------------------ header
    const header = el('div', { class: 'review-header' },
      el('div', {},
        el('h1', { class: 'page-title' }, 'Review'),
        el('p', { class: 'page-sub' }, `Words that need attention in ${lang.name}, ranked by why they need it.`),
      ),
      el('div', { class: 'review-header-actions' },
        el('span', { class: 'stat-chip review-count' }, ''),
        el('button', { class: 'btn btn-primary', type: 'button', 'data-start-session': '', disabled: true },
          el('span', { html: icon('rotate-ccw', 16) }),
          el('span', { class: 'review-start-count' }, 'Start session'),
        ),
      ),
    );
    const startBtn = header.querySelector('[data-start-session]');
    startBtn.addEventListener('click', () => {
      if (currentQueue.length === 0) return;
      startReviewSession(currentQueue.map((q) => q.word), { title: 'Review session' });
    });
    page.appendChild(header);

    // ------------------------------------------------------------ toolbar
    const toolbar = el('div', { class: 'panel review-toolbar' });
    const controls = el('div', { class: 'review-toolbar-fields' });
    const rerender = () => renderReview(root, info);
    const refreshList = () => run();

    controls.appendChild(selectControl('CEFR level', state.level, [
      { value: '', label: 'All levels' },
      ...['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => ({ value: l, label: l })),
    ], (v) => { state.level = v; state.letter = ''; rerender(); }));

    const letterOptions = [{ value: '', label: 'All letters' }];
    if (state.level) {
      for (const l of lang.alphabet) letterOptions.push({ value: l.key, label: l.display });
    }
    controls.appendChild(selectControl('Letter', state.letter, letterOptions, (v) => { state.letter = v; refreshList(); }));

    controls.appendChild(selectControl('Difficulty', state.difficulty, [
      { value: '', label: 'Any difficulty' },
      { value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' },
    ], (v) => { state.difficulty = v; refreshList(); }));

    controls.appendChild(selectControl('Learning status', state.status, [
      { value: '', label: 'Any status' },
      { value: 'not_learned', label: 'Not learned' }, { value: 'learning', label: 'Learning' }, { value: 'learned', label: 'Learned' },
    ], (v) => { state.status = v; refreshList(); }));

    controls.appendChild(selectControl('Forgotten flag', state.forgotten, [
      { value: '', label: 'Any' },
      { value: 'yes', label: 'Forgotten often' }, { value: 'no', label: 'Not marked' },
    ], (v) => { state.forgotten = v; refreshList(); }));

    controls.appendChild(selectControl('Queue reason', state.reason, [
      { value: '', label: 'All reasons' },
      ...Object.entries(QUEUE_REASONS).map(([k, v]) => ({ value: k, label: v })),
    ], (v) => { state.reason = v; refreshList(); }));

    toolbar.appendChild(controls);
    const side = el('div', { class: 'review-toolbar-side' });
    toolbar.appendChild(side);
    page.appendChild(toolbar);

    const listWrap = el('div', { class: 'review-list' });
    page.appendChild(listWrap);
    clear(root).appendChild(page);

    async function run() {
      const [words, latest] = await Promise.all([
        listWords({ language: lang.code }),
        latestReviews(),
      ]);
      const queue = [];
      for (const w of words) {
        const reason = queueReason(w, latest.get(w.id), today);
        if (reason) queue.push({ word: w, reason });
      }
      queue.sort((a, b) =>
        (REASON_ORDER[a.reason] - REASON_ORDER[b.reason]) ||
        b.word.learningDate.localeCompare(a.word.learningDate));

      currentQueue = applyFilters(queue);
      const hasFilters = Object.values(state).some(Boolean);
      renderExtras(hasFilters);
      renderList(currentQueue, hasFilters);
    }

    function renderExtras(hasFilters) {
      clear(side);
      const countChip = page.querySelector('.review-count');
      if (countChip) countChip.textContent = `${fmt(currentQueue.length)} in queue`;
      startBtn.disabled = currentQueue.length === 0;
      startBtn.querySelector('.review-start-count').textContent =
        `Review ${currentQueue.length} word${currentQueue.length === 1 ? '' : 's'}`;
      if (hasFilters) {
        const clearBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Clear filters');
        clearBtn.addEventListener('click', () => {
          Object.assign(state, { level: '', letter: '', difficulty: '', status: '', forgotten: '', reason: '' });
          rerender();
        });
        side.appendChild(clearBtn);
      }
    }

    function renderList(queue, hasFilters) {
      clear(listWrap);
      if (queue.length === 0) {
        listWrap.appendChild(emptyState({
          icon: hasFilters ? 'filter' : 'check-circle',
          title: hasFilters ? 'No words match these filters' : 'Nothing to review',
          text: hasFilters
            ? 'Loosen a filter or clear them all to see the full queue.'
            : 'The queue fills up as words come due, get marked hard, or sit unreviewed.',
        }));
        return;
      }

      for (const { word, reason } of queue) {
        const row = el('div', { class: 'review-row' },
          el('div', { class: 'review-row-main' },
            el('p', { class: 'review-row-word', lang: lang.code }, word.word),
            el('p', { class: 'review-row-meaning muted' }, word.meaning),
          ),
          el('div', { class: 'review-row-chips' },
            el('span', { class: `chip chip-reason chip-reason-${reason}` }, QUEUE_REASONS[reason]),
            el('span', { class: `chip chip-difficulty chip-${word.difficulty}` }, word.difficulty),
            word.isFrequentlyForgotten ? el('span', { class: 'chip chip-warning' }, 'Forgotten often') : null,
          ),
          el('div', { class: 'review-row-meta muted' },
            `${word.cefrLevel} / ${word.letterKey} · added ${formatDateMedium(word.learningDate)}`),
          el('button', { class: 'btn btn-secondary btn-sm', type: 'button', 'aria-label': `Review ${word.word}` },
            el('span', { html: icon('rotate-ccw', 15) }), 'Review'),
        );
        row.querySelector('button').addEventListener('click', () => {
          startReviewSession([word], {});
        });
        listWrap.appendChild(row);
      }
    }

    await run();
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'The review queue could not be loaded.', () => renderReview(root, info)));
  }
}
