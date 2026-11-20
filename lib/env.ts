/**
 * Server-side configuration resolution — ViP Yemen.
 *
 * Every value comes from the hosting environment; nothing is hardcoded and no
 * secret is ever logged. Two Supabase URL sources are supported because a
 * stale `SUPABASE_URL` in a hosting dashboard must never take the database
 * offline: the explicit URL and the project ref embedded in the service key.
 *
 * This module is server-only (Vercel functions / scripts). It is never imported
 * by the browser bundle.
 */

export function env(...names: string[]): string {
  for (const name of names) {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Extract the project ref from a legacy Supabase JWT without logging it. */
function projectRefFromKey(key: string): string {
  const parts = key.split(".");
  if (parts.length !== 3) return "";
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as {
      ref?: unknown;
    };
    const ref = typeof payload?.ref === "string" ? payload.ref.trim() : "";
    return /^[a-z0-9]{10,40}$/.test(ref) ? ref : "";
  } catch {
    return "";
  }
}

export interface SupabaseTarget {
  url: string;
  key: string;
}

/** Ordered Supabase candidates (explicit URL first, then the key's project). */
export function supabaseTargets(): SupabaseTarget[] {
  const key = env(
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SERVICE_ROLE",
    "SUPABASE_SERVICE_KEY",
    "SUPABASE_ANON_KEY",
    "VITE_SUPABASE_ANON_KEY"
  );
  if (!key) return [];

  const explicit = env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL").replace(
    /\/+$/,
    ""
  );
  const ref = projectRefFromKey(key);
  const urls = [...new Set([explicit, ref ? `https://${ref}.supabase.co` : ""])].filter((url) =>
    /^https:\/\//.test(url)
  );
  return urls.map((url) => ({ url, key }));
}

export interface RedisTarget {
  url: string;
  token: string;
}

/** Upstash Redis (also accepts Vercel KV variable names). */
export function redisConfig(): RedisTarget | null {
  const url = env("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL").replace(/\/+$/, "");
  const token = env("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  return url && token ? { url, token } : null;
}

/** Canonical public origin of the platform (used by scripts and links). */
export function siteUrl(): string {
  return env("SITE_URL", "VITE_SITE_URL", "VITE_FINAL_DOMAIN") || "https://vi-p-yemen.vercel.app";
}

/** Structured server log — never includes secrets. */
export function logError(scope: string, message: string, extra?: Record<string, unknown>): void {
  const payload = extra ? ` ${JSON.stringify(extra)}` : "";
  console.error(`[${scope}] ${message}${payload}`);
}
