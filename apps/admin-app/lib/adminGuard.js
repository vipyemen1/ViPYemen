import { getSupabase, supabaseConfigError } from './supabaseClient';
import { clearTwoFactorVerified, getTwoFactorStatus, isTwoFactorVerified } from './twoFactor';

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

export async function checkIsAdmin() {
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
      .select('id,email,full_name,role,status')
      .eq('id', authUser.id)
      .maybeSingle();
    if (profileError) return { ok: false, reason: 'PROFILE_ERROR', error: profileError.message };
    if (!profile || profile.id !== authUser.id || profile.role !== 'admin' || profile.status !== 'active' || !isAllowedEmail(profile.email || authUser.email)) {
      await supabase.auth.signOut().catch(() => {});
      return { ok: false, reason: 'NOT_ADMIN' };
    }

    // Second factor is mandatory for every admin session.
    const status = await getTwoFactorStatus();
    if (status.authorized === false) {
      await supabase.auth.signOut().catch(() => {});
      return { ok: false, reason: 'NOT_ADMIN' };
    }
    if (status.enabled !== true) return { ok: false, reason: 'NEED_2FA_SETUP', user: profile, session };
    if (status.locked) return { ok: false, reason: 'NEED_2FA', user: profile, session, lockedUntil: status.locked_until || null };
    if (!(await isTwoFactorVerified(profile.id))) return { ok: false, reason: 'NEED_2FA', user: profile, session };

    return { ok: true, user: profile, session };
  } catch (error) {
    const message = String(error?.message || error);
    if (/Network request failed|fetch/i.test(message)) {
      return { ok: false, reason: 'OFFLINE', error: 'لا يوجد اتصال بالسيرفر حالياً. حاول مرة أخرى.' };
    }
    return { ok: false, reason: 'ERROR', error: message };
  }
}

export async function adminLogin(email, password) {
  if (supabaseConfigError) {
    const error = new Error(supabaseConfigError);
    error.code = 'NO_CONFIG';
    throw error;
  }
  const normalized = normalizedEmail(email);
  if (!isAllowedEmail(normalized)) {
    const error = new Error('هذا البريد غير مخوّل لإدارة المنصة.');
    error.code = 'EMAIL_NOT_ALLOWED';
    throw error;
  }

  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalized,
    password: String(password || ''),
  });
  if (error) throw error;
  const token = data?.session?.access_token;
  if (!token || !data?.user?.id) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error('تعذّر إنشاء جلسة دخول صالحة.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  const authUser = authData?.user;
  if (authError || !authUser || authUser.id !== data.user.id || !isAllowedEmail(authUser.email)) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error('تعذّر التحقق من هوية حساب الإدارة.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id,email,full_name,role,status')
    .eq('id', authUser.id)
    .maybeSingle();
  if (profileError) {
    await supabase.auth.signOut().catch(() => {});
    throw profileError;
  }
  if (!profile || profile.id !== authUser.id || profile.role !== 'admin' || profile.status !== 'active' || !isAllowedEmail(profile.email || authUser.email)) {
    await supabase.auth.signOut().catch(() => {});
    const error = new Error('الحساب لا يملك صلاحية إدارة نشطة في profiles.');
    error.code = 'NOT_ADMIN';
    throw error;
  }
  return { user: profile, session: data.session, token };
}

export async function adminLogout() {
  try {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    await clearTwoFactorVerified(data?.session?.user?.id);
    await supabase.auth.signOut();
  } catch {}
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
