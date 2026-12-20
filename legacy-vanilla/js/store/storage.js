/**
 * Persistence seam. All data access in the app goes through a StorageAdapter
 * with a small async surface: read(key), write(key, value), remove(key),
 * keys(). The default implementation uses localStorage under a versioned key
 * prefix; a future backend adapter can implement the same four methods and
 * be installed with setAdapter() without touching any UI code.
 */

const PREFIX = 'll.v1.';

export function createMemoryAdapter(seed = {}) {
  const data = { ...seed };
  return {
    async read(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    async write(key, value) {
      data[key] = value;
    },
    async remove(key) {
      delete data[key];
    },
    async keys() {
      return Object.keys(data);
    },
  };
}

export function createLocalStorageAdapter() {
  // Falls back to an in-memory adapter when localStorage is unavailable
  // (private mode, blocked site data) so the app still boots and says so
  // rather than crashing.
  let available = true;
  try {
    localStorage.setItem('__ll_probe__', '1');
    localStorage.removeItem('__ll_probe__');
  } catch {
    available = false;
  }
  const fallback = createMemoryAdapter();

  return {
    async read(key) {
      if (!available) return fallback.read(key);
      try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw === null ? null : JSON.parse(raw);
      } catch {
        return null;
      }
    },
    async write(key, value) {
      if (!available) return fallback.write(key, value);
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    },
    async remove(key) {
      if (!available) return fallback.remove(key);
      localStorage.removeItem(PREFIX + key);
    },
    async keys() {
      if (!available) return fallback.keys();
      const out = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
      }
      return out;
    },
    get persistent() {
      return available;
    },
  };
}

let adapter = createLocalStorageAdapter();

export function setAdapter(next) {
  adapter = next;
}

export function getAdapter() {
  return adapter;
}
