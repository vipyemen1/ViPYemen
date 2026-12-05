import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { convexAction, convexMutation, convexQuery } from './convexApi';

let SecureStore = null;
try {
  if (Platform.OS !== 'web') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    SecureStore = require('expo-secure-store');
  }
} catch {
  SecureStore = null;
}

const TOKEN_KEY = 'admin_convex_token';
const USER_KEY = 'admin_convex_user';

async function getItem(key) {
  try { if (SecureStore?.getItemAsync) return await SecureStore.getItemAsync(key); } catch {}
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}
async function setItem(key, value) {
  try { if (SecureStore?.setItemAsync) { await SecureStore.setItemAsync(key, value); return; } } catch {}
  try { await AsyncStorage.setItem(key, value); } catch {}
}
async function deleteItem(key) {
  try { if (SecureStore?.deleteItemAsync) await SecureStore.deleteItemAsync(key); } catch {}
  try { await AsyncStorage.removeItem(key); } catch {}
}

export async function getStoredToken() {
  return (await getItem(TOKEN_KEY)) || '';
}

export async function checkIsAdmin() {
  try {
    const token = await getItem(TOKEN_KEY);
    const userJson = await getItem(USER_KEY);
    if (!token) return { ok: false, reason: 'NO_SESSION' };
    // validate session against Convex (real backend used by user app)
    const session = await convexQuery('users:getSession', { token });
    if (session && session.role === 'admin') {
      return { ok: true, user: session, token };
    }
    // fallback to stored user for offline display only
    if (userJson) return { ok: false, reason: 'SESSION_EXPIRED' };
    return { ok: false, reason: 'SESSION_EXPIRED' };
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes('Network request failed') || msg.includes('fetch')) {
      // offline: trust local session for viewing cached data, but mark offline
      const token = await getItem(TOKEN_KEY);
      const userJson = await getItem(USER_KEY);
      if (token && userJson) return { ok: true, user: JSON.parse(userJson), token, offline: true };
      return { ok: false, reason: 'OFFLINE' };
    }
    return { ok: false, reason: 'ERROR', error: msg };
  }
}

export async function adminLogin(email, password) {
  const res = await convexAction('users:loginAction', {
    email: String(email || '').trim(),
    password: String(password || ''),
  });
  if (res?.twoFactorRequired) {
    const err = new Error('2FA_REQUIRED');
    err.code = '2FA_REQUIRED';
    err.challenge = res.challenge;
    throw err;
  }
  if (!res?.token) throw new Error('NO_TOKEN');
  await setItem(TOKEN_KEY, res.token);
  await setItem(USER_KEY, JSON.stringify({ name: res.name, email: res.email, role: 'admin' }));
  return { token: res.token, name: res.name, email: res.email };
}

export async function adminLogout() {
  const token = await getItem(TOKEN_KEY);
  try { if (token) await convexMutation('users:logout', { token }); } catch {}
  await deleteItem(TOKEN_KEY);
  await deleteItem(USER_KEY);
}
