// Data hooks with smart cache: instant display from memory/storage, then a
// background refresh. Also provides a paginated list hook (server-side pages).
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchShared, getCached, hydrateCache, setCached, subscribeCache } from './cache';
import { trackEvent, measureScreen } from './telemetry';

export function useCachedQuery(key, fetcher, { ttl = 30000, enabled = true, screen = null } = {}) {
  const initial = getCached(key);
  const [data, setData] = useState(initial?.data ?? null);
  const [updatedAt, setUpdatedAt] = useState(initial?.updatedAt || 0);
  const [loading, setLoading] = useState(enabled && !initial);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const keyRef = useRef(key);
  keyRef.current = key;
  const startedRef = useRef(Date.now());
  const mountedRef = useRef(true);
  const reqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const run = useCallback(async (force = false) => {
    if (!enabled || !key) return;
    const k = key;
    const req = ++reqRef.current;
    const cached = getCached(k);
    if (cached && mountedRef.current && keyRef.current === k) {
      setData(cached.data);
      setUpdatedAt(cached.updatedAt);
    }
    const fresh = cached && (Date.now() - cached.updatedAt) < ttl && !force;
    if (fresh) {
      setLoading(false);
      setRefreshing(false);
      return cached.data;
    }
    setRefreshing(true);
    if (!cached) setLoading(true);
    try {
      const result = await fetchShared(`${k}:${force ? 'force' : 'auto'}`, () => fetcherRef.current());
      setCached(k, result);
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setData(result);
        setUpdatedAt(Date.now());
        setError('');
        if (screen) {
          const count = Array.isArray(result) ? result.length : (Array.isArray(result?.items) ? result.items.length : null);
          measureScreen(screen, startedRef.current, count);
        }
      }
      return result;
    } catch (e) {
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setError(String(e?.message || e));
        trackEvent('fetch_error', { key: k, message: String(e?.message || e).slice(0, 300) });
      }
      return cached?.data ?? null;
    } finally {
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [key, enabled, ttl, screen]);

  useEffect(() => {
    if (!enabled || !key) return undefined;
    startedRef.current = Date.now();
    const cached = getCached(key);
    if (cached) {
      setData(cached.data);
      setUpdatedAt(cached.updatedAt);
      setLoading(false);
    } else {
      setData(null);
      setUpdatedAt(0);
      setLoading(true);
    }
    setError('');
    const unsub = subscribeCache(key, (entry) => {
      if (!mountedRef.current) return;
      setData(entry?.data ?? null);
      setUpdatedAt(entry?.updatedAt || 0);
    });
    hydrateCache(key).then((c) => {
      if (c && mountedRef.current) { setData(c.data); setUpdatedAt(c.updatedAt); }
      run(false);
    });
    return unsub;
  }, [key, enabled, run]);

  const reload = useCallback(() => run(true), [run]);
  const mutate = useCallback((updater) => {
    const cur = getCached(key)?.data;
    const next = typeof updater === 'function' ? updater(cur) : updater;
    setCached(key, next);
    setData(next);
    setUpdatedAt(Date.now());
  }, [key]);

  return { data, setData: mutate, loading, refreshing, error, updatedAt, reload };
}

/**
 * Paginated list: each page is fetched from the server. First page is cached
 * for instant paint; later pages are appended. `fetchPage({ offset, limit })`
 * must return `{ items, total }`.
 */
export function usePagedList(key, fetchPage, { pageSize = 30, enabled = true, screen = null } = {}) {
  const cached = getCached(key);
  const [items, setItems] = useState(cached?.data?.items || []);
  const [total, setTotal] = useState(cached?.data?.total ?? 0);
  const [loading, setLoading] = useState(enabled && !cached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(cached?.updatedAt || 0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const keyRef = useRef(key);
  keyRef.current = key;
  const pageRef = useRef(1);
  const mountedRef = useRef(true);
  const startedRef = useRef(Date.now());
  const reqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loadFirst = useCallback(async (force = false) => {
    if (!enabled || !key) return;
    const k = key;
    const req = ++reqRef.current;
    pageRef.current = 1;
    startedRef.current = Date.now();
    const cur = getCached(k);
    if (cur) {
      setItems(cur.data?.items || []);
      setTotal(cur.data?.total ?? 0);
      setUpdatedAt(cur.updatedAt);
      setLoading(false);
    } else if (force) {
      setLoading(true);
    }
    setRefreshing(true);
    try {
      const res = await fetchShared(`paged:${k}:1`, () => fetchRef.current({ offset: 0, limit: pageSize }));
      const payload = { items: res.items || [], total: res.total ?? 0 };
      setCached(k, payload);
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setItems(payload.items);
        setTotal(payload.total);
        setUpdatedAt(Date.now());
        setError('');
        setLoading(false);
        if (screen) measureScreen(screen, startedRef.current, payload.items.length);
      }
    } catch (e) {
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setError(String(e?.message || e));
        setLoading(false);
        trackEvent('fetch_error', { key: k, message: String(e?.message || e).slice(0, 300) });
      }
    } finally {
      if (mountedRef.current && keyRef.current === k && req === reqRef.current) {
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [key, enabled, pageSize, screen]);

  useEffect(() => {
    if (!enabled || !key) return undefined;
    const cur = getCached(key);
    if (cur) {
      setItems(cur.data?.items || []);
      setTotal(cur.data?.total ?? 0);
      setUpdatedAt(cur.updatedAt);
      setLoading(false);
    } else {
      setItems([]);
      setTotal(0);
      setUpdatedAt(0);
      setLoading(true);
    }
    setError('');
    pageRef.current = 1;
    const unsub = subscribeCache(key, (entry) => {
      if (!mountedRef.current) return;
      if (entry) {
        setItems(entry.data?.items || []);
        setTotal(entry.data?.total ?? 0);
        setUpdatedAt(entry.updatedAt);
      }
    });
    hydrateCache(key).then((c) => {
      if (c && mountedRef.current) {
        setItems(c.data?.items || []);
        setTotal(c.data?.total ?? 0);
        setUpdatedAt(c.updatedAt);
        setLoading(false);
      }
      loadFirst(false);
    });
    return unsub;
  }, [key, enabled, loadFirst]);

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || refreshing || items.length >= total || !enabled) return;
    const k = key;
    const req = reqRef.current;
    const nextPage = pageRef.current + 1;
    setLoadingMore(true);
    try {
      const res = await fetchShared(`paged:${k}:${nextPage}`, () => fetchRef.current({ offset: (nextPage - 1) * pageSize, limit: pageSize }));
      if (!mountedRef.current || keyRef.current !== k || req !== reqRef.current) return;
      pageRef.current = nextPage;
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x?.id));
        const merged = [...prev, ...(res.items || []).filter((x) => !seen.has(x?.id))];
        setCached(k, { items: merged, total: res.total ?? total });
        return merged;
      });
      setTotal(res.total ?? total);
    } catch (e) {
      if (mountedRef.current) setError(String(e?.message || e));
    } finally {
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [key, enabled, items.length, total, loading, loadingMore, refreshing, pageSize]);

  // Optimistic local update after mutations, then a forced refresh.
  const applyLocal = useCallback((updater) => {
    setItems((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      setCached(key, { items: next, total: Math.max(total, next.length) });
      return next;
    });
  }, [key, total]);

  return {
    items, setItems: applyLocal, total, loading, refreshing, loadingMore, error, updatedAt,
    reload: () => loadFirst(true), reloadCacheOnly: () => loadFirst(false), loadMore,
  };
}
