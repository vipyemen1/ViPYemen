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
 */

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

async function redisGet(redis, key) {
  try {
    const res = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${redis.token}` },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data?.result !== "string") return null;
    return JSON.parse(data.result);
  } catch {
    return null;
  }
}

async function redisSet(redis, key, value) {
  try {
    await fetch(`${redis.url}/set/${encodeURIComponent(key)}?EX=60`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redis.token}`,
        "Content-Type": "text/plain",
      },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    /* cache is best-effort — never fail the read because Redis is down */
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

  const key =
    env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_KEY") ||
    "";
  const explicitUrl = env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL")
    .replace(/\/+$/, "");
  const derivedUrl = deriveUrlFromKey(key);
  // A stale SUPABASE_URL in hosting must not disable the replica: probe the
  // explicit URL first, then the project ref embedded in the service key.
  const candidates = [...new Set([explicitUrl, derivedUrl].filter((u) => /^https:\/\//.test(u)))];

  if (!key || candidates.length === 0) {
    res.status(503).json({ error: "supabase_not_configured" });
    return;
  }

  const redis = redisConfig();
  const redisKey = `vip:public-cache:v1:${kind}:${category || "all"}`;
  if (redis) {
    const cached = await redisGet(redis, redisKey);
    if (cached && Array.isArray(cached.rows)) {
      res.setHeader("X-Cache", "HIT");
      res.status(200).json(cached);
      return;
    }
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
        const detail = (await upstream.text()).slice(0, 200);
        failures.push({ host, status: upstream.status, error: detail });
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
      if (redis) await redisSet(redis, redisKey, body);
      res.setHeader("X-Cache", redis ? "MISS" : "BYPASS");
      res.status(200).json(body);
      return;
    } catch (error) {
      failures.push({ host, error: String(error?.message ?? error).slice(0, 120) });
    }
  }

  res.status(502).json({
    error: "supabase_unreachable",
    detail: failures.slice(0, 3),
  });
}
