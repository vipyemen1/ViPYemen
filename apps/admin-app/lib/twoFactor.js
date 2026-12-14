import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabase, supabaseConfigError } from './supabaseClient';

/**
 * Admin second factor (TOTP).
 *
 * The secret never leaves the database. The app only sends the 6-digit code to the
 * security-definer RPCs from migration 20261214_v630_2fa_archive_indexes.sql.
 * A verified marker is stored per admin user id; it is cleared on logout.
 */

const MARKER_PREFIX = 'vip-admin-2fa-verified:';

function configError() {
  if (!supabaseConfigError) return null;
  const error = new Error(supabaseConfigError);
  error.code = 'NO_CONFIG';
  return error;
}

async function rpc(name, args) {
  const configProblem = configError();
  if (configProblem) throw configProblem;
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc(name, args || {});
  if (error) {
    const failed = new Error(error.message || 'TWO_FACTOR_RPC_FAILED');
    failed.code = error.code;
    throw failed;
  }
  return data || {};
}

export async function getTwoFactorStatus() {
  return rpc('admin_2fa_status');
}

export async function startTwoFactorSetup() {
  return rpc('admin_2fa_setup');
}

export async function enableTwoFactor(code) {
  return rpc('admin_2fa_enable', { p_code: String(code || '').trim() });
}

export async function verifyTwoFactor(code) {
  return rpc('admin_2fa_verify', { p_code: String(code || '').trim() });
}

export async function disableTwoFactor(code) {
  return rpc('admin_2fa_disable', { p_code: String(code || '').trim() });
}

export async function markTwoFactorVerified(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.setItem(`${MARKER_PREFIX}${userId}`, String(Date.now()));
  } catch {}
}

export async function isTwoFactorVerified(userId) {
  if (!userId) return false;
  try {
    return (await AsyncStorage.getItem(`${MARKER_PREFIX}${userId}`)) != null;
  } catch {
    return false;
  }
}

export async function clearTwoFactorVerified(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.removeItem(`${MARKER_PREFIX}${userId}`);
  } catch {}
}
