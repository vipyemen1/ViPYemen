import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();

export const supabaseConfigError = (!supabaseUrl || !supabaseAnonKey)
  ? 'إعدادات Supabase غير مكتملة (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY).'
  : null;

// 10s: long enough for slow mobile networks, short enough that a hung request
// shows a clear error instead of freezing the screen.
export const REQUEST_TIMEOUT_MS = 10000;
const RETRY_DELAY_MS = 500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function timeoutSignal(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { controller, done: () => clearTimeout(timer) };
}

// Every Supabase request gets a hard timeout. Read-only requests (GET) retry
// once after a short delay on network error / 5xx; writes never auto-retry so
// an action is never applied twice.
async function fetchWithTimeout(input, init = {}) {
  const method = String(init.method || (input && input.method) || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  const attempts = canRetry ? 2 : 1;
  let lastError = null;
  for (let i = 0; i < attempts; i += 1) {
    const t = timeoutSignal(REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(input, { ...init, signal: init.signal || t.controller.signal });
      t.done();
      if (i + 1 < attempts && res.status >= 500) { await sleep(RETRY_DELAY_MS); continue; }
      return res;
    } catch (e) {
      t.done();
      lastError = e;
      if (i + 1 < attempts) { await sleep(RETRY_DELAY_MS); continue; }
    }
  }
  const aborted = lastError?.name === 'AbortError';
  const err = new Error(aborted ? 'انتهت مهلة الطلب (10 ثوانٍ). تحقق من الشبكة وحاول مرة أخرى.' : 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
  err.code = aborted ? 'TIMEOUT' : 'NETWORK';
  throw err;
}

export const supabase = (supabaseUrl && supabaseAnonKey)
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: { fetch: fetchWithTimeout },
      db: { schema: 'public' },
    })
  : null;

export function getSupabase() {
  if (!supabase) {
    const err = new Error(supabaseConfigError || 'SUPABASE_NOT_CONFIGURED');
    err.code = 'SUPABASE_NOT_CONFIGURED';
    throw err;
  }
  return supabase;
}
