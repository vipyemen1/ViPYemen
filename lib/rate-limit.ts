/**
 * Rate limiting for public API routes.
 *
 * Two layers, cheapest first:
 *  1. Upstash Redis (one pipeline = one HTTP request) so the limit is shared
 *     across serverless instances.
 *  2. In-memory buckets when Redis is missing or failing — per instance, which
 *     is weaker but never blocks legitimate traffic during an outage.
 *
 * Buckets always expire; nothing is stored without a TTL.
 */
import { pipeline } from "./redis.ts";

export interface RateLimitOptions {
  /** Stable identifier, e.g. `public-cache:<ip>`. */
  identifier: string;
  /** Allowed requests per window. */
  limit?: number;
  /** Window length in seconds. */
  windowSeconds?: number;
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
  source: "redis" | "memory";
}

const memory = new Map<string, { count: number; resetAt: number }>();
const MEMORY_MAX_ENTRIES = 5_000;

function memoryLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  const now = Date.now();
  const entry = memory.get(key);

  if (!entry || entry.resetAt <= now) {
    if (memory.size >= MEMORY_MAX_ENTRIES) {
      for (const [storedKey, stored] of memory) {
        if (stored.resetAt <= now) memory.delete(storedKey);
      }
      if (memory.size >= MEMORY_MAX_ENTRIES) memory.clear();
    }
    const resetAt = now + windowSeconds * 1000;
    memory.set(key, { count: 1, resetAt });
    return { ok: true, remaining: Math.max(0, limit - 1), resetAt, source: "memory" };
  }

  entry.count += 1;
  return {
    ok: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    resetAt: entry.resetAt,
    source: "memory",
  };
}

export async function rateLimit(options: RateLimitOptions): Promise<RateLimitResult> {
  const limit = Math.max(1, Math.floor(options.limit ?? 120));
  const windowSeconds = Math.max(1, Math.floor(options.windowSeconds ?? 60));
  const key = `rl:${options.identifier}`;

  const results = await pipeline([
    ["INCR", key],
    // NX: keep the original window instead of sliding it on every request.
    ["EXPIRE", key, windowSeconds, "NX"],
  ]);

  if (!results) return memoryLimit(key, limit, windowSeconds);

  const count = Number(results[0] ?? 0);
  if (!Number.isFinite(count) || count <= 0) {
    return memoryLimit(key, limit, windowSeconds);
  }

  return {
    ok: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: Date.now() + windowSeconds * 1000,
    source: "redis",
  };
}

/** Best-effort client IP from the hosting headers. */
export function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = (raw ?? "").split(",")[0]?.trim();
  if (first) return first;
  const realIp = headers["x-real-ip"];
  return (Array.isArray(realIp) ? realIp[0] : realIp) || "unknown";
}
