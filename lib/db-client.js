/**
 * ViP Yemen — Dual-mode data client (server only).
 *
 * Chain of trust:
 *   1) PocketBase on this computer (primary, 2000ms budget)
 *   2) PocketBase on Render      (permanent cloud copy, 2000ms budget)
 *   3) Supabase                  (last-resort fallback, never fails the caller)
 *
 * Rules enforced here:
 *  - Configuration comes from process.env only; no key is ever logged, printed
 *    or embedded in an error message.
 *  - Every network call has a hard timeout, so a dead target costs at most the
 *    budget above and never hangs the request.
 *  - Reads never throw: they return `null` and the caller decides the fallback.
 *  - On serverless hosts (Vercel) the "local" target is skipped, because
 *    127.0.0.1 there is the function sandbox, not the owner's computer.
 */

const DEFAULT_TIMEOUT_MS = 2000;
const HEALTH_TIMEOUT_MS = 1200;
const LOCAL_FALLBACK_URL = "http://127.0.0.1:8090";
// نسخة Render الرسمية (خدمة vi-p-yemen-v3). عنوان عام وليس سراً، ويُستخدم فقط
// عند غياب POCKETBASE_RENDER_URL في البيئة. عطّله بـPOCKETBASE_REMOTE_DISABLED=1.
const REMOTE_FALLBACK_URL = "https://vi-p-yemen-v3.onrender.com";
const AUTH_TTL_MS = 20 * 60 * 60 * 1000;

/** Read the first non-empty environment value among `names`. */
export function env(...names) {
  for (const name of names) {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function isServerless() {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY ||
      process.env.CF_PAGES
  );
}

/** Structured one-line log; never pass secrets in `extra`. */
export function logEvent(scope, message, extra = {}) {
  try {
    console.error(JSON.stringify({ time: new Date().toISOString(), scope, message, ...extra }));
  } catch {
    /* logging must never break a request */
  }
}

function trimUrl(url) {
  return String(url ?? "").trim().replace(/\/+$/, "");
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "invalid";
  }
}

// ── PocketBase targets ──────────────────────────────────────────────────────

/**
 * Ordered PocketBase candidates. `local` is implicit on a normal machine and
 * never on a serverless host; `render` requires POCKETBASE_RENDER_URL (or the
 * generic aliases) to be present in the environment.
 */
export function pocketBaseTargets() {
  const targets = [];
  const configuredLocal = trimUrl(env("POCKETBASE_LOCAL_URL"));
  if (configuredLocal) {
    targets.push({ name: "local", url: configuredLocal });
  } else if (!isServerless()) {
    targets.push({ name: "local", url: LOCAL_FALLBACK_URL });
  }

  const disabled = ["1", "true", "yes"].includes(String(process.env.POCKETBASE_REMOTE_DISABLED ?? "").toLowerCase());
  const remote = disabled
    ? ""
    : trimUrl(
        env("POCKETBASE_RENDER_URL", "POCKETBASE_URL", "VITE_POCKETBASE_URL", "POCKETBASE_URL_REMOTE")
      ) || REMOTE_FALLBACK_URL;
  if (remote) targets.push({ name: "render", url: remote });

  const seen = new Set();
  return targets.filter((target) => {
    if (!/^https?:\/\//.test(target.url)) return false;
    if (seen.has(target.url)) return false;
    seen.add(target.url);
    return true;
  });
}

// ── Supabase configuration ──────────────────────────────────────────────────

/** Derive the project URL from a legacy service-role JWT without logging it. */
function deriveSupabaseUrl(key) {
  const parts = String(key).split(".");
  if (parts.length !== 3) return "";
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
    const ref = typeof payload?.ref === "string" ? payload.ref.trim() : "";
    return /^[a-z0-9]{10,40}$/.test(ref) ? `https://${ref}.supabase.co` : "";
  } catch {
    return "";
  }
}

export function supabaseConfig() {
  const key = env(
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SERVICE_ROLE",
    "SUPABASE_SERVICE_KEY",
    "SUPABASE_ANON_KEY",
    "VITE_SUPABASE_ANON_KEY"
  );
  if (!key) return null;

  const explicit = trimUrl(env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL"));
  const derived = deriveSupabaseUrl(key);
  const urls = [...new Set([explicit, derived].filter((url) => /^https:\/\//.test(url)))];
  return urls.length ? { urls, key } : null;
}

// ── HTTP plumbing ───────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(url, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  if (!response.ok) {
    // Body is truncated and returned only as a diagnostic; never a credential.
    throw new Error(`HTTP ${response.status}${text ? `: ${text.slice(0, 140)}` : ""}`);
  }
  return text ? JSON.parse(text) : null;
}

async function withRetry(task, attempts = 2) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await sleep(80 * (attempt + 1));
    }
  }
  throw lastError;
}

// ── PocketBase I/O ──────────────────────────────────────────────────────────

const authCache = new Map();

/** Admin token for write/sync paths. Reads of public collections need none. */
export async function pocketBaseToken(base, timeoutMs = 4000) {
  const email = env("POCKETBASE_ADMIN_EMAIL", "PB_ADMIN_EMAIL", "POCKETBASE_EMAIL");
  const password = env("POCKETBASE_ADMIN_PASSWORD", "PB_ADMIN_PASSWORD", "POCKETBASE_PASSWORD");
  if (!email || !password) return "";

  const cached = authCache.get(base);
  if (cached && cached.expiresAt > Date.now()) return cached.token;

  // PocketBase ≥0.23 uses _superusers; older releases expose /api/admins.
  for (const path of ["/api/collections/_superusers/auth-with-password", "/api/admins/auth-with-password"]) {
    try {
      const data = await withRetry(
        () =>
          request(
            `${base}${path}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ identity: email, password }),
            },
            timeoutMs
          ),
        1
      );
      const token = typeof data?.token === "string" ? data.token : "";
      if (token) {
        authCache.set(base, { token, expiresAt: Date.now() + AUTH_TTL_MS });
        return token;
      }
    } catch {
      /* try the next auth route */
    }
  }

  logEvent("pocketbase", "admin auth failed", { host: safeHost(base) });
  return "";
}

/** One PocketBase request with timeout + single retry. */
export async function pocketBaseRequest(base, path, options = {}) {
  const { method = "GET", body, timeoutMs = DEFAULT_TIMEOUT_MS, auth = false } = options;
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = await pocketBaseToken(base, Math.max(timeoutMs, 4000));
    if (token) headers.Authorization = token;
  }

  return withRetry(
    () =>
      request(
        `${base}${path}`,
        { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
        timeoutMs
      ),
    2
  );
}

function parseMaybeJson(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isoDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

// ── Public reads (reading chain) ────────────────────────────────────────────

/**
 * Read public payloads for a kind/category from the first healthy PocketBase.
 * Returns `null` when no PocketBase target answered, so the caller can fall
 * back to Supabase. An empty collection is NOT treated as a hit: during
 * migration Supabase may still hold the complete dataset.
 */
export async function listPublicRows({ kind, category = "", limit = 500, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!kind) return null;
  const perPage = Math.min(Math.max(Number(limit) || 500, 1), 500);
  const safeKind = String(kind).replace(/['"\\]/g, "");
  const safeCategory = String(category).replace(/['"\\]/g, "");
  const filter = safeCategory
    ? `(kind='${safeKind}' && category='${safeCategory}')`
    : `(kind='${safeKind}')`;
  const query = new URLSearchParams({ filter, perPage: String(perPage), skipTotal: "1" });

  for (const target of pocketBaseTargets()) {
    try {
      const data = await pocketBaseRequest(
        target.url,
        `/api/collections/public_cache/records?${query.toString()}`,
        { timeoutMs }
      );
      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length === 0) {
        logEvent("pocketbase", "empty public_cache", { target: target.name, kind });
        continue;
      }

      const rows = items.map((record) => parseMaybeJson(record?.payload)).filter(Boolean);
      if (rows.length === 0) continue;

      let updatedAt = null;
      for (const record of items) {
        const stamp = isoDate(record?.updated);
        if (stamp && (!updatedAt || stamp > updatedAt)) updatedAt = stamp;
      }

      logEvent("pocketbase", "public rows served", {
        target: target.name,
        kind,
        count: rows.length,
      });
      return {
        rows,
        updatedAt,
        source: `pocketbase:${target.name}`,
        host: safeHost(target.url),
      };
    } catch (error) {
      logEvent("pocketbase", "target unreachable", {
        target: target.name,
        host: safeHost(target.url),
        reason: String(error?.message ?? error).slice(0, 120),
      });
    }
  }

  return null;
}

/** List records of any collection (used by the sync worker). */
export async function pocketBaseList(collection, { filter = "", sort = "", perPage = 200 } = {}) {
  const errors = [];
  for (const target of pocketBaseTargets()) {
    try {
      const query = new URLSearchParams({ perPage: String(Math.min(perPage, 500)), skipTotal: "1" });
      if (filter) query.set("filter", filter);
      if (sort) query.set("sort", sort);
      const data = await pocketBaseRequest(
        target.url,
        `/api/collections/${encodeURIComponent(collection)}/records?${query.toString()}`,
        { timeoutMs: 8000, auth: true }
      );
      return { items: Array.isArray(data?.items) ? data.items : [], target };
    } catch (error) {
      errors.push({ target: target.name, reason: String(error?.message ?? error).slice(0, 100) });
    }
  }
  logEvent("pocketbase", "list failed on every target", { collection, errors });
  return null;
}

/** Create or update a PocketBase record, matched by external_id when given. */
export async function pocketBaseUpsert(collection, record, externalId, timeoutMs = 8000) {
  for (const target of pocketBaseTargets()) {
    try {
      const token = await pocketBaseToken(target.url);
      if (!token) return null;

      if (externalId) {
        const query = new URLSearchParams({ filter: `external_id='${String(externalId).replace(/'/g, "")}'`, perPage: "1" });
        const found = await pocketBaseRequest(
          target.url,
          `/api/collections/${encodeURIComponent(collection)}/records?${query.toString()}`,
          { timeoutMs, auth: true }
        );
        const existing = found?.items?.[0];
        if (existing?.id) {
          return await pocketBaseRequest(
            target.url,
            `/api/collections/${encodeURIComponent(collection)}/records/${existing.id}`,
            { method: "PATCH", body: record, timeoutMs, auth: true }
          );
        }
      }

      return await pocketBaseRequest(
        target.url,
        `/api/collections/${encodeURIComponent(collection)}/records`,
        { method: "POST", body: { ...record, ...(externalId ? { external_id: externalId } : {}) }, timeoutMs, auth: true }
      );
    } catch (error) {
      logEvent("pocketbase", "upsert failed", {
        collection,
        target: target.name,
        reason: String(error?.message ?? error).slice(0, 120),
      });
    }
  }
  return null;
}

// ── Supabase I/O (last resort) ──────────────────────────────────────────────

function assertSelect(select) {
  const value = String(select ?? "").trim();
  if (!value || value === "*" || value.includes("*,*")) {
    throw new Error("select must list explicit columns");
  }
  return value;
}

export async function supabaseSelect(table, { select, params = {}, timeoutMs = 6000 } = {}) {
  const config = supabaseConfig();
  if (!config) return null;
  const columns = assertSelect(select);
  const query = new URLSearchParams({ select: columns, ...params });

  for (const base of config.urls) {
    try {
      const rows = await withRetry(
        () =>
          request(
            `${base}/rest/v1/${encodeURIComponent(table)}?${query.toString()}`,
            {
              headers: {
                apikey: config.key,
                Authorization: `Bearer ${config.key}`,
                Accept: "application/json",
              },
            },
            timeoutMs
          ),
        2
      );
      if (Array.isArray(rows)) return { rows, host: safeHost(base) };
    } catch (error) {
      logEvent("supabase", "select failed", {
        table,
        host: safeHost(base),
        reason: String(error?.message ?? error).slice(0, 120),
      });
    }
  }
  return null;
}

export async function supabaseUpsert(table, rows, { onConflict = "external_id", timeoutMs = 8000 } = {}) {
  const config = supabaseConfig();
  if (!config || !Array.isArray(rows) || rows.length === 0) return false;
  const query = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : "";

  for (const base of config.urls) {
    try {
      await withRetry(
        () =>
          request(
            `${base}/rest/v1/${encodeURIComponent(table)}${query}`,
            {
              method: "POST",
              headers: {
                apikey: config.key,
                Authorization: `Bearer ${config.key}`,
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates,return=minimal",
              },
              body: JSON.stringify(rows),
            },
            timeoutMs
          ),
        2
      );
      return true;
    } catch (error) {
      logEvent("supabase", "upsert failed", {
        table,
        host: safeHost(base),
        reason: String(error?.message ?? error).slice(0, 120),
      });
    }
  }
  return false;
}

// ── Health ──────────────────────────────────────────────────────────────────

/** Probe every configured target. Safe to expose in /api/health. */
export async function probeTargets() {
  const result = { pocketbase: {}, supabase: "not_configured" };

  for (const target of pocketBaseTargets()) {
    try {
      const data = await request(`${target.url}/api/health`, {}, HEALTH_TIMEOUT_MS);
      result.pocketbase[target.name] = data?.code === 200 ? "ok" : "degraded";
    } catch {
      result.pocketbase[target.name] = "unreachable";
    }
  }

  const config = supabaseConfig();
  if (config) {
    try {
      await request(
        `${config.urls[0]}/rest/v1/public_cache?select=cache_key&limit=1`,
        {
          headers: {
            apikey: config.key,
            Authorization: `Bearer ${config.key}`,
            Accept: "application/json",
          },
        },
        5000
      );
      result.supabase = "ok";
    } catch {
      result.supabase = "unreachable";
    }
  }

  return result;
}
