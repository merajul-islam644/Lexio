/**
 * Toast notifications. A single aria-live region announces save/update/
 * delete/review feedback (accessibility requirement in the spec).
 */
import { el } from './dom.js';
import { icon } from './icons.js';

let region = null;

function ensureRegion() {
  if (region && document.body.contains(region)) return region;
  region = el('div', { class: 'toast-region', 'aria-live': 'polite', role: 'status' });
  document.body.appendChild(region);
  return region;
}

const ICONS = { success: 'check-circle', error: 'alert-circle', info: 'bell' };

export function toast(message, type = 'success', timeout = 3200) {
  const host = ensureRegion();
  const item = el('div', { class: `toast toast-${type}` });
  item.appendChild(el('span', { class: 'toast-icon', html: icon(ICONS[type] || 'bell', 16) }));
  item.appendChild(el('span', { class: 'toast-msg' }, message));
  host.appendChild(item);
  requestAnimationFrame(() => item.classList.add('toast-in'));
  setTimeout(() => {
    item.classList.remove('toast-in');
    setTimeout(() => item.remove(), 250);
  }, timeout);
  return item;
}
