/**
 * Shared not-found state for invalid language / level / letter routes.
 * Route parameters are always validated against the language configuration
 * (spec §13) — bad URLs land here, never in a broken page.
 */
import { el, emptyState, clear } from '../ui/dom.js';

export function renderNotFound(root, context = {}) {
  const hints = [];
  if (context.language) hints.push(`Language “${context.language}” is not set up`);
  if (context.level) hints.push(`Level “${context.level}” is not a CEFR level`);
  if (context.letter) hints.push(`Letter “${context.letter}” is not in this language’s alphabet`);

  const page = el('section', { class: 'page page-notfound' });
  page.appendChild(emptyState({
    icon: 'search',
    title: 'This page doesn’t exist',
    text: hints.length > 0
      ? `${hints.join(', and ')}. Check the address or start again from Overview.`
      : 'The address doesn’t match any page. Start again from Overview.',
    actionLabel: 'Back to Overview',
    onAction: () => { location.hash = '#/overview'; },
  }));
  clear(root).appendChild(page);
}
