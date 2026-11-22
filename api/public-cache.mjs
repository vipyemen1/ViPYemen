/**
 * Supabase-first public read endpoint (Vercel serverless function).
 *
 * The service-role key never leaves the server. This endpoint exposes ONLY the
 * public_cache table, which contains the same public payloads the Convex API
 * already returns. It is intentionally read-only and whitelists kind/category.
 *
 * Optional Redis: when UPSTASH_REDIS_REST_URL/TOKEN (or Vercel KV's
 * KV_REST_API_URL/TOKEN) are configured, responses are cached for 60 seconds.
 * Without Redis the function still works and relies on the CDN cache header.
 *
 * Dual-mode: when a PocketBase API URL exists in the environment (Render copy or
 * a public tunnel to the owner's computer), it is tried first with a 2000ms
 * budget; Supabase remains the last-resort fallback. With no PocketBase URL the
 * behaviour is exactly the previous Supabase-first path.
 */

import { listPublicRows } from "../lib/db-client.js";

/**
 * Per-IP rate limit shared across instances when Redis is available, with a
 * per-instance fallback. One pipeline = one HTTP request, so the free plan's
 * command allowance is respected even under traffic bursts.
 */
const RATE_LIMIT = 120;
const RATE_WINDOW_SECONDS = 60;
const rateBuckets = new Map();

// ── حماية الخطة المجانية ──────────────────────────────────────────────────
// إن كان توكن Upstash للقراءة فقط (NOPERM) فلا معنى لإرسال أمر كتابة مع كل
// طلب: نوقف محاولات الكتابة 5 دقائق في هذه النسخة ونخدم من ذاكرة العملية.
const REDIS_DENIED_COOLDOWN_MS = 5 * 60 * 1000;
let redisDeniedUntil = 0;
let redisDeniedLogged = false;

// بعد فشل PocketBase نتوقف عن محاولته دقيقة كاملة بدل إضافة 2 ثانية لكل طلب.
const POCKETBASE_SKIP_MS = 60 * 1000;
let pocketBaseSkipUntil = 0;

function redisWritable() {
  return Date.now() >= redisDeniedUntil;
}

function noteRedisError(message) {
  if (!String(message).includes("NOPERM")) return;
  redisDeniedUntil = Date.now() + REDIS_DENIED_COOLDOWN_MS;
  if (redisDeniedLogged) return;
  redisDeniedLogged = true;
  console.error("[public-cache] Upstash token is read-only — writes paused for 5m");
}

// ذاكرة قصيرة العمر داخل النسخة: تحمي Supabase عندما يتعذر الكاش المشترك.
const MEMORY_TTL_MS = 30_000;
const MEMORY_MAX_ENTRIES = 200;
const memoryCache = new Map();

function memoryGet(key) {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.body;
}

function memorySet(key, body) {
  if (memoryCache.size >= MEMORY_MAX_ENTRIES) memoryCache.clear();
  memoryCache.set(key, { body, expiresAt: Date.now() + MEMORY_TTL_MS });
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = String(raw ?? "").split(",")[0].trim();
  return first || String(req.headers["x-real-ip"] ?? "") || "unknown";
}

async function rateLimit(redis, identifier) {
  const key = `vip:v1:rl:${identifier}`;
  if (redis && redisWritable()) {
    try {
      const res = await fetch(`${redis.url}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, RATE_WINDOW_SECONDS, "NX"],
        ]),
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const body = await res.json();
        if (body?.[0]?.error) noteRedisError(body[0].error);
        const count = Number(body?.[0]?.result ?? 0);
        if (Number.isFinite(count) && count > 0) {
          return { ok: count <= RATE_LIMIT, remaining: Math.max(0, RATE_LIMIT - count) };
        }
      }
    } catch {
      /* fall through to the in-memory bucket */
    }
  }

  const now = Date.now();
  const bucket = rateBuckets.get(identifier);
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size > 5000) rateBuckets.clear();
    rateBuckets.set(identifier, { count: 1, resetAt: now + RATE_WINDOW_SECONDS * 1000 });
    return { ok: true, remaining: RATE_LIMIT - 1 };
  }
  bucket.count += 1;
  return { ok: bucket.count <= RATE_LIMIT, remaining: Math.max(0, RATE_LIMIT - bucket.count) };
}

const KINDS = new Set(["submission", "offer", "ad", "release"]);
const CATEGORIES = new Set(["jobs", "real_estate", "emarket", "software"]);
const ALLOWED_KINDS = [...KINDS].join(",");

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Derive the project URL from a legacy service-role JWT without logging it. */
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

function redisConfig() {
  const url = env("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL").replace(/\/+$/, "");
  const token = env("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  return url && token ? { url, token } : null;
}

// JSON command form (same transport as the rate-limit pipeline) — the path
// form silently failed to persist on this Upstash instance.
async function redisCommand(redis, args) {
  // /pipeline is the transport already proven to work for the rate limiter.
  const res = await fetch(`${redis.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${redis.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([args]),
    signal: AbortSignal.timeout(1500),
  });
  if (!res.ok) {
    redis.lastStatus = res.status;
    return null;
  }
  const data = await res.json();
  const entry = Array.isArray(data) ? data[0] : null;
  if (entry?.error) {
    redis.lastError = String(entry.error).slice(0, 40);
    noteRedisError(entry.error);
  }
  return entry ? (entry.result ?? null) : null;
}

async function redisGet(redis, key) {
  if (!redisWritable()) return null;
  try {
    const raw = await redisCommand(redis, ["GET", key]);
    if (typeof raw !== "string" || raw.length === 0) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function redisSet(redis, key, value) {
  if (!redisWritable()) return false;
  try {
    const payload = JSON.stringify(value);
    if (payload.length > 25_000) return false;
    const result = await redisCommand(redis, ["SET", key, payload, "EX", 60]);
    if (result === "OK") return true;
    redis.lastError = redis.lastError || `status_${redis.lastStatus ?? "?"}`;
    return false;
  } catch {
    /* cache is best-effort — never fail the read because Redis is down */
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Accept-Encoding");

  if (req.method !== "GET") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }

  const kind = String(req.query?.kind ?? "").trim();
  const category = String(req.query?.category ?? "").trim();
  if (!KINDS.has(kind) || (category && !CATEGORIES.has(category))) {
    res.status(400).json({ error: "invalid_kind", allowed: ALLOWED_KINDS });
    return;
  }

  const limit = await rateLimit(redisConfig(), clientIp(req));
  res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
  if (!limit.ok) {
    res.setHeader("Retry-After", String(RATE_WINDOW_SECONDS));
    res.status(429).json({ error: "rate_limited" });
    return;
  }

  const key =
    env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_KEY") ||
    "";
  const explicitUrl = env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL")
    .replace(/\/+$/, "");
  const derivedUrl = deriveUrlFromKey(key);
  // A stale SUPABASE_URL in hosting must not disable the replica: probe the
  // explicit URL first, then the project ref embedded in the service key.
  const candidates = [...new Set([explicitUrl, derivedUrl].filter((u) => /^https:\/\//.test(u)))];

  const redis = redisConfig();
  const redisKey = `vip:v1:cache:public:${kind}:${category || "all"}`;
  if (redis) {
    const cached = await redisGet(redis, redisKey);
    if (cached && Array.isArray(cached.rows)) {
      res.setHeader("X-Cache", "HIT");
      res.status(200).json(cached);
      return;
    }
  }

  // طبقة الذاكرة داخل النسخة: تمنع ضرب Supabase مع كل طلب عندما يتعذر الكاش
  // المشترك (توكن للقراءة فقط أو عطل Upstash).
  const memoryCached = memoryGet(redisKey);
  if (memoryCached) {
    res.setHeader("X-Cache", "MEMORY");
    res.status(200).json(memoryCached);
    return;
  }

  // ── الطبقة الأولى: PocketBase (محلي عبر نفق عام أو نسخة Render) ──────────
  const pocketBaseUrl = env(
    "POCKETBASE_RENDER_URL",
    "POCKETBASE_URL",
    "POCKETBASE_LOCAL_URL"
  );
  if (pocketBaseUrl && Date.now() >= pocketBaseSkipUntil) {
    const pocketBase = await listPublicRows({ kind, category, limit: 500 });
    if (pocketBase && pocketBase.rows.length > 0) {
      const body = {
        rows: pocketBase.rows,
        updatedAt: pocketBase.updatedAt,
        source: pocketBase.source,
        host: pocketBase.host,
      };
      const cachedRedis = redis ? await redisSet(redis, redisKey, body) : false;
      memorySet(redisKey, body);
      res.setHeader("X-Source", body.source);
      res.setHeader("X-Cache", cachedRedis ? "MISS" : "BYPASS");
      res.status(200).json(body);
      return;
    }
    if (!pocketBase) pocketBaseSkipUntil = Date.now() + POCKETBASE_SKIP_MS;
  }

  if (!key || candidates.length === 0) {
    res.status(503).json({ error: "supabase_not_configured" });
    return;
  }

  const params = new URLSearchParams({
    select: "payload,updated_at",
    kind: `eq.${kind}`,
    limit: "500",
  });
  if (category) params.set("category", `eq.${category}`);

  const failures = [];
  for (const url of candidates) {
    let host = "invalid";
    try {
      host = new URL(url).host;
    } catch {
      /* keep redacted placeholder */
    }
    try {
      const upstream = await fetch(`${url}/rest/v1/public_cache?${params.toString()}`, {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!upstream.ok) {
        await upstream.text();
        failures.push({ host, status: upstream.status });
        continue;
      }

      const rows = await upstream.json();
      const payloads = Array.isArray(rows)
        ? rows.map((row) => row?.payload).filter((row) => row && typeof row === "object")
        : [];
      let updatedAt = null;
      for (const row of Array.isArray(rows) ? rows : []) {
        if (typeof row?.updated_at === "string" && (!updatedAt || row.updated_at > updatedAt)) {
          updatedAt = row.updated_at;
        }
      }

      const body = { rows: payloads, updatedAt, source: "supabase", host };
      const stored = redis ? await redisSet(redis, redisKey, body) : false;
      memorySet(redisKey, body);
      res.setHeader("X-Cache", redis ? "MISS" : "BYPASS");
      res.setHeader("X-Cache-Store", redis ? (stored ? "1" : "blocked") : "noredis");
      res.status(200).json(body);
      return;
    } catch {
      failures.push({ host });
    }
  }

  res.status(502).json({
    error: "supabase_unreachable",
    hosts: failures.slice(0, 3).map((failure) => failure.host),
  });
}
