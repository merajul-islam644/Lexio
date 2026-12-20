/**
 * Notifications page — the full list behind the topbar panel. Generated
 * from real events (review reminders, streak milestones, system messages).
 */
import { el, clear, errorPanel, emptyState } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { listNotifications, markAllNotificationsRead, getProfile } from '../store/db.js';
import { getSupportLanguage } from '../data/languages.js';
import { timeAgo } from '../ui/dom.js';

const TYPE_ICON = {
  review_reminder: 'rotate-ccw',
  streak: 'flame',
  system: 'bell',
};

export async function renderNotifications(root, info) {
  try {
    const [items, profile] = await Promise.all([listNotifications(), getProfile()]);
    const locale = getSupportLanguage(profile?.preferredSupportLanguage || 'en').locale;
    const unread = items.filter((n) => !n.isRead);

    const page = el('section', { class: 'page page-notifications' });
    page.appendChild(el('div', { class: 'notifpage-header' },
      el('div', {},
        el('h1', { class: 'page-title' }, 'Notifications'),
        el('p', { class: 'page-sub' }, unread.length > 0
          ? `${unread.length} unread of ${items.length}`
          : `${items.length} total`),
      ),
      items.length > 0
        ? el('button', { class: 'btn btn-secondary', type: 'button', 'data-mark-read': '' }, 'Mark all as read')
        : null,
    ));

    const list = el('div', { class: 'notifpage-list' });
    if (items.length === 0) {
      list.appendChild(emptyState({
        icon: 'bell',
        title: 'No notifications yet',
        text: 'Review reminders and streak updates will appear here as you learn.',
      }));
    }
    for (const n of items) {
      list.appendChild(el('article', { class: `notif-card${n.isRead ? '' : ' notif-unread'}` },
        el('span', { class: 'notif-card-icon', html: icon(TYPE_ICON[n.type] || 'bell', 17) }),
        el('div', { class: 'notif-card-body' },
          el('p', { class: 'notif-card-title' }, n.title),
          el('p', { class: 'notif-card-msg muted' }, n.message),
          el('p', { class: 'notif-card-time muted' }, timeAgo(n.createdAt, locale)),
        ),
        n.isRead ? null : el('span', { class: 'notif-dot', 'aria-label': 'Unread' }),
      ));
    }
    page.appendChild(list);
    clear(root).appendChild(page);

    const btn = page.querySelector('[data-mark-read]');
    if (btn) {
      btn.addEventListener('click', async () => {
        await markAllNotificationsRead();
        renderNotifications(root, info);
      });
    }
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'Notifications could not be loaded.', () => renderNotifications(root, info)));
  }
}
