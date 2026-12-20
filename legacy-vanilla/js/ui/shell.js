/**
 * Application shell: sidebar (CEFR levels + alphabet submenus), topbar
 * (breadcrumbs, language switcher, notifications, theme, profile), mobile
 * drawer + bottom navigation. The shell owns chrome state only — page
 * content is rendered into #main by the router.
 */
import { el, clear, fmt } from './dom.js';
import { icon } from './icons.js';
import { attachPopover, menuItems, closeOpenMenu } from './menu.js';
import { toast } from './toast.js';
import { openModal } from './modal.js';
import {
  getProfile, getSettings, updateSettings, listLanguages, getActiveLanguage,
  addLanguage, setActiveLanguage, listWords, listNotifications,
  markAllNotificationsRead, signOut, unreadCount,
} from '../store/db.js';
import { CEFR_LEVELS, LANGUAGE_CATALOG, getLanguage, getCefrLevel } from '../data/languages.js';
import { todayInTZ, formatDateLong } from '../utils/dates.js';
import { timeAgo } from './dom.js';
import { bus } from '../bus.js';
import { getAdapter } from '../store/storage.js';

let refs = null;
let themePref = 'system';
const mediaDark = window.matchMedia?.('(prefers-color-scheme: dark)');

// ------------------------------------------------------------------- theme

export function resolveTheme(pref = themePref) {
  if (pref === 'system') return mediaDark?.matches ? 'dark' : 'light';
  return pref;
}

export function applyTheme(pref) {
  themePref = pref;
  document.documentElement.dataset.theme = resolveTheme(pref);
  updateThemeButtonIcon();
}

export async function initTheme() {
  const settings = await getSettings();
  applyTheme(settings.theme);
  mediaDark?.addEventListener('change', () => {
    if (themePref === 'system') applyTheme('system');
  });
}

async function setThemePref(pref) {
  applyTheme(pref);
  await updateSettings({ theme: pref });
  toast(pref === 'system' ? 'Theme follows your system' : `${pref === 'dark' ? 'Dark' : 'Light'} theme on`, 'info');
}

function updateThemeButtonIcon() {
  if (!refs?.themeBtn) return;
  const resolved = resolveTheme();
  const ic = themePref === 'system' ? 'monitor' : resolved === 'dark' ? 'moon' : 'sun';
  refs.themeBtn.innerHTML = icon(ic, 18);
  refs.themeBtn.title = `Theme: ${themePref}`;
  refs.themeBtn.setAttribute('aria-label', `Theme: ${themePref}. Change theme`);
}

// ------------------------------------------------------------------- mount

export function mountShell() {
  const app = el('div', { class: 'app' });

  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Primary navigation' });
  const overlay = el('div', { class: 'drawer-overlay', hidden: true });

  const topbar = el('header', { class: 'topbar' });
  const main = el('main', { class: 'main-content', id: 'main', tabindex: '-1' });
  const bottomNav = el('nav', { class: 'bottom-nav', 'aria-label': 'Quick navigation' });

  const mainWrap = el('div', { class: 'app-main' }, topbar, main, bottomNav);
  app.appendChild(sidebar);
  app.appendChild(overlay);
  app.appendChild(mainWrap);

  refs = { app, sidebar, overlay, topbar, main, bottomNav, crumbs: null };

  buildSidebarStatic(sidebar);
  buildTopbar(topbar);
  buildBottomNav(bottomNav);

  overlay.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });

  // Keep topbar language + badge state in sync with language switches.
  bus.on('language-changed', () => {
    refreshLanguageButton();
    updateNotifBadge();
  });

  document.getElementById('app').replaceChildren(app);
  refreshNavCounts();
  updateNotifBadge();
  return { main };
}

export function getMain() {
  return refs?.main || null;
}

function closeDrawer() {
  refs?.sidebar.classList.remove('drawer-open');
  if (refs?.overlay) refs.overlay.hidden = true;
}

function openDrawer() {
  refs?.sidebar.classList.add('drawer-open');
  if (refs?.overlay) refs.overlay.hidden = false;
}

// ----------------------------------------------------------------- sidebar

function buildSidebarStatic(sidebar) {
  clear(sidebar);
  const profileP = getProfile();

  sidebar.appendChild(el('div', { class: 'sidebar-brand' },
    el('a', { class: 'brand', href: '#/overview', 'aria-label': 'Lexio — Overview' },
      el('span', { class: 'brand-mark', html: icon('book-open', 18) }),
      el('span', { class: 'brand-name' }, 'Lexio'),
    ),
    el('button', { class: 'icon-btn sidebar-close', type: 'button', 'aria-label': 'Close navigation', html: icon('x', 18), onclick: closeDrawer }),
  ));

  const nav = el('nav', { class: 'sidebar-nav', 'aria-label': 'Levels and letters' });
  nav.appendChild(el('a', { class: 'nav-row', 'data-nav': 'overview', href: '#/overview' },
    el('span', { class: 'nav-icon', html: icon('home', 17) }),
    el('span', { class: 'nav-row-label' }, 'Overview'),
  ));
  nav.appendChild(el('div', { class: 'nav-section-label' }, 'CEFR levels'));

  const levelsWrap = el('div', { class: 'nav-levels', id: 'nav-levels' });
  for (const level of CEFR_LEVELS) levelsWrap.appendChild(buildLevelGroup(level));
  nav.appendChild(levelsWrap);
  sidebar.appendChild(nav);

  const foot = el('div', { class: 'sidebar-foot' });
  foot.appendChild(el('a', { class: 'nav-row nav-row-subtle', href: '#/review' },
    el('span', { class: 'nav-icon', html: icon('rotate-ccw', 17) }),
    el('span', { class: 'nav-row-label' }, 'Review queue'),
  ));
  if (!getAdapter().persistent) {
    foot.appendChild(el('p', { class: 'storage-warning', role: 'note' },
      'Private browsing blocks saving — data will not persist.'));
  }
  sidebar.appendChild(foot);

  profileP.then((p) => {
    if (p && refs?.sidebar === sidebar) {
      foot.insertBefore(el('p', { class: 'sidebar-date', title: 'Today' },
        formatDateLong(todayInTZ(p.timeZone), localeForProfile(p))), foot.firstChild);
    }
  });
}

function localeForProfile(profile) {
  return { en: 'en', bn: 'bn', hi: 'hi', es: 'es', ar: 'ar' }[profile.preferredSupportLanguage] || 'en';
}

function buildLevelGroup(level) {
  const group = el('div', { class: 'nav-group', 'data-level-group': level.id });
  const subId = `nav-letters-${level.id}`;
  const link = el('a', { class: 'nav-row nav-row-level', 'data-nav': `level-${level.id}`, href: `#/language/PLACEHOLDER/${level.id}` },
    el('span', { class: 'nav-level-tag' }, level.id),
    el('span', { class: 'nav-row-label' }, level.label),
    el('span', { class: 'nav-count', 'data-level-count': level.id }, '0'),
  );
  const chevron = el('button', {
    class: 'nav-group-chevron', type: 'button',
    'aria-label': `Toggle ${level.id} letters`, 'aria-expanded': 'false',
    'aria-controls': subId, 'data-chevron': level.id,
    html: icon('chevron-down', 15),
  });
  const sub = el('div', { class: 'nav-sub', id: subId, hidden: true, role: 'list' });

  chevron.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await toggleLevelGroup(level.id, group, chevron, sub);
  });
  link.addEventListener('click', () => {
    // Navigating to a level also reveals its letters (persisted).
    setGroupExpanded(level.id, true, group, chevron, sub);
  });

  group.appendChild(el('div', { class: 'nav-group-head' }, link, chevron));
  group.appendChild(sub);
  return group;
}

async function toggleLevelGroup(levelId, group, chevron, sub) {
  const expanded = await isExpanded(levelId);
  setGroupExpanded(levelId, !expanded, group, chevron, sub);
}

async function isExpanded(levelId) {
  const settings = await getSettings();
  return settings.expandedLevels.includes(levelId);
}

function setGroupExpanded(levelId, expanded, group, chevron, sub, { persist = true } = {}) {
  sub.hidden = !expanded;
  group.classList.toggle('nav-group-open', expanded);
  chevron.setAttribute('aria-expanded', String(expanded));
  if (persist) {
    getSettings().then((s) => {
      const set = new Set(s.expandedLevels);
      if (expanded) set.add(levelId); else set.delete(levelId);
      updateSettings({ expandedLevels: [...set] });
    });
  }
}

/** Rebuilds letter submenus + counts for the active language. */
export async function refreshNavCounts() {
  if (!refs) return;
  const active = await getActiveLanguage();
  if (!active) return;
  const lang = getLanguage(active.languageCode);
  if (!lang) return;

  // Level links carry the language code — rebuilt for the active language.
  for (const a of refs.sidebar.querySelectorAll('[data-nav^="level-"]')) {
    const levelId = a.dataset.nav.replace('level-', '');
    a.href = `#/language/${lang.code}/${levelId}`;
  }

  const words = await listWords({ language: lang.code });
  const byLevelLetter = {};
  const byLevel = {};
  for (const w of words) {
    byLevel[w.cefrLevel] = (byLevel[w.cefrLevel] || 0) + 1;
    const k = `${w.cefrLevel}|${w.letterKey}`;
    byLevelLetter[k] = (byLevelLetter[k] || 0) + 1;
  }

  for (const level of CEFR_LEVELS) {
    const group = refs.sidebar.querySelector(`[data-level-group="${level.id}"]`);
    if (!group) continue;
    const sub = group.querySelector('.nav-sub');
    clear(sub);
    for (const letter of lang.alphabet) {
      const count = byLevelLetter[`${level.id}|${letter.key}`] || 0;
      sub.appendChild(el('a', {
        class: 'nav-row nav-row-letter',
        'data-nav': `letter-${level.id}-${letter.key}`,
        href: `#/language/${lang.code}/${level.id}/${encodeURIComponent(letter.key)}`,
        role: 'listitem',
        'aria-label': `${lang.name} ${level.id} letter ${letter.display}, ${count} words`,
      },
      el('span', { class: 'nav-letter-char' }, letter.display),
      count > 0 ? el('span', { class: 'nav-count' }, fmt(count)) : el('span', { class: 'nav-count nav-count-zero' }, ''),
      ));
    }
    const countEl = group.querySelector(`[data-level-count="${level.id}"]`);
    if (countEl) countEl.textContent = byLevel[level.id] ? fmt(byLevel[level.id]) : '0';
  }
  updateChromeHighlight();
}

function updateChromeHighlight() {
  if (!refs || !refs.currentRoute) return;
  const { path } = refs.currentRoute;
  const route = refs.currentRouteParsed || {};
  for (const a of refs.sidebar.querySelectorAll('.nav-row')) a.classList.remove('nav-active');
  const overviewLink = refs.sidebar.querySelector('[data-nav="overview"]');
  if (route.name === 'overview' && overviewLink) overviewLink.classList.add('nav-active');
  if (route.name === 'level' || route.name === 'letter') {
    const key = route.name === 'letter'
      ? `letter-${route.params.level}-${route.params.letter}`
      : `level-${route.params.level}`;
    refs.sidebar.querySelector(`[data-nav="${CSS.escape(key)}"]`)?.classList.add('nav-active');
    if (route.name === 'letter') {
      refs.sidebar.querySelector(`[data-nav="level-${CSS.escape(route.params.level)}"]`)?.classList.add('nav-active');
    }
    // Make sure the active level's letters are visible.
    const levelId = route.params.level;
    const group = refs.sidebar.querySelector(`[data-level-group="${CSS.escape(levelId)}"]`);
    if (group && !group.classList.contains('nav-group-open')) {
      setGroupExpanded(levelId, true, group,
        group.querySelector('[data-chevron]'), group.querySelector('.nav-sub'));
    }
  }
  if (route.name === 'review') {
    refs.sidebar.querySelector('[data-nav="review"]')?.classList.add('nav-active');
  }
  void path;
}

// ------------------------------------------------------------------ topbar

function buildTopbar(topbar) {
  clear(topbar);
  const left = el('div', { class: 'topbar-left' });
  left.appendChild(el('button', {
    class: 'icon-btn topbar-menu', type: 'button',
    'aria-label': 'Open navigation', html: icon('chevron-right', 18),
    onclick: openDrawer,
  }));
  refs.crumbs = el('nav', { class: 'breadcrumbs', 'aria-label': 'Breadcrumb' });
  left.appendChild(refs.crumbs);
  topbar.appendChild(left);

  const actions = el('div', { class: 'topbar-actions' });

  actions.appendChild(el('a', { class: 'icon-btn', href: '#/search', 'aria-label': 'Search vocabulary', title: 'Search', html: icon('search', 18) }));

  refs.langBtn = el('button', { class: 'lang-btn', type: 'button', 'aria-label': 'Switch learning language' });
  attachPopover(refs.langBtn, (close) => buildLanguageMenu(close));
  actions.appendChild(refs.langBtn);

  refs.notifBtn = el('button', { class: 'icon-btn notif-btn', type: 'button', 'aria-label': 'Notifications' });
  refs.notifBtn.appendChild(el('span', { class: 'notif-badge', hidden: true }));
  refs.notifBtn.appendChild(el('span', { html: icon('bell', 18) }));
  attachPopover(refs.notifBtn, () => buildNotificationsPanel());
  actions.appendChild(refs.notifBtn);

  refs.themeBtn = el('button', { class: 'icon-btn', type: 'button' });
  attachPopover(refs.themeBtn, () => buildThemeMenu());
  actions.appendChild(refs.themeBtn);
  updateThemeButtonIcon();

  refs.avatarBtn = el('button', { class: 'avatar-btn', type: 'button', 'aria-label': 'Account menu' });
  attachPopover(refs.avatarBtn, () => buildProfileMenu());
  actions.appendChild(refs.avatarBtn);

  topbar.appendChild(actions);
  refreshLanguageButton();
  refreshAvatar();
}

async function refreshLanguageButton() {
  if (!refs?.langBtn) return;
  const active = await getActiveLanguage();
  const lang = active ? getLanguage(active.languageCode) : null;
  clear(refs.langBtn);
  if (lang) {
    refs.langBtn.appendChild(el('span', { class: 'lang-mark' }, lang.mark));
    refs.langBtn.appendChild(el('span', { class: 'lang-name' }, lang.name));
  } else {
    refs.langBtn.appendChild(el('span', { class: 'lang-name' }, 'Language'));
  }
  refs.langBtn.appendChild(el('span', { class: 'lang-chevron', html: icon('chevron-down', 14) }));
}

async function refreshAvatar() {
  if (!refs?.avatarBtn) return;
  const profile = await getProfile();
  const initials = (profile?.displayName || 'L')
    .split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  clear(refs.avatarBtn);
  refs.avatarBtn.appendChild(el('span', { class: 'avatar-initials' }, initials));
  refs.avatarBtn.title = profile?.displayName || 'Account';
}

function buildLanguageMenu(close) {
  return (async () => {
    const mine = await listLanguages();
    const wrap = el('div', { class: 'menu' });
    wrap.appendChild(el('div', { class: 'menu-header' }, 'Learning languages'));
    const list = el('div', { role: 'menu' });
    for (const rec of mine) {
      const lang = getLanguage(rec.languageCode);
      if (!lang) continue;
      const item = el('button', { class: 'menu-item', type: 'button', role: 'menuitem', tabindex: '-1' });
      item.appendChild(el('span', { class: 'lang-mark' }, lang.mark));
      const body = el('span', { class: 'menu-item-body' });
      body.appendChild(el('span', { class: 'menu-item-label' }, lang.name));
      body.appendChild(el('span', { class: 'menu-item-desc' }, lang.nativeName));
      item.appendChild(body);
      if (rec.languageCode === (await getActiveLanguage())?.languageCode) {
        item.appendChild(el('span', { class: 'menu-item-check', html: icon('check', 15) }));
      }
      item.addEventListener('click', async () => {
        close();
        const current = (await getActiveLanguage())?.languageCode;
        if (current === rec.languageCode) return;
        await setActiveLanguage(rec.languageCode);
        toast(`Switched to ${lang.name}`, 'info');
        bus.emit('language-changed', { code: rec.languageCode });
      });
      list.appendChild(item);
    }
    wrap.appendChild(list);
    wrap.appendChild(el('div', { class: 'menu-separator', role: 'separator' }));
    const addBtn = el('button', { class: 'menu-item', type: 'button', role: 'menuitem', tabindex: '-1' },
      el('span', { class: 'menu-item-icon', html: icon('plus', 16) }),
      el('span', { class: 'menu-item-label' }, 'Add a language'),
    );
    addBtn.addEventListener('click', () => { close(); openAddLanguageModal(); });
    wrap.appendChild(addBtn);
    return wrap;
  })();
}

export function openAddLanguageModal() {
  listLanguages().then((mine) => {
    const have = new Set(mine.map((m) => m.languageCode));
    const options = LANGUAGE_CATALOG.filter((l) => !have.has(l.code));
    const body = el('div', { class: 'add-lang-list' });
    if (options.length === 0) {
      body.appendChild(el('p', { class: 'muted' }, 'Every available language is already in your workspace.'));
    }
    for (const lang of options) {
      const row = el('div', { class: 'add-lang-row' },
        el('span', { class: 'lang-mark' }, lang.mark),
        el('div', { class: 'add-lang-info' },
          el('p', { class: 'add-lang-name' }, `${lang.name} · ${lang.nativeName}`),
          el('p', { class: 'add-lang-desc' }, lang.description),
        ),
      );
      const btn = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, 'Add');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await addLanguage(lang.code);
        await setActiveLanguage(lang.code);
        toast(`${lang.name} added`, 'success');
        ctrl.close();
        bus.emit('language-changed', { code: lang.code });
      });
      row.appendChild(btn);
      body.appendChild(row);
    }
    const ctrl = openModal({ title: 'Add a learning language', content: body, size: 'md' });
  });
}

function buildNotificationsPanel() {
  return (async () => {
    const wrap = el('div', { class: 'notif-panel' });
    const head = el('div', { class: 'notif-head' },
      el('h3', {}, 'Notifications'),
      el('button', { class: 'btn btn-ghost btn-xs', type: 'button', onclick: async () => { await markAllNotificationsRead(); } }, 'Mark all as read'),
    );
    wrap.appendChild(head);
    const items = await listNotifications();
    const listEl = el('div', { class: 'notif-list' });
    const unread = items.filter((n) => !n.isRead);
    if (items.length === 0) {
      listEl.appendChild(el('div', { class: 'empty-state empty-state-sm' },
        el('div', { class: 'empty-state-icon', html: icon('bell', 20) }),
        el('p', { class: 'empty-state-title' }, 'No notifications yet'),
        el('p', { class: 'empty-state-text' }, 'Review reminders and streak updates appear here.'),
      ));
    }
    for (const n of items.slice(0, 8)) {
      listEl.appendChild(el('div', { class: `notif-item${n.isRead ? '' : ' notif-unread'}` },
        el('span', { class: `notif-dot`, 'aria-hidden': 'true' }),
        el('div', { class: 'notif-body' },
          el('p', { class: 'notif-title' }, n.title),
          el('p', { class: 'notif-msg' }, n.message),
          el('p', { class: 'notif-time' }, timeAgo(n.createdAt)),
        ),
      ));
    }
    wrap.appendChild(listEl);
    if (unread.length > 0) {
      requestAnimationFrame(() => updateNotifBadge());
    }
    wrap.appendChild(el('div', { class: 'notif-foot' },
      el('a', { class: 'btn btn-ghost btn-sm', href: '#/notifications' }, 'View all notifications'),
    ));
    return wrap;
  })();
}

export async function updateNotifBadge() {
  if (!refs?.notifBtn) return;
  const n = await unreadCount();
  const badge = refs.notifBtn.querySelector('.notif-badge');
  if (!badge) return;
  badge.hidden = n === 0;
  badge.textContent = n > 9 ? '9+' : String(n);
  refs.notifBtn.setAttribute('aria-label', n > 0 ? `Notifications, ${n} unread` : 'Notifications');
}

function buildThemeMenu() {
  return menuItems([
    { icon: 'sun', label: 'Light', checked: themePref === 'light', onclick: () => setThemePref('light') },
    { icon: 'moon', label: 'Dark', checked: themePref === 'dark', onclick: () => setThemePref('dark') },
    { icon: 'monitor', label: 'System', desc: 'Follow your device setting', checked: themePref === 'system', onclick: () => setThemePref('system') },
  ], { header: 'Theme' });
}

function buildProfileMenu() {
  return (async () => {
    const profile = await getProfile();
    const wrap = el('div', { class: 'menu' });
    const head = el('div', { class: 'menu-identity' },
      el('p', { class: 'menu-identity-name' }, profile?.displayName || 'Learner'),
      el('p', { class: 'menu-identity-email' }, profile?.email || 'No email set'),
    );
    wrap.appendChild(head);
    const list = menuItems([
      { icon: 'user', label: 'Profile settings', onclick: () => { location.hash = '#/settings/profile'; } },
      { icon: 'sliders', label: 'Learning preferences', onclick: () => { location.hash = '#/settings/learning'; } },
      { separator: true },
      {
        icon: 'log-out', label: 'Sign out', danger: true,
        onclick: async () => {
          await signOut();
          location.hash = '#/welcome';
          location.reload();
        },
      },
    ]);
    wrap.appendChild(list);
    return wrap;
  })();
}

// ------------------------------------------------------------- bottom nav

function buildBottomNav(bottomNav) {
  clear(bottomNav);
  bottomNav.appendChild(el('a', { class: 'bottom-nav-item', 'data-nav': 'bnav-overview', href: '#/overview' },
    el('span', { class: 'bottom-nav-icon', html: icon('home', 20) }),
    el('span', {}, 'Overview'),
  ));
  bottomNav.appendChild(el('button', { class: 'bottom-nav-item', type: 'button', 'data-nav': 'bnav-levels' },
    el('span', { class: 'bottom-nav-icon', html: icon('layers', 20) }),
    el('span', {}, 'Levels'),
  ));
  bottomNav.appendChild(el('a', { class: 'bottom-nav-item', 'data-nav': 'bnav-review', href: '#/review' },
    el('span', { class: 'bottom-nav-icon', html: icon('rotate-ccw', 20) }),
    el('span', {}, 'Review'),
  ));
  bottomNav.appendChild(el('a', { class: 'bottom-nav-item', 'data-nav': 'bnav-search', href: '#/search' },
    el('span', { class: 'bottom-nav-icon', html: icon('search', 20) }),
    el('span', {}, 'Search'),
  ));
  bottomNav.querySelector('[data-nav="bnav-levels"]').addEventListener('click', openDrawer);
}

// ---------------------------------------------------------- chrome updates

/**
 * Called by the router for every navigation: breadcrumbs, document title,
 * nav highlight, drawer reset. `info` is { name, params, query, path }.
 */
export async function updateChrome(route, info) {
  if (!refs) return;
  closeDrawer();
  closeOpenMenu();
  refs.currentRoute = route;
  refs.currentRouteParsed = info;

  const profile = await getProfile();
  const active = await getActiveLanguage();
  const lang = active ? getLanguage(active.languageCode) : null;
  const locale = localeForProfile(profile || {});
  const crumbs = [];
  let title = 'Lexio';

  switch (info.name) {
    case 'overview':
      crumbs.push(['Overview', null]);
      title = 'Overview';
      break;
    case 'level': {
      const level = getCefrLevel(info.params.level);
      crumbs.push(['Overview', '#/overview'], [lang ? lang.name : 'Language', `#/language/${info.params.language}/A1`], [info.params.level, null]);
      title = `${info.params.level} — ${level?.label || ''} · ${lang?.name || ''}`;
      break;
    }
    case 'letter': {
      const letter = lang ? lang.alphabet.find((l) => l.key === info.params.letter) : null;
      crumbs.push(
        ['Overview', '#/overview'],
        [lang ? lang.name : 'Language', `#/language/${info.params.language}/A1`],
        [info.params.level, `#/language/${info.params.language}/${info.params.level}`],
        [letter ? letter.display : info.params.letter, null],
      );
      title = `${letter?.display || info.params.letter} · ${info.params.level} · ${lang?.name || ''}`;
      break;
    }
    case 'review':
      crumbs.push(['Review', null]);
      title = 'Review';
      break;
    case 'search':
      crumbs.push(['Search', null]);
      title = 'Search';
      break;
    case 'notifications':
      crumbs.push(['Notifications', null]);
      title = 'Notifications';
      break;
    case 'settings':
      crumbs.push([info.params.tab === 'learning' ? 'Learning preferences' : 'Profile settings', null]);
      title = 'Settings';
      break;
    default:
      crumbs.push(['Page not found', null]);
      title = 'Not found';
  }

  clear(refs.crumbs);
  const ol = el('ol', {});
  crumbs.forEach(([label, href], i) => {
    const last = i === crumbs.length - 1;
    const li = el('li', {});
    if (href && !last) li.appendChild(el('a', { href }, label));
    else li.appendChild(el('span', { 'aria-current': last ? 'page' : undefined }, label));
    ol.appendChild(li);
  });
  refs.crumbs.appendChild(ol);
  document.title = `${title} — Lexio`;
  updateChromeHighlight();
}
