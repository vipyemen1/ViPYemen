/**
 * Storage governor — Supabase side (independent of Convex).
 *
 * Runs daily from GitHub Actions. It removes:
 *   1. event_warehouse rows older than WAREHOUSE_RETENTION_DAYS (180 by default).
 *      The warehouse is a rebuildable archive; Convex remains the source of truth.
 *   2. public_cache generations older than the newest generation for each kind.
 *      This clears leftovers from an interrupted sync without touching the
 *      current public cache while Convex is unavailable.
 *
 * Safe to run repeatedly. Missing credentials are reported as a skip, not a
 * failure, so a fork without secrets keeps a green workflow. Secrets are never
 * printed.
 */

const DAY = 24 * 60 * 60 * 1000;

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function deriveUrlFromKey(key) {
  const parts = key.split(".");
  if (parts.length !== 3) return "";
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
    const ref = typeof payload?.ref === "string" ? payload.ref.trim() : "";
    return /^[a-z0-9]{10,40}$/.test(ref) ? `https://${ref}.supabase.co` : "";
  } catch {
    return "";
  }
}

async function request(base, key, path, init = {}) {
  const res = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text.slice(0, 200);
  }
  return { ok: res.ok, status: res.status, body, text };
}

async function pruneWarehouse(base, key, days) {
  const cutoff = Date.now() - days * DAY;
  let pruned = 0;
  for (let i = 0; i < 20; i++) {
    const res = await request(
      base,
      key,
      `event_warehouse?created_at=lt.${cutoff}&select=id&limit=1000`,
      { method: "DELETE", headers: { Prefer: "return=representation" } }
    );
    if (!res.ok) {
      return { pruned, error: `warehouse HTTP ${res.status}` };
    }
    const rows = Array.isArray(res.body) ? res.body : [];
    pruned += rows.length;
    if (rows.length < 1000) break;
  }
  return { pruned, error: null };
}

async function pruneCache(base, key) {
  const res = await request(
    base,
    key,
    "public_cache?select=kind,generation&order=generation.desc&limit=5000",
    { method: "GET" }
  );
  if (!res.ok) return { pruned: 0, error: `cache read HTTP ${res.status}` };

  const newest = new Map();
  for (const row of Array.isArray(res.body) ? res.body : []) {
    const kind = String(row?.kind || "");
    const generation = Number(row?.generation);
    if (!kind || !Number.isFinite(generation)) continue;
    if (!newest.has(kind) || generation > newest.get(kind)) newest.set(kind, generation);
  }

  let pruned = 0;
  for (const [kind, generation] of newest) {
    const del = await request(
      base,
      key,
      `public_cache?kind=eq.${encodeURIComponent(kind)}&generation=lt.${generation}&select=cache_key&limit=1000`,
      { method: "DELETE", headers: { Prefer: "return=representation" } }
    );
    if (!del.ok) return { pruned, error: `cache prune HTTP ${del.status}` };
    pruned += Array.isArray(del.body) ? del.body.length : 0;
  }
  return { pruned, error: null };
}

async function main() {
  const key = env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_KEY");
  const explicit = env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL").replace(/\/+$/, "");
  const base = explicit || deriveUrlFromKey(key);
  if (!key || !base) {
    console.log(JSON.stringify({ ok: false, skipped: true, reason: "supabase_not_configured" }));
    return;
  }

  const days = Math.min(
    Math.max(Number(env("WAREHOUSE_RETENTION_DAYS") || 180) || 180, 30),
    730
  );
  const warehouse = await pruneWarehouse(base, key, days);
  const cache = await pruneCache(base, key);

  console.log(
    JSON.stringify({
      ok: !warehouse.error && !cache.error,
      warehousePruned: warehouse.pruned,
      warehouseRetentionDays: days,
      cachePruned: cache.pruned,
      errors: [warehouse.error, cache.error].filter(Boolean),
    })
  );
  if (warehouse.error || cache.error) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error?.message || error).slice(0, 200) }));
  process.exitCode = 1;
});
