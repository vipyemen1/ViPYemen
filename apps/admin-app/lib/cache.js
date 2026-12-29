// Smart cache for the admin app: instant in-memory reads + background refresh,
// persisted to AsyncStorage so the next launch shows data immediately.
// Stale-while-revalidate: cached data is returned at once; a fresh copy is
// fetched in the background and pushed to subscribers.
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'admin_cache_v1:';
const MAX_ENTRIES = 40;
const mem = new Map(); // key -> { data, updatedAt }
const inflight = new Map(); // key -> Promise
const listeners = new Map(); // key -> Set<fn>
const hydrated = new Set();

export function getCached(key) {
  return mem.get(key) || null;
}

function emit(key, entry) {
  const set = listeners.get(key);
  if (!set) return;
  for (const fn of set) {
    try { fn(entry); } catch { /* a listener must never crash the app */ }
  }
}

function trim() {
  while (mem.size > MAX_ENTRIES) {
    const oldest = mem.keys().next().value;
    mem.delete(oldest);
  }
}

export function setCached(key, data, updatedAt = Date.now()) {
  mem.delete(key);
  mem.set(key, { data, updatedAt });
  trim();
  emit(key, mem.get(key));
  // Persist in the background; failure to persist must not block the UI.
  AsyncStorage.setItem(PREFIX + key, JSON.stringify({ data, updatedAt })).catch(() => {});
}

export function subscribeCache(key, fn) {
  let set = listeners.get(key);
  if (!set) { set = new Set(); listeners.set(key, set); }
  set.add(fn);
  return () => {
    set.delete(fn);
    if (set.size === 0) listeners.delete(key);
  };
}

export async function hydrateCache(key) {
  if (hydrated.has(key)) return getCached(key);
  hydrated.add(key);
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return getCached(key);
    const parsed = JSON.parse(raw);
    const current = mem.get(key);
    if (parsed && typeof parsed === 'object' && (!current || parsed.updatedAt > current.updatedAt)) {
      mem.delete(key);
      mem.set(key, { data: parsed.data, updatedAt: parsed.updatedAt || 0 });
      trim();
      emit(key, mem.get(key));
    }
  } catch { /* ignore corrupt cache */ }
  return getCached(key);
}

/** Fetch once per key at a time. Concurrent callers share the same request. */
export function fetchShared(key, fetcher) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve()
    .then(fetcher)
    .finally(() => { inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

/** Returns fresh cached data if available; otherwise fetches, stores and
 *  returns. On network error the stale cached value is returned if present. */
export async function cachedFetch(key, fetcher, { ttl = 30000, force = false } = {}) {
  const cur = getCached(key);
  if (cur && !force && Date.now() - cur.updatedAt < ttl) return cur.data;
  try {
    const data = await fetchShared(key, fetcher);
    setCached(key, data);
    return data;
  } catch (e) {
    if (cur) return cur.data;
    throw e;
  }
}

export function clearCache(prefix) {
  for (const key of [...mem.keys()]) {
    if (!prefix || key.startsWith(prefix) || key === prefix) {
      mem.delete(key);
      AsyncStorage.removeItem(PREFIX + key).catch(() => {});
      emit(key, null);
    }
  }
  const keysToClear = [];
  for (const key of hydrated) if (!prefix || key.startsWith(prefix) || key === prefix) keysToClear.push(key);
  for (const key of keysToClear) AsyncStorage.removeItem(PREFIX + key).catch(() => {});
}
