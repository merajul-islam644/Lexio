/**
 * Tiny DOM helpers. el() never parses HTML strings with user content —
 * string children become text nodes, so escaping is structural, not
 * opt-in.
 */

export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'html') node.innerHTML = v; // static/trusted markup only
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function fmt(n, locale = 'en') {
  try {
    return new Intl.NumberFormat(locale).format(n);
  } catch {
    return String(n);
  }
}

/** Formats seconds as e.g. "2h 14m" or "45m" or "—" when zero. */
export function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return null;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${Math.max(1, m)}m`;
}

export function timeAgo(iso, locale = 'en') {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (secs < 45) return 'just now';
  if (secs < 3600) return `${Math.round(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.round(secs / 3600)}h ago`;
  if (secs < 172800) return 'yesterday';
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function emptyState({ icon = 'inbox', title, text, actionLabel, onAction, small = false } = {}) {
  const box = el('div', { class: `empty-state${small ? ' empty-state-sm' : ''}` });
  box.appendChild(el('div', { class: 'empty-state-icon', html: window.__llIcons(icon, 22) }));
  box.appendChild(el('p', { class: 'empty-state-title' }, title));
  if (text) box.appendChild(el('p', { class: 'empty-state-text' }, text));
  if (actionLabel && onAction) {
    box.appendChild(el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: onAction }, actionLabel));
  }
  return box;
}

export function skeletonRows(n = 3, variant = 'date') {
  const wrap = el('div', { class: 'skeleton-stack', role: 'status', 'aria-label': 'Loading' });
  for (let i = 0; i < n; i++) {
    wrap.appendChild(el('div', { class: `skeleton skeleton-${variant}` }));
  }
  return wrap;
}

export function errorPanel(message, onRetry) {
  const box = el('div', { class: 'error-panel', role: 'alert' });
  box.appendChild(el('div', { class: 'error-panel-icon', html: window.__llIcons('alert-circle', 20) }));
  box.appendChild(el('div', { class: 'error-panel-body' },
    el('p', { class: 'error-panel-msg' }, message || 'Something went wrong.'),
  ));
  if (onRetry) {
    box.appendChild(el('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: onRetry }, 'Try again'));
  }
  return box;
}
