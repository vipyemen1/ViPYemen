#!/usr/bin/env node
/**
 * Server-side lifecycle cleanup (uses service role key from CI secrets only).
 * Never expose service role key to client apps.
 */
const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.log('CLEANUP_SKIP: missing SUPABASE_URL/EXPO_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(0);
}

const endpoint = `${url.replace(/\/$/, '')}/rest/v1/rpc/cleanup_ads_offers_lifecycle`;
const res = await fetch(endpoint, {
  method: 'POST',
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  },
  body: '{}',
});
const text = await res.text();
if (!res.ok) {
  console.error('CLEANUP_ERROR:', res.status, text.slice(0, 500));
  // Don't fail workflow when migration/function not applied yet.
  process.exit(0);
}
console.log('CLEANUP_OK:', text.slice(0, 500));
