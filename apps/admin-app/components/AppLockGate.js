import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  INACTIVITY_TIMEOUT_MS,
  authenticateWithBiometrics,
  isBiometricLockAvailable,
} from '../lib/appLock';
import { C } from '../lib/ui';

/**
 * Biometric app lock.
 *
 * - Asks for fingerprint/face every time the app opens (cold start and resume).
 * - Locks again after INACTIVITY_TIMEOUT_MS without a touch.
 * - Skips the lock when the device has no biometric hardware or nothing enrolled,
 *   so the admin is never locked out.
 */
export default function AppLockGate({ children }) {
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(false);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lockedRef = useRef(false);
  const busyRef = useRef(false);
  const timerRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const mountedRef = useRef(true);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const lock = useCallback(() => {
    if (!available) return;
    clearTimer();
    lockedRef.current = true;
    setLocked(true);
    setMessage('');
  }, [available, clearTimer]);

  const unlock = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const ok = await authenticateWithBiometrics();
    busyRef.current = false;
    if (!mountedRef.current) return;
    setBusy(false);
    if (ok) {
      lockedRef.current = false;
      setLocked(false);
      setMessage('');
    } else {
      setMessage('لم تنجح المصادقة بالبصمة. اضغط للمحاولة مرة أخرى.');
    }
  }, []);

  const schedule = useCallback(() => {
    clearTimer();
    if (!available || lockedRef.current) return;
    timerRef.current = setTimeout(() => {
      lock();
      void unlock();
    }, INACTIVITY_TIMEOUT_MS);
  }, [available, clearTimer, lock, unlock]);

  const bumpActivity = useCallback(() => {
    if (!available || lockedRef.current) return;
    schedule();
  }, [available, schedule]);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const ok = await isBiometricLockAvailable();
      if (!mountedRef.current) return;
      setAvailable(ok);
      if (ok) {
        lockedRef.current = true;
        setLocked(true);
        void unlock();
      }
      setReady(true);
    })();
    return () => {
      mountedRef.current = false;
      clearTimer();
    };
  }, [clearTimer, unlock]);

  useEffect(() => {
    if (!available || locked) return undefined;
    schedule();
    return () => clearTimer();
  }, [available, locked, schedule, clearTimer]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (next === 'background' || next === 'inactive') {
        clearTimer();
      } else if (next === 'active' && (prev === 'background' || prev === 'inactive')) {
        if (available) {
          lock();
          void unlock();
        }
      }
    });
    return () => sub.remove();
  }, [available, clearTimer, lock, unlock]);

  if (!ready) {
    return (
      <View style={styles.boot}>
        <Text style={styles.brand}>ViP Yemen Admin</Text>
        <ActivityIndicator color={C.gold400} />
      </View>
    );
  }

  return (
    <View
      style={styles.root}
      onStartShouldSetResponderCapture={() => {
        bumpActivity();
        return false;
      }}
    >
      {children}
      {locked && available ? (
        <View style={styles.overlay}>
          <Text style={styles.brand}>ViP Yemen Admin</Text>
          <Text style={styles.title}>التطبيق مقفل</Text>
          <Text style={styles.hint}>افتح القفل ببصمة إصبعك أو بصمة الوجه.</Text>
          {!!message && <Text style={styles.error}>{message}</Text>}
          <Pressable onPress={unlock} disabled={busy} style={[styles.button, busy ? { opacity: 0.7 } : null]}>
            <Text style={styles.buttonText}>{busy ? 'جارٍ التحقق…' : 'فتح بالبصمة'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  boot: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    zIndex: 1000,
    elevation: 1000,
  },
  brand: { color: C.gold400, fontSize: 16, fontWeight: '800', marginBottom: 14 },
  title: { color: C.text, fontSize: 22, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  hint: { color: C.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 14 },
  error: { color: C.danger, fontSize: 12, textAlign: 'center', marginBottom: 12 },
  button: {
    backgroundColor: C.gold500,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 26,
    marginTop: 6,
  },
  buttonText: { color: C.onGold, fontWeight: '800', fontSize: 14, textAlign: 'center' },
});
