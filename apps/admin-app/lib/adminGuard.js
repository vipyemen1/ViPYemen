import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PocketBase from 'pocketbase';

let SecureStore = null;
try {
  // Native-only secure storage. Avoid crashing on web / missing module.
  if (Platform.OS !== 'web') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    SecureStore = require('expo-secure-store');
  }
} catch {
  SecureStore = null;
}

const TOKEN_KEY = 'admin_token';
const USER_KEY = 'admin_user';

async function getItem(key) {
  try {
    if (SecureStore?.getItemAsync) return await SecureStore.getItemAsync(key);
  } catch {}
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

async function setItem(key, value) {
  try {
    if (SecureStore?.setItemAsync) {
      await SecureStore.setItemAsync(key, value);
      return;
    }
  } catch {}
  try { await AsyncStorage.setItem(key, value); } catch {}
}

async function deleteItem(key) {
  try { if (SecureStore?.deleteItemAsync) await SecureStore.deleteItemAsync(key); } catch {}
  try { await AsyncStorage.removeItem(key); } catch {}
}

export function getPocketBaseUrl() {
  const raw = (process.env.EXPO_PUBLIC_POCKETBASE_URL || '').trim();
  if (!raw || raw === 'undefined' || raw === 'null') return '';
  return raw.replace(/\/$/, '');
}

function getPb() {
  const url = getPocketBaseUrl();
  if (!url) {
    const err = new Error('NO_URL');
    err.code = 'NO_URL';
    throw err;
  }
  return new PocketBase(url);
}

export async function checkIsAdmin() {
  try {
    const token = await getItem(TOKEN_KEY);
    const userJson = await getItem(USER_KEY);
    if (!token || !userJson) return { ok: false, reason: 'NO_SESSION' };
    const user = JSON.parse(userJson);
    const pb = getPb();
    pb.authStore.save(token, user);
    try {
      await pb.collection('_superusers').authRefresh();
      // keep refreshed token
      await setItem(TOKEN_KEY, pb.authStore.token || token);
      await setItem(USER_KEY, JSON.stringify(pb.authStore.record || user));
      return { ok: true, user: pb.authStore.record || user };
    } catch {
      return { ok: false, reason: 'SESSION_EXPIRED' };
    }
  } catch (e) {
    if (e?.message === 'NO_URL' || e?.code === 'NO_URL') return { ok: false, reason: 'NO_URL' };
    return { ok: false, reason: 'OFFLINE_OR_ERROR' };
  }
}

export async function adminLogin(email, password) {
  const pb = getPb();
  const auth = await pb.collection('_superusers').authWithPassword(String(email || '').trim(), String(password || ''));
  await setItem(TOKEN_KEY, auth.token);
  await setItem(USER_KEY, JSON.stringify(auth.record));
  return auth.record;
}

export async function adminLogout() {
  await deleteItem(TOKEN_KEY);
  await deleteItem(USER_KEY);
}
