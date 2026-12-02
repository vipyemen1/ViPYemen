import * as SecureStore from 'expo-secure-store';
import PocketBase from 'pocketbase';

function getUrl() {
  const url = process.env.EXPO_PUBLIC_POCKETBASE_URL;
  if (!url || url === 'undefined' || url === '') {
    throw new Error('NO_URL');
  }
  return url.replace(/\/$/, '');
}

function getPb() {
  return new PocketBase(getUrl());
}

export async function checkIsAdmin() {
  try {
    const token = await SecureStore.getItemAsync('admin_token');
    const userJson = await SecureStore.getItemAsync('admin_user');
    if (!token || !userJson) return false;
    const user = JSON.parse(userJson);
    const pb = getPb();
    pb.authStore.save(token, user);
    try {
      await pb.collection('_superusers').authRefresh();
    } catch {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function adminLogin(email, password) {
  let url;
  try {
    url = getUrl();
  } catch {
    throw new Error('NO_URL');
  }
  const pb = new PocketBase(url);
  const auth = await pb.collection('_superusers').authWithPassword(email, password);
  try {
    await SecureStore.setItemAsync('admin_token', auth.token);
    await SecureStore.setItemAsync('admin_user', JSON.stringify(auth.record));
  } catch {}
  return auth.record;
}

export async function adminLogout() {
  try {
    await SecureStore.deleteItemAsync('admin_token');
    await SecureStore.deleteItemAsync('admin_user');
  } catch {}
}
