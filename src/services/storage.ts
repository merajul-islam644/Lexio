/**
 * Persistence seam (spec §12/§16). The React app talks only to a
 * StorageAdapter; installing a backend-backed adapter via setAdapter()
 * migrates the whole app without touching UI code.
 */

const PREFIX = 'll.v1.';

export interface StorageAdapter {
  read<T>(key: string): Promise<T | null>;
  write<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function createMemoryAdapter(seed: Record<string, unknown> = {}): StorageAdapter {
  const data: Record<string, unknown> = { ...seed };
  return {
    async read(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? (data[key] as never) : null;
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

export interface LocalStorageAdapter extends StorageAdapter {
  readonly persistent: boolean;
}

export function createLocalStorageAdapter(): LocalStorageAdapter {
  let available = true;
  try {
    localStorage.setItem('__ll_probe__', '1');
    localStorage.removeItem('__ll_probe__');
  } catch {
    available = false;
  }
  const fallback = createMemoryAdapter();

  return {
    get persistent() {
      return available;
    },
    async read(key) {
      if (!available) return fallback.read(key);
      try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw === null ? null : (JSON.parse(raw) as never);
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
      const out: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
      }
      return out;
    },
  };
}

let adapter: StorageAdapter = createLocalStorageAdapter();

export function setAdapter(next: StorageAdapter) {
  adapter = next;
}

export function getAdapter(): StorageAdapter {
  return adapter;
}

/** True when the active adapter is the localStorage one and it works. */
export function isPersistent(): boolean {
  const a = adapter as LocalStorageAdapter;
  return typeof (a as { persistent?: boolean }).persistent === 'boolean' ? a.persistent : true;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
