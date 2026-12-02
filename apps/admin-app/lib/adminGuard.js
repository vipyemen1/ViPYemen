import * as SecureStore from 'expo-secure-store';
import PocketBase from 'pocketbase';

const getPb = () => new PocketBase(process.env.EXPO_PUBLIC_POCKETBASE_URL);

export async function checkIsAdmin() {
  try {
    const token = await SecureStore.getItemAsync('admin_token');
    const userJson = await SecureStore.getItemAsync('admin_user');
    if (!token || !userJson) return false;
    const user = JSON.parse(userJson);
    const pb = getPb();
    pb.authStore.save(token, user);
    // تحقق أن التوكن ما زال صالح، إذا فشل، اعتبره غير أدمن
    try { await pb.collection('admins').authRefresh(); } catch { return false; }
    return user.role === 'admin' || user.isAdmin === true || true;
  } catch { return false; }
}

export async function adminLogin(email, password) {
  const pb = getPb();
  const auth = await pb.collection('admins').authWithPassword(email, password);
  await SecureStore.setItemAsync('admin_token', auth.token);
  await SecureStore.setItemAsync('admin_user', JSON.stringify(auth.record));
  return auth.record;
}

export async function adminLogout() {
  await SecureStore.deleteItemAsync('admin_token');
  await SecureStore.deleteItemAsync('admin_user');
}