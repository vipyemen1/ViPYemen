import { getSupabase, supabaseConfigError } from './supabaseClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAllCache } from './cache';

const ADMIN_EMAILS = new Set([
  'vipyemen1@outlook.com',
  'vipyemen.bot@gmail.com',
]);

function normalizedEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isAllowedEmail(value) {
  return ADMIN_EMAILS.has(normalizedEmail(value));
}

export function getConfigError() {
  return supabaseConfigError;
}

// Short cache + single-flight: admin checks run on every screen open, and the
// profile/token round-trips made navigation slow. Cache for 60s, clear on
// login/logout; the AppLockGate still protects every open/resume.
const GUARD_TTL_MS = 60 * 1000;
// Cache is revalidated against the server at most every 60s AND immediately
// cleared when the app returns to foreground after that window, so a revoked
// admin loses access without restarting the app.
let guardCache = null;
let guardAt = 0;
let guardInflight = null;
export function clearGuardCache() { guardCache = null; guardAt = 0; guardInflight = null; }

export async function checkIsAdmin(options = {}) {
  const bypass = options.force === true;
  if (!bypass && guardCache && Date.now() - guardAt < GUARD_TTL_MS) return guardCache;
  if (!bypass && guardInflight) return guardInflight;
  guardInflight = runAdminCheck().then((res) => {
    guardCache = res;
    guardAt = Date.now();
    guardInflight = null;
    if (!res.ok) { guardCache = null; guardAt = 0; }
    return res;
  }, (err) => {
    guardInflight = null;
    return { ok: false, reason: 'ERROR', error: String(err?.message || err) };
  });
  return guardInflight;
}

async function runAdminCheck() {
  try {
    if (supabaseConfigError) return { ok: false, reason: 'NO_CONFIG', error: supabaseConfigError };
    const supabase = getSupabase();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) return { ok: false, reason: 'SESSION_ERROR', error: sessionError.message };
    const session = sessionData?.session;
    if (!session?.access_token || !session.user?.id) return { ok: false, reason: 'NO_SESSION' };

    const { data: authData, error: authError } = await supabase.auth.getUser(session.access_token);
    const authUser = authData?.user;
    if (authError || !authUser || authUser.id !== session.user.id) {
      await supabase.auth.signOut().catch(() => {});
      return { ok: false, reason: 'INVALID_TOKEN' };
    }
    if (!isAllowedEmail(authUser.email)) {
      await supabase.auth.signOut().catch(() => {});
      return { ok: false, reason: 'EMAIL_NOT_ALLOWED' };
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id,email,role,status')
      .eq('id', authUser.id)
      .maybeSingle();
    if (profileError) return { ok: false, reason: 'PROFILE_ERROR', error: profileError.message };
    const profileEmail = normalizedEmail(profile?.email || authUser.email);
    const statusOk = !profile?.status || profile.status === 'active' || profile.status === 'enabled';
    if (!profile || profile.id !== authUser.id || profile.role !== 'admin' || !statusOk || !isAllowedEmail(profileEmail)) {
      await supabase.auth.signOut().catch(() => {});
      return { ok: false, reason: 'NOT_ADMIN' };
    }

    // Access = account password + device biometric lock (AppLockGate).
    return { ok: true, user: profile, session };
  } catch (error) {
    const message = String(error?.message || error);
    if (/Network request failed|fetch/i.test(message)) {
      return { ok: false, reason: 'OFFLINE', error: 'لا يوجد اتصال بالسيرفر حالياً. حاول مرة أخرى.' };
    }
    return { ok: false, reason: 'ERROR', error: message };
  }
}

const RL_KEY = 'admin_login_attempts';
const RL_WINDOW_MS = 15 * 60 * 1000;
const RL_MAX = 5;
async function rlCheck(email) {
  try {
    const raw = await AsyncStorage.getItem(RL_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    const now = Date.now();
    const recent = arr.filter((a) => a.email === email && now - a.t < RL_WINDOW_MS && !a.ok);
    if (recent.length >= RL_MAX) throw new Error('تم تجاوز عدد المحاولات. حاول لاحقاً.');
  } catch (e) { if (String(e?.message || '').includes('تجاوز')) throw e; }
}
async function rlRecord(email, ok) {
  try {
    const raw = await AsyncStorage.getItem(RL_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    arr.push({ email, t: Date.now(), ok });
    const now = Date.now();
    const pruned = arr.filter((a) => now - a.t < RL_WINDOW_MS);
    await AsyncStorage.setItem(RL_KEY, JSON.stringify(pruned));
  } catch {}
}

export async function adminLogin(email, password) {
  const normalized = normalizedEmail(email);
  await rlCheck(normalized);
  if (supabaseConfigError) {
    const error = new Error(supabaseConfigError);
    error.code = 'NO_CONFIG';
    throw error;
  }
  if (!isAllowedEmail(normalized)) {
    rlRecord(normalized, false);
    const error = new Error('هذا البريد غير مخوّل لإدارة المنصة.');
    error.code = 'EMAIL_NOT_ALLOWED';
    throw error;
  }

  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalized,
    password: String(password || ''),
  });
  if (error) { rlRecord(normalized, false); throw error; }
  const token = data?.session?.access_token;
  if (!token || !data?.user?.id) {
    await supabase.auth.signOut().catch(() => {});
    rlRecord(normalized, false);
    throw new Error('تعذّر إنشاء جلسة دخول صالحة.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  const authUser = authData?.user;
  if (authError || !authUser || authUser.id !== data.user.id || !isAllowedEmail(authUser.email)) {
    await supabase.auth.signOut().catch(() => {});
    rlRecord(normalized, false);
    throw new Error('تعذّر التحقق من هوية حساب الإدارة.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id,email,role,status')
    .eq('id', authUser.id)
    .maybeSingle();
  if (profileError) {
    await supabase.auth.signOut().catch(() => {});
    rlRecord(normalized, false);
    throw profileError;
  }
  const profileEmail = normalizedEmail(profile?.email || authUser.email);
  const statusOk = !profile?.status || profile.status === 'active' || profile.status === 'enabled';
  if (!profile || profile.id !== authUser.id || profile.role !== 'admin' || !statusOk || !isAllowedEmail(profileEmail)) {
    await supabase.auth.signOut().catch(() => {});
    const error = new Error('الحساب لا يملك صلاحية إدارة نشطة في profiles.');
    error.code = 'NOT_ADMIN';
    rlRecord(normalized, false);
    throw error;
  }
  rlRecord(normalized, true);
  clearGuardCache();
  guardCache = { ok: true, user: profile, session: data.session };
  guardAt = Date.now();
  return { user: profile, session: data.session, token };
}

export async function adminLogout() {
  clearGuardCache();
  try {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    if (data?.session) await supabase.auth.signOut();
  } catch { /* still wipe local data */ }
  // Security: never keep admin pages on the device after logout.
  await clearAllCache();
}

export async function getSession() {
  try {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    return data.session || null;
  } catch {
    return null;
  }
}
