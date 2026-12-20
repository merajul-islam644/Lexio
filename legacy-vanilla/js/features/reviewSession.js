/**
 * Review session — a focused, full-screen recall flow: see the word, reveal
 * the meaning, rate recall (Again / Hard / Good / Easy). Ratings persist to
 * review history and move the next-review date via the configured schedule.
 */
import { el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openFullscreenLayer } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { createReview } from '../store/db.js';
import { getLanguage } from '../data/languages.js';

const RATINGS = [
  { key: 'again', label: 'Again', hint: '1', cls: 'rate-again', desc: 'Didn’t remember' },
  { key: 'hard', label: 'Hard', hint: '2', cls: 'rate-hard', desc: 'Recalled with effort' },
  { key: 'good', label: 'Good', hint: '3', cls: 'rate-good', desc: 'Recalled correctly' },
  { key: 'easy', label: 'Easy', hint: '4', cls: 'rate-easy', desc: 'Instant recall' },
];

export function startReviewSession(words, { title = 'Review session', onComplete = null } = {}) {
  const list = words.filter(Boolean);
  if (list.length === 0) return null;

  let idx = 0;
  const counts = { again: 0, hard: 0, good: 0, easy: 0 };
  let busy = false;

  const content = el('div', { class: 'session' });
  const { close, layer } = openFullscreenLayer(content);

  function cleanup() {
    document.removeEventListener('keydown', onKey, true);
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      cleanup();
      close();
      return;
    }
    const card = content.querySelector('.session-card');
    if (!card) return;
    if (e.key === ' ' && !card.classList.contains('revealed')) {
      e.preventDefault();
      reveal();
      return;
    }
    if (!card.classList.contains('revealed')) return;
    const rating = RATINGS.find((r) => r.hint === e.key);
    if (rating) {
      e.preventDefault();
      rate(rating.key);
    }
  }
  document.addEventListener('keydown', onKey, true);

  function header() {
    return el('div', { class: 'session-head' },
      el('div', { class: 'session-title' },
        el('span', { class: 'session-title-icon', html: icon('rotate-ccw', 18) }),
        el('h2', {}, title),
      ),
      el('div', { class: 'session-progress' },
        el('span', { class: 'session-count' }, `${Math.min(idx + 1, list.length)} / ${list.length}`),
        el('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(list.length), 'aria-valuenow': String(idx), 'aria-label': 'Session progress' },
          el('div', { class: 'progress-bar', style: `width:${(idx / list.length) * 100}%` }),
        ),
      ),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'End session', title: 'End session (Esc)', html: icon('x', 18), onclick: () => { cleanup(); close(); } }),
    );
  }

  function renderSummary() {
    cleanup();
    const total = list.length;
    const remembered = counts.good + counts.easy + counts.hard;
    const rows = RATINGS.map((r) => el('div', { class: 'session-summary-row' },
      el('span', { class: `session-summary-label rate-dot-${r.key}` }, r.label),
      el('strong', {}, String(counts[r.key])),
    ));
    const panel = el('div', { class: 'session-summary' },
      el('div', { class: 'session-summary-icon', html: icon(remembered > 0 ? 'trophy' : 'rotate-ccw', 26) }),
      el('h2', {}, total === 1 ? 'Review done' : `${remembered} of ${total} recalled`),
      el('p', { class: 'muted' }, counts.again > 0
        ? 'Words rated “Again” stay in the queue — they will resurface soon.'
        : 'All reviewed words are scheduled for their next round.'),
      el('div', { class: 'session-summary-grid' }, rows),
      el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { close(); onComplete?.(counts); } }, 'Done'),
    );
    content.replaceChildren(el('div', { class: 'session-inner session-inner-narrow' }, panel));
  }

  async function rate(rating) {
    if (busy) return;
    busy = true;
    const word = list[idx];
    try {
      await createReview({ wordId: word.id, rating });
      counts[rating] += 1;
      idx += 1;
      if (idx >= list.length) renderSummary();
      else renderCard();
    } catch (err) {
      toast(err.message || 'Could not save the review', 'error');
    } finally {
      busy = false;
    }
  }

  function reveal() {
    const card = content.querySelector('.session-card');
    if (!card || card.classList.contains('revealed')) return;
    card.classList.add('revealed');
    card.querySelector('.session-reveal-zone')?.remove();
    card.querySelector('.session-rating-zone')?.classList.remove('hidden');
    card.querySelector('.session-meaning')?.classList.remove('hidden');
    card.querySelector('.session-rating-zone button')?.focus();
  }

  function renderCard() {
    const word = list[idx];
    const lang = getLanguage(word.languageCode);
    const card = el('div', { class: 'session-card' });

    card.appendChild(el('div', { class: 'session-card-meta' },
      el('span', { class: 'chip chip-neutral' }, `${lang?.mark || ''} · ${word.cefrLevel} / ${word.letterKey}`),
      word.isFrequentlyForgotten ? el('span', { class: 'chip chip-warning' }, 'Forgotten often') : null,
      el('span', { class: 'chip chip-difficulty chip-' + word.difficulty }, word.difficulty),
    ));

    card.appendChild(el('p', { class: 'session-word', lang: word.languageCode }, word.word));
    card.appendChild(el('p', { class: 'session-hint' }, 'Recall the meaning, then reveal it.'));

    const meaningZone = el('div', { class: 'session-meaning hidden', 'aria-live': 'polite' },
      el('p', { class: 'session-meaning-text' }, word.meaning),
      word.exampleSentence
        ? el('div', { class: 'session-example' },
            el('p', { class: 'session-sentence', lang: word.languageCode }, `“${word.exampleSentence}”`),
            word.sentenceTranslation ? el('p', { class: 'session-translation' }, word.sentenceTranslation) : null,
          )
        : null,
      word.notes ? el('p', { class: 'session-notes' }, word.notes) : null,
    );
    card.appendChild(meaningZone);

    const revealZone = el('div', { class: 'session-reveal-zone' },
      el('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: reveal },
        el('span', { html: icon('eye', 18) }), 'Reveal meaning', el('kbd', {}, 'Space')),
    );
    card.appendChild(revealZone);

    const ratingZone = el('div', { class: 'session-rating-zone hidden' });
    ratingZone.appendChild(el('p', { class: 'session-rate-label' }, 'How well did you recall it?'));
    const row = el('div', { class: 'session-rating-row' });
    for (const r of RATINGS) {
      row.appendChild(el('button', {
        class: `rate-btn ${r.cls}`, type: 'button',
        onclick: () => rate(r.key),
      },
      el('span', { class: 'rate-btn-label' }, r.label),
      el('span', { class: 'rate-btn-desc' }, r.desc),
      el('kbd', {}, r.hint),
      ));
    }
    ratingZone.appendChild(row);
    card.appendChild(ratingZone);

    content.replaceChildren(el('div', { class: 'session-inner' }, header(), card));
  }

  renderCard();
  return { close };
}

/** Single-word quick review from word cards and the Overview queue. */
export function openWordReview(word, { onDone = null } = {}) {
  return startReviewSession([word], { title: 'Quick review', onComplete: onDone });
}
