#!/usr/bin/env node
/**
 * Consolidated platform cleanup (service role only).
 * Deletes: ingest_logs > 30 days, expired public_cache generations,
 * event_warehouse older than WAREHOUSE_RETENTION_DAYS (default 180),
 * archived ads/offers after 7 days, and runs the listing lifecycle.
 */
const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.log('CLEANUP_SKIP: missing SUPABASE_URL/EXPO_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(0);
}

const days = Math.min(Math.max(Number(process.env.WAREHOUSE_RETENTION_DAYS || 180) || 180, 30), 730);
const endpoint = `${url.replace(/\/$/, '')}/rest/v1/rpc/cleanup_platform_lifecycle`;
const res = await fetch(endpoint, {
  method: 'POST',
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ p_warehouse_days: days }),
});
const text = await res.text();
if (!res.ok) {
  console.error('CLEANUP_ERROR:', res.status, text.slice(0, 500));
  process.exit(0);
}
console.log('CLEANUP_OK:', text.slice(0, 500));
