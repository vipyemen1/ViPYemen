import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { getSupabase } from './supabaseClient';

/**
 * Live refresh for admin screens (optimized v6.36.4).
 * - ONE realtime channel per screen for all watched tables (was one channel
 *   per table, which made screens slow and heavy).
 * - Debounced and never overlapping: a new refresh waits for the current one.
 * - Polling is slower (60s default) because realtime covers changes.
 * - Pauses while the app is in the background and refreshes on focus.
 */
export function useLiveRefresh(load, tables = ['listings', 'notifications'], options = {}) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const tableKey = Array.isArray(tables) ? tables.join(',') : String(tables || '');
  const pollMs = options.pollMs || 60000;

  useEffect(() => {
    if (!tableKey) return undefined;
    let alive = true;
    let timer = null;
    let running = false;
    let pending = false;
    const isActive = () => !AppState.currentState || AppState.currentState === 'active';

    const run = async () => {
      if (!alive || !isActive()) return;
      if (running) { pending = true; return; }
      running = true;
      try { await loadRef.current?.(); } catch { /* screens show their own error */ }
      running = false;
      if (pending && alive) {
        pending = false;
        schedule();
      }
    };
    const schedule = () => {
      if (!alive || timer) return;
      timer = setTimeout(() => { timer = null; run(); }, 400);
    };

    let channel = null;
    try {
      const sb = getSupabase();
      channel = sb.channel(`admin-live-${tableKey}-${Math.random().toString(36).slice(2, 7)}`);
      for (const table of tableKey.split(',')) {
        if (!table) continue;
        channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, schedule);
      }
      channel.subscribe();
    } catch { /* realtime unavailable — polling still runs */ }

    // Stagger the first poll so multiple screens never fire at the same time.
    const interval = setInterval(run, pollMs + Math.floor(Math.random() * 2500));
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
    });
    // Refresh automatically when the network comes back.
    let wasOffline = false;
    const unsubNet = NetInfo.addEventListener((state) => {
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      if (!connected) { wasOffline = true; return; }
      if (wasOffline) { wasOffline = false; schedule(); }
    });

    return () => {
      try { unsubNet(); } catch { /* ignore */ }
      alive = false;
      if (timer) clearTimeout(timer);
      clearInterval(interval);
      try { sub.remove(); } catch { /* older RN */ }
      if (channel) { try { channel.unsubscribe?.(); } catch { /* ignore */ } }
    };
  }, [tableKey, pollMs]);
}
