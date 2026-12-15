/**
 * Shared helpers for the ported admin screens (STEP 2/STEP 3).
 * Real Supabase tables only; no fake success.
 */
import { Alert } from 'react-native';
import { checkIsAdmin } from './adminGuard';
import { getSupabase } from './supabaseClient';

export async function requireAdmin() {
  const r = await checkIsAdmin();
  if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
  return r.user;
}

export const nowIso = () => new Date().toISOString();

export function fmtDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

export function showError(e) {
  Alert.alert('خطأ', String(e?.message || e));
}

export function statusColor(status) {
  const s = String(status || '').toLowerCase();
  if (['active', 'published', 'confirmed', 'sent', 'completed', 'paid', 'settled', 'hired', 'subscribed', 'signed', 'accepted', 'converted'].includes(s)) return C_OK();
  if (['pending', 'pending_review', 'reviewing', 'new', 'draft', 'suggested', 'scheduled', 'in_progress'].includes(s)) return C_WARN();
  if (['rejected', 'blocked', 'void', 'failed', 'bounced', 'cancelled', 'unreachable', 'no_answer'].includes(s)) return C_BAD();
  if (['archived', 'paused', 'stopped', 'unsubscribed'].includes(s)) return C_MUTED();
  return C_INFO();
}

// Small indirection so this file does not depend on the theme at import time.
let THEME = null;
function theme() {
  if (!THEME) THEME = require('./ui').C;
  return THEME;
}
const C_OK = () => theme().success;
const C_WARN = () => theme().warning;
const C_BAD = () => theme().danger;
const C_MUTED = () => theme().textMuted;
const C_INFO = () => theme().sky || theme().goldText;

export async function fetchRows(table, { select = '*', order = 'created_at', limit = 500, filters = [] } = {}) {
  const sb = getSupabase();
  let q = sb.from(table).select(select);
  for (const f of filters) {
    if (f.op === 'eq') q = q.eq(f.col, f.val);
    if (f.op === 'in') q = q.in(f.col, f.val);
    if (f.op === 'is') q = q.is(f.col, f.val);
  }
  if (order) q = q.order(order, { ascending: false });
  if (limit) q = q.limit(limit);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function patchRow(table, id, patch) {
  await requireAdmin();
  const sb = getSupabase();
  const { error } = await sb.from(table).update({ ...patch, updated_at: nowIso() }).eq('id', id);
  if (error) throw error;
  return true;
}

export async function insertRow(table, payload) {
  await requireAdmin();
  const sb = getSupabase();
  const { data, error } = await sb.from(table).insert(payload).select().maybeSingle();
  if (error) throw error;
  return data;
}

export async function removeRow(table, id) {
  await requireAdmin();
  const sb = getSupabase();
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) throw error;
  return true;
}

export function confirmDelete(title, message, onConfirm) {
  Alert.alert(title, message, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: onConfirm },
  ]);
}
