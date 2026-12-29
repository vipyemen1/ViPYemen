// Lightweight crash + performance tracking for the admin app.
// - Captures JS crashes (global handler + React error boundary) with stack.
// - Measures time-to-data per screen and enforces written budgets:
//   startup <= 2000 ms, any list <= 1000 ms, zero uncaught crashes per session.
// - Keeps a bounded local outbox in AsyncStorage (works offline, no native
//   module needed). If EXPO_PUBLIC_SENTRY_DSN is set, events are also sent to
//   Sentry's store endpoint using plain fetch (DSN stays a public client key).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const BUDGETS = Object.freeze({
  startupMs: 2000,
  listMs: 1000,
  maxCrashesPerSession: 0,
});

const OUTBOX_KEY = 'admin_telemetry_outbox_v1';
const DSN = String(process.env.EXPO_PUBLIC_SENTRY_DSN || '').trim();
const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let outbox = [];
let loaded = false;
let startupMs = null;
let crashCount = 0;
const screenTimings = [];
const appStartedAt = Date.now();

function dsnEndpoint() {
  const m = DSN.match(/^https?:\/\/([^@]+)@([^/]+)\/(\d+)$/);
  if (!m) return null;
  return { key: m[1], url: `https://${m[2]}/api/${m[3]}/store/`, project: m[3] };
}

async function persistOutbox() {
  try { await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox.slice(-50))); } catch { /* ignore */ }
}

export async function initTelemetry() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) outbox = parsed.slice(-50);
  } catch { /* ignore */ }
}

function shouldSample(event) {
  return event.type === 'crash' || event.type === 'budget' || Math.random() < 0.25;
}

export function trackEvent(type, payload = {}) {
  const event = {
    type,
    session_id: sessionId,
    platform: Platform.OS,
    app_version: require('../app.json').expo.version,
    at: new Date().toISOString(),
    ...payload,
  };
  if (type === 'crash') crashCount += 1;
  if (!shouldSample(event)) return event;
  outbox.push(event);
  if (outbox.length > 50) outbox = outbox.slice(-50);
  persistOutbox();
  const ep = dsnEndpoint();
  if (ep) {
    const body = {
      event_id: `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`,
      timestamp: new Date().toISOString(),
      platform: Platform.OS === 'ios' ? 'javascript' : 'javascript',
      level: type === 'crash' ? 'error' : 'info',
      logger: 'vipyemen-admin',
      release: event.app_version,
      tags: { type, session_id: sessionId },
      extra: payload,
      message: payload.message || type,
    };
    fetch(`${ep.url}?sentry_key=${encodeURIComponent(ep.key)}&sentry_version=7`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {});
  }
  return event;
}

export function captureError(error, context = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  return trackEvent('crash', {
    message: String(err.message || err).slice(0, 500),
    stack: String(err.stack || '').slice(0, 3000),
    ...context,
  });
}

export function installGlobalErrorHandler() {
  try {
    const prev = global.ErrorUtils?.getGlobalHandler?.();
    global.ErrorUtils?.setGlobalHandler?.((error, isFatal) => {
      captureError(error, { fatal: !!isFatal, source: 'global' });
      if (typeof prev === 'function') prev(error, isFatal);
    });
  } catch { /* not available on web */ }
}

/** Mark app start; call once from App.js. Cold start budget = 2s. */
export function markAppReady(extra = {}) {
  startupMs = Date.now() - appStartedAt;
  trackEvent('startup', { duration_ms: startupMs, ...extra });
  if (startupMs > BUDGETS.startupMs) {
    trackEvent('budget', { metric: 'startup_ms', value: startupMs, budget: BUDGETS.startupMs });
  }
  return startupMs;
}

/** Measure a screen's time-to-data. Budget = 1s for any list. */
export function measureScreen(screen, startedAt, itemCount = null) {
  const duration = Math.max(0, Date.now() - startedAt);
  screenTimings.push({ screen, duration_ms: duration, items: itemCount });
  if (screenTimings.length > 100) screenTimings.shift();
  trackEvent('screen_data', { screen, duration_ms: duration, itemCount });
  if (duration > BUDGETS.listMs) {
    trackEvent('budget', { metric: 'screen_data_ms', screen, value: duration, budget: BUDGETS.listMs });
  }
  return duration;
}

export function getPerformanceSummary() {
  return {
    session_id: sessionId,
    startup_ms: startupMs,
    crashes: crashCount,
    budgets: BUDGETS,
    screens: [...screenTimings],
    recent_events: outbox.slice(-20),
  };
}
