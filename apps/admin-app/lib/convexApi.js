/**
 * Convex HTTP client for the admin app (no WebView, direct API calls).
 * Uses the same Convex deployment as the user-facing app.
 */
const FALLBACK_CONVEX_URL = 'https://necessary-whale-126.convex.cloud';

export function getConvexUrl() {
  const raw = (process.env.EXPO_PUBLIC_CONVEX_URL || '').trim();
  if (raw && /^https:\/\/[a-z0-9-]+\.convex\.(cloud|site)$/i.test(raw)) return raw;
  return FALLBACK_CONVEX_URL;
}

async function post(path, body) {
  const url = getConvexUrl().replace(/\/$/, '') + path;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) {
    const msg = json?.errorMessage || json?.message || json?.error || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = json;
    throw err;
  }
  return json;
}

export async function convexQuery(name, args = {}) {
  const out = await post('/api/query', { path: name, args, format: 'json' });
  return out?.value ?? out;
}

export async function convexMutation(name, args = {}) {
  const out = await post('/api/mutation', { path: name, args, format: 'json' });
  return out?.value ?? out;
}

export async function convexAction(name, args = {}) {
  const out = await post('/api/action', { path: name, args, format: 'json' });
  return out?.value ?? out;
}
