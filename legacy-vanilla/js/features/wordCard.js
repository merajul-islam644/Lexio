/**
 * Word card — the workhorse of the letter pages and review lists.
 * Difficulty and status are always communicated by text + icon, never by
 * color alone (accessibility rule from the spec).
 */
import { el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { attachPopover, menuItems, closeOpenMenu } from '../ui/menu.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { updateWord, deleteWord, logActivity } from '../store/db.js';
import { openWordReview } from './reviewSession.js';

const DIFFICULTY = {
  easy: { label: 'Easy', icon: 'check-circle' },
  medium: { label: 'Medium', icon: 'target' },
  hard: { label: 'Hard', icon: 'flame' },
};

const STATUS = {
  not_learned: { label: 'Not learned', cls: 'chip-neutral' },
  learning: { label: 'Learning', cls: 'chip-accent' },
  learned: { label: 'Learned', cls: 'chip-success', icon: 'check' },
};

export function renderWordCard(word, { language, locale = 'en', onChanged = null, showMeta = false } = {}) {
  const diff = DIFFICULTY[word.difficulty] || DIFFICULTY.medium;
  const status = STATUS[word.learningStatus] || STATUS.not_learned;

  const card = el('article', { class: 'word-card', 'data-word-id': word.id });

  // Top row: word + meaning, chips on the side
  const chips = el('div', { class: 'word-card-chips' },
    el('span', { class: `chip chip-difficulty chip-${word.difficulty}`, title: `Difficulty: ${diff.label}` },
      el('span', { class: 'chip-dot', 'aria-hidden': 'true' }),
      el('span', { html: icon(diff.icon, 13) }),
      diff.label,
    ),
    word.isFrequentlyForgotten
      ? el('span', { class: 'chip chip-warning', title: 'Marked as often forgotten' },
          el('span', { html: icon('rotate-ccw', 13) }), 'Forgotten often')
      : null,
    el('span', { class: `chip ${status.cls}`, title: `Status: ${status.label}` },
      status.icon ? el('span', { html: icon(status.icon, 13) }) : null,
      status.label,
    ),
  );

  const head = el('div', { class: 'word-card-head' },
    el('div', { class: 'word-card-title' },
      el('h4', { class: 'word-card-word', lang: language?.code }, word.word),
      el('p', { class: 'word-card-meaning' }, word.meaning),
    ),
    el('div', { class: 'word-card-side' }, chips),
  );
  card.appendChild(head);

  if (word.exampleSentence) {
    const ex = el('div', { class: 'word-card-example' },
      el('p', { class: 'word-card-sentence', lang: language?.code }, `“${word.exampleSentence}”`),
      word.sentenceTranslation
        ? el('p', { class: 'word-card-translation' }, word.sentenceTranslation)
        : null,
    );
    card.appendChild(ex);
  }

  if (word.notes) {
    card.appendChild(el('p', { class: 'word-card-notes' }, word.notes));
  }

  if (showMeta) {
    card.appendChild(el('p', { class: 'word-card-meta' },
      `${language?.mark || ''} · ${word.cefrLevel} / ${word.letterKey} · added ${word.learningDate}`,
    ));
  }

  // Actions
  const actions = el('div', { class: 'word-card-actions' });

  const toggleBtn = el('button', { class: 'btn btn-secondary btn-xs', type: 'button' });
  const renderToggle = () => {
    const learned = word.learningStatus === 'learned';
    toggleBtn.replaceChildren(
      el('span', { html: icon(learned ? 'rotate-ccw' : 'check-circle', 14) }),
      learned ? 'Mark as learning' : 'Mark as learned',
    );
  };
  renderToggle();
  toggleBtn.addEventListener('click', async () => {
    const next = word.learningStatus === 'learned' ? 'learning' : 'learned';
    try {
      const { word: updated } = await updateWord(word.id, { learningStatus: next });
      word.learningStatus = next;
      if (next === 'learned') {
        await logActivity({ type: 'word_learned', wordId: word.id, detail: word.word });
        toast(`“${word.word}” marked as learned`);
      } else {
        toast(`“${word.word}” back to learning`, 'info');
      }
      renderToggle();
      refreshChips(updated);
      onChanged?.(word);
    } catch (err) {
      toast(err.message || 'Could not update the word', 'error');
    }
  });

  const editBtn = el('button', { class: 'btn btn-secondary btn-xs', type: 'button' },
    el('span', { html: icon('pencil', 14) }), 'Edit');
  editBtn.addEventListener('click', () => {
    import('./wordForm.js').then(({ openWordForm }) => {
      openWordForm({
        mode: 'edit', word, language, level: word.cefrLevel, letterKey: word.letterKey,
        onSaved: () => onChanged?.(word),
      });
    });
  });

  const moreBtn = el('button', { class: 'icon-btn icon-btn-sm', type: 'button', 'aria-label': `More actions for ${word.word}`, title: 'More', html: icon('more-h', 16) });
  attachPopover(moreBtn, () => menuItems([
    { icon: 'rotate-ccw', label: 'Review this word', onclick: () => openWordReview(word, { onDone: () => onChanged?.(word) }) },
    { separator: true },
    {
      icon: 'trash', label: 'Delete word', danger: true,
      onclick: async () => {
        const ok = await confirmDialog({
          title: 'Delete this word?',
          message: `“${word.word}” and its review history will be removed. This cannot be undone.`,
          confirmLabel: 'Delete word',
        });
        if (!ok) return;
        try {
          await deleteWord(word.id);
          toast('Word deleted', 'info');
          onChanged?.(word);
        } catch (err) {
          toast(err.message || 'Could not delete the word', 'error');
        }
      },
    },
  ]));

  actions.appendChild(toggleBtn);
  actions.appendChild(editBtn);
  actions.appendChild(moreBtn);
  card.appendChild(actions);

  function refreshChips(updated) {
    const statusNow = STATUS[updated.learningStatus] || STATUS.not_learned;
    const statusChip = chips.querySelector('.chip-success, .chip-accent, .chip-neutral');
    if (statusChip) {
      statusChip.className = `chip ${statusNow.cls}`;
      statusChip.replaceChildren(
        statusNow.icon ? el('span', { html: icon(statusNow.icon, 13) }) : null,
        statusNow.label,
      );
      statusChip.title = `Status: ${statusNow.label}`;
    }
  }

  return card;
}
