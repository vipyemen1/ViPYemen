import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { getSupabase } from './supabaseClient';

/**
 * Live refresh for admin screens (v6.31.0).
 * - Realtime subscription on the given tables (debounced).
 * - Polling fallback every `pollMs` while the app is active.
 * - Refresh on app focus.
 * Screens keep their own load() function; this only calls it again.
 */
export function useLiveRefresh(load, tables = ['listings', 'notifications'], options = {}) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const tableKey = Array.isArray(tables) ? tables.join(',') : String(tables || '');
  const pollMs = options.pollMs || 30000;

  useEffect(() => {
    if (!tableKey) return undefined;
    let alive = true;
    let timer = null;
    const schedule = () => {
      if (!alive || timer) return;
      timer = setTimeout(() => { timer = null; if (alive) loadRef.current?.(); }, 350);
    };
    const channels = [];
    try {
      const sb = getSupabase();
      for (const table of tableKey.split(',')) {
        if (!table) continue;
        const ch = sb
          .channel(`admin-live-${table}-${Math.random().toString(36).slice(2)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table }, schedule)
          .subscribe();
        channels.push(ch);
      }
    } catch { /* realtime unavailable — polling still runs */ }
    const interval = setInterval(() => {
      if (alive && (!AppState.currentState || AppState.currentState === 'active')) loadRef.current?.();
    }, pollMs);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') loadRef.current?.(); });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      clearInterval(interval);
      try { sub.remove(); } catch { /* older RN */ }
      channels.forEach((ch) => { try { ch.unsubscribe?.(); } catch { /* ignore */ } });
    };
  }, [tableKey, pollMs]);
}
