/**
 * Minimal pub/sub bus used to keep the shell, navigation counts and the
 * active page in sync after data mutations. UI state stays out of storage.
 */
const listeners = new Map();

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}

export function off(event, fn) {
  listeners.get(event)?.delete(fn);
}

export function emit(event, payload) {
  listeners.get(event)?.forEach((fn) => {
    try { fn(payload); } catch (err) { console.error(`[bus] listener for "${event}" failed`, err); }
  });
}

/** Object form, convenient as `import { bus } from '../bus.js'`. */
export const bus = { on, off, emit };
