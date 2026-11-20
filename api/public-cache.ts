/**
 * Public read endpoint — Supabase first, Upstash cache in front.
 *
 * Contract (unchanged for the app):
 *   GET /api/public-cache?kind=ad|offer|submission|release[&category=jobs|...]
 *   200 { rows, updatedAt, source, host }
 *
 * Free-plan safeguards:
 *  - CDN cache + Redis cache (60s) so most views never touch Supabase.
 *  - Explicit columns and a hard limit; no COUNT, no SELECT *.
 *  - Per-IP rate limit (429 with Retry-After).
 *  - If Redis fails the endpoint still answers from Supabase, and vice versa.
 */
import { selectRows } from "../lib/supabase.ts";
import { getJson, setJson } from "../lib/redis.ts";
import { cacheKey } from "../lib/cache.ts";
import { clientIp, rateLimit } from "../lib/rate-limit.ts";
import { logError, supabaseTargets } from "../lib/env.ts";

const KINDS = new Set(["submission", "offer", "ad", "release"]);
const CATEGORIES = new Set(["jobs", "real_estate", "emarket", "software"]);
const CACHE_TTL_SECONDS = 60;
const RATE_LIMIT = 120;

interface CacheRow {
  payload?: unknown;
  updated_at?: string;
}

interface ResponseBody {
  rows: Record<string, unknown>[];
  updatedAt: string | null;
  source: "supabase" | "cache";
  host?: string;
}

export default async function handler(req: any, res: any) {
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
    res.status(400).json({ error: "invalid_kind", allowed: [...KINDS].join(",") });
    return;
  }

  const limit = await rateLimit({
    identifier: `public-cache:${clientIp(req.headers ?? {})}`,
    limit: RATE_LIMIT,
    windowSeconds: 60,
  });
  res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
  if (!limit.ok) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ error: "rate_limited" });
    return;
  }

  const key = cacheKey("public", kind, category || "all");
  const cached = await getJson<ResponseBody>(key);
  if (cached && Array.isArray(cached.rows)) {
    res.setHeader("X-Cache", "HIT");
    res.status(200).json({ ...cached, source: "cache" });
    return;
  }

  if (supabaseTargets().length === 0) {
    res.status(503).json({ error: "supabase_not_configured" });
    return;
  }

  const result = await selectRows<CacheRow>({
    table: "public_cache",
    select: "payload,updated_at",
    params: {
      kind: `eq.${kind}`,
      ...(category ? { category: `eq.${category}` } : {}),
      limit: "500",
    },
  });

  if (!result) {
    logError("public-cache", "supabase read failed", { kind, category: category || "all" });
    res.status(502).json({ error: "supabase_unreachable" });
    return;
  }

  const rows = result.rows
    .map((row) => row?.payload)
    .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object"));
  let updatedAt: string | null = null;
  for (const row of result.rows) {
    if (typeof row?.updated_at === "string" && (!updatedAt || row.updated_at > updatedAt)) {
      updatedAt = row.updated_at;
    }
  }

  const body: ResponseBody = { rows, updatedAt, source: "supabase", host: result.host };
  await setJson(key, body, CACHE_TTL_SECONDS);

  res.setHeader("X-Cache", "MISS");
  res.status(200).json(body);
}
