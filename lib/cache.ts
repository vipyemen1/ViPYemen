/**
 * Cache-aside helper: Redis first, origin (Supabase) on a miss.
 *
 * A cache failure is never a platform failure — the loader still runs and the
 * caller gets fresh data. Values are small public payloads only; anything large
 * belongs in Supabase, not in Upstash's free 10k-commands/day allowance.
 */
import { getJson, setJson } from "./redis.ts";
import { logError } from "./env.ts";

export const CACHE_NAMESPACE = "cache";

export type CacheSource = "redis" | "origin";

export interface CachedValue<T> {
  value: T;
  source: CacheSource;
}

/** Stable, readable cache key: vip:v1:cache:<parts...>. */
export function cacheKey(...parts: Array<string | number>): string {
  return [
    CACHE_NAMESPACE,
    ...parts.map((part) => String(part).trim().toLowerCase().replace(/\s+/g, "-")),
  ].join(":");
}

/**
 * Return a cached value when present; otherwise call `loader`, store the result
 * with a TTL and return it. Returns `null` only when the loader itself failed.
 */
export async function cachedJson<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T | null>,
  scope = "cache"
): Promise<CachedValue<T> | null> {
  const hit = await getJson<T>(key);
  if (hit !== null) return { value: hit, source: "redis" };

  let fresh: T | null = null;
  try {
    fresh = await loader();
  } catch (error) {
    logError(scope, `loader failed for ${key}`, { reason: (error as Error).message });
    return null;
  }
  if (fresh === null) return null;

  await setJson(key, fresh, ttlSeconds);
  return { value: fresh, source: "origin" };
}
