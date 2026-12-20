/**
 * Entry point: theme boot, auth gate, router wiring, data-refresh fan-out,
 * and the study-time tracker (real time, only while the tab is visible).
 */
import { initTheme, mountShell, getMain, refreshNavCounts, updateNotifBadge, updateChrome } from './ui/shell.js';
import { startRouter, parseHash, navigate } from './router.js';
import { bus } from './bus.js';
import { el, clear, errorPanel } from './ui/dom.js';
import { getProfile, hasSession, getActiveLanguage, addStudySeconds, ensureDailyNotifications } from './store/db.js';
import { todayInTZ } from './utils/dates.js';

import { renderWelcome } from './pages/welcome.js';
import { renderNotFound } from './pages/notFound.js';
import { renderOverview } from './pages/overview.js';
import { renderLevel } from './pages/level.js';
import { renderLetter } from './pages/letter.js';
import { renderReview } from './pages/review.js';
import { renderSearch, destroySearch } from './pages/search.js';
import { renderNotifications } from './pages/notifications.js';
import { renderSettings } from './pages/settings.js';

const ROUTES = [
  { re: /^\/overview$/, name: 'overview', render: renderOverview },
  { re: /^\/language\/([^/]+)\/([^/]+)\/([^/]+)$/, name: 'letter', render: renderLetter, keys: ['language', 'level', 'letter'] },
  { re: /^\/language\/([^/]+)\/([^/]+)$/, name: 'level', render: renderLevel, keys: ['language', 'level'] },
  { re: /^\/review$/, name: 'review', render: renderReview },
  { re: /^\/search$/, name: 'search', render: renderSearch, destroy: destroySearch },
  { re: /^\/notifications$/, name: 'notifications', render: renderNotifications },
  { re: /^\/settings\/(profile|learning)$/, name: 'settings', render: renderSettings, keys: ['tab'], noAutoRefresh: true },
];

let currentInfo = null;
let routeDestroy = null;
let refreshTimer = null;

async function renderRoute(parsed, { scrollToTop = false } = {}) {
  const main = getMain();
  if (!main) return;
  const { path, query } = parsed;

  if (path === '/' || path === '') {
    navigate('/overview', { replace: true });
    return;
  }

  if (routeDestroy) { routeDestroy(); routeDestroy = null; }

  let match = null;
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) { match = { r, m }; break; }
  }

  if (!match) {
    currentInfo = { name: 'notfound', params: {}, query, path };
    await updateChrome(path, currentInfo);
    clear(main);
    renderNotFound(main);
    if (scrollToTop) window.scrollTo(0, 0);
    return;
  }

  const params = {};
  match.r.keys?.forEach((k, i) => { params[k] = match.m[i + 1]; });
  currentInfo = { name: match.r.name, params, query, path };
  routeDestroy = match.r.destroy || null;

  await updateChrome(path, currentInfo);
  await match.r.render(main, currentInfo);
  if (scrollToTop && !query.w) window.scrollTo(0, 0);
}

async function handleRoute(parsed) {
  await renderRoute(parsed, { scrollToTop: true });
}

// Data changed anywhere → refresh chrome + the active page (debounced).
bus.on('data', () => {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    refreshNavCounts().catch(() => {});
    updateNotifBadge().catch(() => {});
    if (!currentInfo) return;
    const entry = ROUTES.find((r) => r.name === currentInfo.name);
    if (entry?.noAutoRefresh) return; // settings keeps unsaved edits
    const y = window.scrollY;
    await renderRoute(parseHash(), {});
    window.scrollTo(0, y);
  }, 120);
});

// Language switched → language-scoped routes follow the new language.
bus.on('language-changed', async () => {
  refreshNavCounts().catch(() => {});
  if (currentInfo && (currentInfo.name === 'level' || currentInfo.name === 'letter')) {
    const active = await getActiveLanguage();
    navigate(`/language/${active?.languageCode || 'de'}/${currentInfo.params.level}`);
  } else {
    const y = window.scrollY;
    await renderRoute(parseHash(), {});
    window.scrollTo(0, y);
  }
});

// ---------------------------------------------------------- study tracker

function startStudyTracker(profile) {
  const tz = profile.timeZone;
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { last = Date.now(); });
  window.setInterval(() => {
    const now = Date.now();
    const delta = now - last;
    last = now;
    if (document.visibilityState === 'visible' && delta > 0 && delta < 90000) {
      addStudySeconds(Math.round(delta / 1000), todayInTZ(tz)).catch(() => {});
    }
  }, 30000);
}

// ------------------------------------------------------------------- boot

async function boot() {
  await initTheme();
  const profile = await getProfile();
  const session = await hasSession();
  const appRoot = document.getElementById('app');

  if (!profile || !session) {
    await renderWelcome(appRoot, { hasProfile: Boolean(profile) });
    return;
  }

  mountShell();
  const active = await getActiveLanguage();
  if (!active) {
    await renderWelcome(appRoot, { hasProfile: true });
    return;
  }

  const today = todayInTZ(profile.timeZone);
  ensureDailyNotifications(active.languageCode, today).catch(() => {});

  startRouter(handleRoute);
  startStudyTracker(profile);
}

boot().catch((err) => {
  console.error(err);
  const appRoot = document.getElementById('app');
  appRoot.replaceChildren(errorPanel('The app failed to start. Reloading usually fixes this.', () => location.reload()));
});
