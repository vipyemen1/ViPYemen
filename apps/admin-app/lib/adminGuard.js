import { Platform } from 'react-native';
import { getSupabase, supabaseConfigError } from './supabaseClient';

export function getConfigError() {
  return supabaseConfigError;
}

export async function checkIsAdmin() {
  try {
    if (supabaseConfigError) return { ok: false, reason: 'NO_CONFIG', error: supabaseConfigError };
    const supabase = getSupabase();
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) return { ok: false, reason: 'SESSION_ERROR', error: error.message };
    if (!session?.user) return { ok: false, reason: 'NO_SESSION' };

    const { data: profile, error: pErr } = await supabase
      .from('profiles')
      .select('id,email,name,role,status')
      .eq('id', session.user.id)
      .maybeSingle();

    if (pErr) {
      const msg = String(pErr.message || pErr);
      if (msg.includes('schema cache') || msg.includes("Could not find the table") || pErr.code === 'PGRST205' || pErr.code === '42P01') {
        return { ok: false, reason: 'PROFILE_ERROR', error: 'جدول profiles غير موجود/غير محدث في Supabase. طبّق supabase/migrations/20261205000000_v6280_init.sql ثم نفّذ: NOTIFY pgrst, \'reload schema\';' };
      }
      return { ok: false, reason: 'PROFILE_ERROR', error: msg };
    }
    if (!profile || profile.role !== 'admin' || profile.status !== 'active') {
      await supabase.auth.signOut();
      return { ok: false, reason: 'NOT_ADMIN' };
    }
    return { ok: true, user: profile, session };
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes('Network request failed') || msg.toLowerCase().includes('fetch')) {
      return { ok: false, reason: 'OFFLINE', error: 'لا يوجد اتصال بالسيرفر حالياً. حاول مرة أخرى.' };
    }
    return { ok: false, reason: 'ERROR', error: msg };
  }
}

export async function adminLogin(email, password) {
  if (supabaseConfigError) {
    const err = new Error(supabaseConfigError);
    err.code = 'NO_CONFIG';
    throw err;
  }
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || '').trim(),
    password: String(password || ''),
  });
  if (error) throw error;
  const user = data?.user;
  if (!user) throw new Error('NO_USER');

  const { data: profile, error: pErr } = await supabase
    .from('profiles')
    .select('id,email,name,role,status')
    .eq('id', user.id)
    .maybeSingle();
  if (pErr) {
    const msg = String(pErr.message || pErr);
    if (msg.includes('schema cache') || msg.includes("Could not find the table") || pErr.code === 'PGRST205' || pErr.code === '42P01') {
      const e = new Error('جدول profiles غير موجود في Supabase أو الكاش غير محدث. طبّق migration ثم نفّذ NOTIFY pgrst, \'reload schema\';');
      e.code = 'PROFILES_TABLE_MISSING';
      throw e;
    }
    throw pErr;
  }
  if (!profile || profile.role !== 'admin') {
    await supabase.auth.signOut();
    const err = new Error('NOT_ADMIN');
    err.code = 'NOT_ADMIN';
    throw err;
  }
  return { user: profile, session: data.session };
}

export async function adminLogout() {
  try { const supabase = getSupabase(); await supabase.auth.signOut(); } catch {}
}

export async function getSession() {
  try { const supabase = getSupabase(); const { data } = await supabase.auth.getSession(); return data.session || null; } catch { return null; }
}
