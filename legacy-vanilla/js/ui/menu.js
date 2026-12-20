/**
 * Anchored popover menus (dropdowns, context menus). One popover open at a
 * time; closes on outside mousedown, Escape, scroll-away or re-click.
 */
import { el } from './dom.js';
import { icon } from './icons.js';

let current = null;

export function closeOpenMenu() {
  if (current) current.close();
}

function openPopover(button, build, { align = 'end', width = null, panelClass = '' } = {}) {
  const pop = el('div', { class: `popover ${panelClass}`.trim(), role: 'dialog' });
  const close = () => {
    if (!current || current.el !== pop) return;
    current = null;
    pop.remove();
    cleanup();
    button.setAttribute('aria-expanded', 'false');
  };

  const position = () => {
    const rect = button.getBoundingClientRect();
    const popH = pop.offsetHeight;
    const popW = pop.offsetWidth || 220;
    let left = align === 'end' ? rect.right - popW : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - popW - 8));
    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 8) {
      const above = rect.top - popH - 8;
      top = above >= 8 ? above : Math.max(8, window.innerHeight - popH - 8);
    }
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  };

  document.body.appendChild(pop);
  // Register as the open popover BEFORE applying content — sync builders
  // apply immediately, and apply() refuses to touch unregistered popovers.
  button.setAttribute('aria-expanded', 'true');
  current = { el: pop, close, button };

  const apply = (content) => {
    // The popover may have been closed (or replaced) while content resolved.
    if (!current || current.el !== pop || !content) return;
    pop.appendChild(content);
    if (width) pop.style.minWidth = `${width}px`;
    position();
    const firstItem = pop.querySelector('button, a, [tabindex]');
    if (firstItem) firstItem.focus();
  };

  const content = build ? build(close, pop) : null;
  if (content instanceof Node) {
    apply(content);
  } else if (content && typeof content.then === 'function') {
    // Builders may return a promise (they load data) — apply when ready.
    content.then(apply).catch((err) => { console.error('[menu] build failed', err); close(); });
  }

  const onDocDown = (e) => {
    if (!pop.contains(e.target) && e.target !== button && !button.contains(e.target)) close();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  };
  // Follow page scrolls (including the one focusing the first item) so the
  // menu stays anchored, instead of snapping shut.
  const onScroll = () => {
    if (current && current.el === pop) position();
  };
  const cleanup = () => {
    document.removeEventListener('mousedown', onDocDown, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
    window.removeEventListener('scroll', onScroll, true);
  };
  document.addEventListener('mousedown', onDocDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', close);
  window.addEventListener('scroll', onScroll, true);

  return current;
}

/** Wires a button to toggle a popover whose content is rebuilt each open. */
export function attachPopover(button, build, opts = {}) {
  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (current && current.button === button) { closeOpenMenu(); return; }
    closeOpenMenu();
    openPopover(button, build, opts);
  });
}

/** Builds a role="menu" list from item descriptors. */
export function menuItems(items, { header = null } = {}) {
  const wrap = el('div', { class: 'menu' });
  if (header) wrap.appendChild(el('div', { class: 'menu-header' }, header));
  const list = el('div', { role: 'menu' });
  for (const item of items) {
    if (!item) continue;
    if (item.separator) {
      list.appendChild(el('div', { class: 'menu-separator', role: 'separator' }));
      continue;
    }
    const btn = el('button', {
      class: `menu-item${item.danger ? ' menu-item-danger' : ''}`,
      type: 'button', role: 'menuitem', tabindex: '-1',
    });
    if (item.icon) btn.appendChild(el('span', { class: 'menu-item-icon', html: icon(item.icon, 16) }));
    const labelWrap = el('span', { class: 'menu-item-body' });
    labelWrap.appendChild(el('span', { class: 'menu-item-label' }, item.label));
    if (item.desc) labelWrap.appendChild(el('span', { class: 'menu-item-desc' }, item.desc));
    btn.appendChild(labelWrap);
    if (item.checked) btn.appendChild(el('span', { class: 'menu-item-check', html: icon('check', 15) }));
    btn.addEventListener('click', () => { closeOpenMenu(); item.onclick?.(); });
    list.appendChild(btn);
  }
  wrap.appendChild(list);
  return wrap;
}
