import { getSupabase } from './supabaseClient';

export async function safeSelect(table, { select='*', filters=[], order, limit=50, single=false } = {}) {
  const sb = getSupabase();
  let q = sb.from(table).select(select);
  for (const f of filters) {
    if (f.op === 'eq') q = q.eq(f.col, f.val);
    if (f.op === 'neq') q = q.neq(f.col, f.val);
    if (f.op === 'in') q = q.in(f.col, f.val);
    if (f.op === 'gte') q = q.gte(f.col, f.val);
    if (f.op === 'lte') q = q.lte(f.col, f.val);
    if (f.op === 'ilike') q = q.ilike(f.col, f.val);
  }
  if (order) q = q.order(order.col, { ascending: !!order.ascending });
  if (limit) q = q.limit(limit);
  const res = single ? await q.maybeSingle() : await q;
  if (res.error) throw res.error;
  return res.data;
}

export async function safeInsert(table, payload) {
  const sb = getSupabase();
  const { data, error } = await sb.from(table).insert(payload).select().maybeSingle();
  if (error) throw error;
  return data;
}

export async function safeUpdate(table, id, patch) {
  const sb = getSupabase();
  const { data, error } = await sb.from(table).update(patch).eq('id', id).select().maybeSingle();
  if (error) throw error;
  return data;
}

export async function safeDelete(table, id) {
  const sb = getSupabase();
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) throw error;
  return true;
}
