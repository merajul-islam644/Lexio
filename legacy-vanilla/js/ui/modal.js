/**
 * Accessible modal + confirm dialog with focus trapping and a maintained
 * stack (a confirm can open above the word form without breaking Esc).
 */
import { el, clear } from './dom.js';
import { icon } from './icons.js';

const stack = [];

function focusables(root) {
  return [...root.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((n) => n.offsetParent !== null || n === document.activeElement);
}

function onKeydown(e) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    top.close();
    return;
  }
  if (e.key === 'Tab') {
    const items = focusables(top.root);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !top.root.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !top.root.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }
}

export function openModal({ title, content, footer = null, size = 'md', onClose = null, labelId = null } = {}) {
  if (stack.length === 0) {
    document.addEventListener('keydown', onKeydown, true);
    document.body.classList.add('modal-open');
  }
  const previouslyFocused = document.activeElement;

  const panel = el('div', { class: `modal-panel modal-${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': labelId || undefined });
  const header = el('div', { class: 'modal-header' },
    el('h2', { class: 'modal-title', id: labelId || undefined }, title || ''),
    el('button', {
      class: 'icon-btn modal-close', type: 'button',
      'aria-label': 'Close dialog', title: 'Close',
      html: icon('x', 18),
      onclick: () => controller.close(),
    }),
  );
  const body = el('div', { class: 'modal-body' });
  if (content) body.appendChild(content);
  panel.appendChild(header);
  panel.appendChild(body);
  if (footer) {
    const f = el('div', { class: 'modal-footer' });
    f.appendChild(footer);
    panel.appendChild(f);
  }

  const overlay = el('div', { class: 'modal-overlay' }, panel);
  const controller = {
    root: panel,
    body,
    closed: false,
    close() {
      if (controller.closed) return;
      controller.closed = true;
      overlay.classList.remove('modal-in');
      const idx = stack.indexOf(controller);
      if (idx !== -1) stack.splice(idx, 1);
      if (stack.length === 0) {
        document.removeEventListener('keydown', onKeydown, true);
        document.body.classList.remove('modal-open');
      }
      overlay.remove();
      if (previouslyFocused && document.body.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
      if (onClose) onClose();
    },
  };

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) controller.close();
  });

  document.body.appendChild(overlay);
  stack.push(controller);
  requestAnimationFrame(() => overlay.classList.add('modal-in'));

  // Focus the first sensible control inside the dialog.
  requestAnimationFrame(() => {
    const target = panel.querySelector('[data-autofocus]') || focusables(panel)[0];
    if (target) target.focus();
  });

  return controller;
}

/**
 * Confirmation dialog for destructive actions. Resolves true only when the
 * confirm button is used.
 */
export function confirmDialog({ title, message, confirmLabel = 'Delete', cancelLabel = 'Cancel', danger = true } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };

    const body = el('div', { class: 'confirm-body' }, el('p', {}, message));
    const footer = el('div', { class: 'modal-actions' },
      el('button', {
        class: 'btn btn-secondary', type: 'button', 'data-autofocus': '',
        onclick: () => { done(false); ctrl.close(); },
      }, cancelLabel),
      el('button', {
        class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button',
        onclick: () => { done(true); ctrl.close(); },
      }, confirmLabel),
    );

    const ctrl = openModal({
      title,
      content: body,
      footer,
      size: 'sm',
      onClose: () => done(false),
    });
    // Keep focus on the least destructive choice.
    requestAnimationFrame(() => {
      const cancel = footer.querySelector('button');
      if (cancel) cancel.focus();
    });
  });
}

/** Full-screen takeover used by the review session. */
export function openFullscreenLayer(content) {
  const layer = el('div', { class: 'fullscreen-layer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Review session' });
  const previouslyFocused = document.activeElement;
  layer.appendChild(content);
  document.body.classList.add('modal-open');
  document.body.appendChild(layer);
  requestAnimationFrame(() => layer.classList.add('layer-in'));
  const close = () => {
    layer.classList.remove('layer-in');
    setTimeout(() => {
      layer.remove();
      if (!document.querySelector('.fullscreen-layer, .modal-overlay')) {
        document.body.classList.remove('modal-open');
      }
      if (previouslyFocused && document.body.contains(previouslyFocused)) previouslyFocused.focus();
    }, 200);
  };
  return { close, layer };
}

export { clear };
