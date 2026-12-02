import * as SecureStore from 'expo-secure-store';
import PocketBase from 'pocketbase';

const getPb = () => new PocketBase(process.env.EXPO_PUBLIC_POCKETBASE_URL);

export async function checkIsAdmin() {
  try {
    const token = await SecureStore.getItemAsync('admin_token');
    if (!token) return false;
    const pb = getPb();
    pb.authStore.save(token, null);
    const user = pb.authStore.model;
    if (!user) return false;
    return user.role === 'admin' || user.isAdmin === true;
  } catch { return false; }
}

export async function adminLogin(email, password) {
  const pb = getPb();
  const auth = await pb.collection('admins').authWithPassword(email, password);
  await SecureStore.setItemAsync('admin_token', auth.token);
  return auth.record;
}

export async function adminLogout() {
  await SecureStore.deleteItemAsync('admin_token');
}
