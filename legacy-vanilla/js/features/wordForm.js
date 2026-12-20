/**
 * Add / Edit word dialog. Quick to complete, keyboard friendly, honest about
 * where the word will be filed. Editing never changes a word's learning date.
 */
import { el, debounce } from '../ui/dom.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import {
  createWord, updateWord, deleteWord, findDuplicate,
} from '../store/db.js';
import { getAlphabet, getCefrLevel, getSupportLanguage } from '../data/languages.js';
import { getProfile, getSettings } from '../store/db.js';
import { todayInTZ, formatDateLong, formatDateMedium } from '../utils/dates.js';

/**
 * @param {object} opts
 * @param {'create'|'edit'} opts.mode
 * @param {object|null} opts.word  existing record in edit mode
 * @param {object} opts.language   language config from the catalog
 * @param {string} opts.level      CEFR id
 * @param {string} opts.letterKey  preselected letter
 * @param {(saved: object) => void} [opts.onSaved]
 */
export function openWordForm({ mode = 'create', word = null, language, level, letterKey, onSaved } = {}) {
  const isEdit = mode === 'edit' && word;
  const profileP = getProfile();
  const settingsP = getSettings();

  const form = el('form', { class: 'word-form', id: 'll-word-form', novalidate: true });
  const grid = el('div', { class: 'form-grid' });
  form.appendChild(grid);

  // ---- field builders -----------------------------------------------------
  const badge = (text, tone = 'target') => el('span', { class: `field-badge field-badge-${tone}` }, text);

  function field({ label, required = false, badgeNode = null, id, span2 = false, children }) {
    const f = el('div', { class: `field${span2 ? ' field-span2' : ''}` });
    const labelRow = el('label', { class: 'field-label', for: id },
      el('span', {}, label),
      required ? el('span', { class: 'field-req', 'aria-hidden': 'true' }, '*') : null,
      badgeNode ? el('span', { class: 'field-badge-slot' }, badgeNode) : null,
    );
    f.appendChild(labelRow);
    for (const c of children) f.appendChild(c);
    return f;
  }

  function errorSlot() {
    return el('p', { class: 'field-error', hidden: true, role: 'alert' });
  }

  // Word
  const wordInput = el('input', {
    class: 'input', type: 'text', id: 'wf-word', name: 'word',
    value: isEdit ? word.word : '', required: true, 'data-autofocus': '',
    autocomplete: 'off', spellcheck: 'false',
    placeholder: isEdit ? '' : 'e.g. der Apfel',
  });
  const wordError = errorSlot();
  const dupWarning = el('p', { class: 'field-warning', hidden: true });
  grid.appendChild(field({
    label: 'Word', required: true, id: 'wf-word', span2: true, badgeNode: badge(language.name),
    children: [wordInput, wordError, dupWarning],
  }));

  // Letter
  const letterSelect = el('select', { class: 'select', id: 'wf-letter', name: 'letter' });
  for (const l of getAlphabet(language)) {
    letterSelect.appendChild(el('option', { value: l.key, selected: isEdit ? word.letterKey === l.key : l.key === letterKey }, l.display));
  }
  grid.appendChild(field({ label: 'Letter', id: 'wf-letter', children: [letterSelect] }));

  // Level — changeable, but always via this explicit control (never silently)
  const levelSelect = el('select', { class: 'select', id: 'wf-level', name: 'level' });
  for (const lv of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
    levelSelect.appendChild(el('option', { value: lv, selected: (isEdit ? word.cefrLevel : level) === lv }, lv));
  }
  grid.appendChild(field({ label: 'CEFR level', id: 'wf-level', children: [levelSelect] }));

  // Meaning — filled in async once the profile (support language) is known.
  const meaningInput = el('textarea', {
    class: 'input textarea', id: 'wf-meaning', name: 'meaning', rows: '2', required: true,
    placeholder: 'e.g. apple / আপেল',
  });
  const meaningError = errorSlot();
  const meaningField = field({
    label: 'Meaning', required: true, id: 'wf-meaning', span2: true, badgeNode: badge('…', 'support'),
    children: [meaningInput, meaningError],
  });
  grid.appendChild(meaningField);
  profileP.then((p) => {
    const sup = getSupportLanguage(p?.preferredSupportLanguage || 'en');
    const slot = meaningField.querySelector('.field-badge-slot');
    if (slot) slot.replaceChildren(badge(`in ${sup.name}`, 'support'));
    meaningInput.placeholder = p?.preferredSupportLanguage === 'bn' ? 'e.g. apple / আপেল' : `Meaning in ${sup.name}`;
  });

  // Example sentence (target language)
  const exampleInput = el('textarea', { class: 'input textarea', id: 'wf-example', name: 'example', rows: '2', placeholder: `Sentence in ${language.name}` });
  grid.appendChild(field({
    label: 'Example sentence', id: 'wf-example', span2: true, badgeNode: badge(language.name),
    children: [exampleInput],
  }));

  // Sentence translation (support language)
  const translationInput = el('textarea', { class: 'input textarea', id: 'wf-translation', name: 'translation', rows: '2', placeholder: 'Meaning of the sentence' });
  const translationField = field({
    label: 'Sentence translation', id: 'wf-translation', span2: true, badgeNode: badge('…', 'support'),
    children: [translationInput],
  });
  grid.appendChild(translationField);
  profileP.then((p) => {
    const sup = getSupportLanguage(p?.preferredSupportLanguage || 'en');
    const slot = translationField.querySelector('.field-badge-slot');
    if (slot) slot.replaceChildren(badge(`in ${sup.name}`, 'support'));
  });

  // Difficulty — segmented radios (native radios keep arrow-key semantics)
  const currentDifficulty = isEdit ? word.difficulty : 'medium';
  const difficultyWrap = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Difficulty' });
  for (const [value, label, hint] of [
    ['easy', 'Easy', 'Comfortable with it'],
    ['medium', 'Medium', 'Needs some practice'],
    ['hard', 'Hard', 'Struggle to remember'],
  ]) {
    const id = `wf-diff-${value}`;
    const radio = el('input', { class: 'segmented-input', type: 'radio', name: 'difficulty', value, id });
    radio.checked = currentDifficulty === value;
    difficultyWrap.appendChild(el('label', { class: 'segmented-option', for: id },
      radio,
      el('span', { class: 'segmented-label' }, label),
      el('span', { class: 'segmented-hint' }, hint),
    ));
  }
  grid.appendChild(el('div', { class: 'field field-span2' },
    el('span', { class: 'field-label' }, 'Difficulty'),
    difficultyWrap,
  ));

  // Frequently forgotten + status side by side
  const forgottenCheckbox = el('input', { class: 'checkbox-input', type: 'checkbox', id: 'wf-forgotten' });
  forgottenCheckbox.checked = isEdit ? word.isFrequentlyForgotten : false;
  grid.appendChild(el('div', { class: 'field' },
    el('span', { class: 'field-label' }, 'Revision'),
    el('label', { class: 'checkbox-row', for: 'wf-forgotten' },
      forgottenCheckbox,
      el('span', { class: 'checkbox-text' }, 'I often forget this word'),
    ),
  ));

  const statusSelect = el('select', { class: 'select', id: 'wf-status', name: 'status' });
  for (const [value, label] of [
    ['not_learned', 'Not learned'],
    ['learning', 'Learning'],
    ['learned', 'Learned'],
  ]) {
    statusSelect.appendChild(el('option', { value, selected: (isEdit ? word.learningStatus : 'not_learned') === value }, label));
  }
  grid.appendChild(field({ label: 'Learning status', id: 'wf-status', children: [statusSelect] }));

  // Notes
  const notesInput = el('textarea', { class: 'input textarea', id: 'wf-notes', name: 'notes', rows: '2', placeholder: 'Pronunciation hint, grammar note…' });
  grid.appendChild(field({ label: 'Notes', id: 'wf-notes', span2: true, children: [notesInput] }));

  // Meta: where the word will be filed
  const meta = el('div', { class: 'form-meta' });
  form.appendChild(meta);
  Promise.all([profileP, settingsP]).then(([p]) => {
    const tz = p?.timeZone;
    if (isEdit) {
      meta.appendChild(el('span', { class: 'meta-chip' },
        `Learning date ${formatDateMedium(word.learningDate, localeOf(p))} — editing never moves a word to another day`));
    } else {
      meta.appendChild(el('span', { class: 'meta-chip meta-chip-accent' },
        `Will be filed under today — ${formatDateLong(todayInTZ(tz), localeOf(p))}`));
    }
  });
  function localeOf(p) {
    return { en: 'en', bn: 'bn', hi: 'hi', es: 'es', ar: 'ar' }[p?.preferredSupportLanguage] || 'en';
  }

  // ---- duplicate hint -----------------------------------------------------
  const checkDuplicate = debounce(() => {
    const text = wordInput.value.trim();
    if (!text) { dupWarning.hidden = true; return; }
    findDuplicate({
      languageCode: language.code,
      cefrLevel: levelSelect.value,
      letterKey: letterSelect.value,
      word: text,
      excludeId: isEdit ? word.id : undefined,
    }).then((dup) => {
      if (dup) {
        dupWarning.textContent = `“${dup.word}” is already saved under ${dup.cefrLevel} / ${dup.letterKey}. You can still save this one.`;
        dupWarning.hidden = false;
      } else {
        dupWarning.hidden = true;
      }
    }).catch(() => { dupWarning.hidden = true; });
  }, 350);
  wordInput.addEventListener('input', checkDuplicate);
  letterSelect.addEventListener('change', checkDuplicate);
  levelSelect.addEventListener('change', checkDuplicate);

  // ---- validation + submit ------------------------------------------------
  function setInvalid(input, slot, message) {
    input.setAttribute('aria-invalid', 'true');
    input.closest('.field').classList.add('field-invalid');
    slot.textContent = message;
    slot.hidden = false;
  }
  function clearInvalid(input, slot) {
    input.removeAttribute('aria-invalid');
    input.closest('.field').classList.remove('field-invalid');
    slot.hidden = true;
  }
  wordInput.addEventListener('input', () => clearInvalid(wordInput, wordError));
  meaningInput.addEventListener('input', () => clearInvalid(meaningInput, meaningError));

  // The footer sits outside the <form> in the modal chrome — associate the
  // submit button with the form explicitly, or clicking it would do nothing.
  const saveBtn = el('button', { class: 'btn btn-primary', type: 'submit', form: 'll-word-form' }, isEdit ? 'Save changes' : 'Save word');
  const cancelBtn = el('button', { class: 'btn btn-secondary', type: 'button' }, 'Cancel');
  const footer = el('div', { class: 'modal-actions' });
  if (isEdit) {
    const deleteBtn = el('button', { class: 'btn btn-ghost-danger', type: 'button' }, 'Delete word');
    deleteBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Delete this word?',
        message: `“${word.word}” and its review history will be removed. This cannot be undone.`,
        confirmLabel: 'Delete word',
      });
      if (!ok) return;
      try {
        await deleteWord(word.id);
        toast('Word deleted', 'info');
        ctrl.close();
        onSaved?.(null);
      } catch (err) {
        toast(err.message || 'Could not delete the word', 'error');
      }
    });
    footer.appendChild(deleteBtn);
  }
  const spacer = el('span', { class: 'modal-actions-spacer' });
  footer.appendChild(spacer);
  footer.appendChild(cancelBtn);
  footer.appendChild(saveBtn);
  cancelBtn.addEventListener('click', () => ctrl.close());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let valid = true;
    if (!wordInput.value.trim()) { setInvalid(wordInput, wordError, 'Enter the word exactly as it is written.'); valid = false; }
    if (!meaningInput.value.trim()) { setInvalid(meaningInput, meaningError, 'Add a meaning so future-you remembers why this word mattered.'); valid = false; }
    if (!valid) {
      form.querySelector('[aria-invalid]')?.focus();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = isEdit ? 'Saving…' : 'Saving…';
    const payload = {
      word: wordInput.value,
      meaning: meaningInput.value,
      exampleSentence: exampleInput.value,
      sentenceTranslation: translationInput.value,
      difficulty: form.querySelector('input[name="difficulty"]:checked')?.value || 'medium',
      isFrequentlyForgotten: forgottenCheckbox.checked,
      learningStatus: statusSelect.value,
      notes: notesInput.value,
    };
    try {
      if (isEdit) {
        const { word: saved } = await updateWord(word.id, {
          ...payload,
          cefrLevel: levelSelect.value,
          letterKey: letterSelect.value,
        });
        toast('Changes saved');
        ctrl.close();
        onSaved?.(saved);
      } else {
        const saved = await createWord({
          ...payload,
          languageCode: language.code,
          cefrLevel: levelSelect.value,
          letterKey: letterSelect.value,
        });
        toast('Word saved to today');
        ctrl.close();
        onSaved?.(saved);
      }
    } catch (err) {
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? 'Save changes' : 'Save word';
      toast(err.message || 'Could not save — your entries are kept', 'error');
    }
  });

  const ctrl = openModal({
    title: isEdit ? `Edit “${word.word}”` : 'Add a word',
    content: form,
    footer,
    size: 'lg',
  });
  return ctrl;
}
