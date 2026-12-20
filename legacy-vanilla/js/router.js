/**
 * Hash-based router — shareable, refresh-safe URLs (spec §13) that also work
 * from any static host without server rewrites. Route params arrive decoded;
 * pages validate them against the language configuration.
 */

export function parseHash(hash = location.hash) {
  let h = hash || '#/';
  if (!h.startsWith('#')) h = '#' + h;
  let path = h.slice(1) || '/';
  const query = {};
  const qi = path.indexOf('?');
  if (qi !== -1) {
    for (const [k, v] of new URLSearchParams(path.slice(qi + 1))) query[k] = v;
    path = path.slice(0, qi);
  }
  if (!path.startsWith('/')) path = '/' + path;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep raw path if it contains invalid escapes */
  }
  return { path, query };
}

export function navigate(path, { replace = false } = {}) {
  if (path.startsWith('#')) path = path.slice(1); // tolerate '#/...' call sites
  const target = '#' + path;
  if (location.hash === target) return;
  if (replace) {
    history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = target;
  }
}

export function startRouter(handler) {
  let first = true;
  const run = () => handler(parseHash(), { firstRun: first });
  first = false;
  window.addEventListener('hashchange', run);
  run();
}
