/**
 * Upstash Redis — REST client for the serverless layer.
 *
 * Design rules (free plan safety):
 *  - Every write carries a TTL. `setJson` refuses a missing TTL instead of
 *    leaving immortal keys behind.
 *  - Reads/writes use one HTTP round-trip; batches use the /pipeline endpoint
 *    so N commands cost one request.
 *  - Nothing here may take the platform down: if Redis is missing, slow or
 *    erroring, calls resolve to `null` and the caller falls back to Supabase.
 *  - Only the first failure per process is logged, so an outage cannot flood
 *    the logs (and the hosting bill).
 */
import { logError, redisConfig } from "./env.ts";

export type RedisArg = string | number;

/** Prefix for every key this platform writes. */
export const KEY_PREFIX = "vip:v1:";

const COMMAND_TIMEOUT_MS = 1500;
const MAX_RETRIES = 2;
let failureLogged = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function noteFailure(message: string): void {
  if (failureLogged) return;
  failureLogged = true;
  logError("redis", message);
}

async function post(path: string, body: unknown): Promise<unknown | null> {
  const cfg = redisConfig();
  if (!cfg) return null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const res = await fetch(`${cfg.url}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
      });
      if (!res.ok) {
        await res.text();
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as unknown;
    } catch (error) {
      if (attempt === MAX_RETRIES) {
        noteFailure(`request failed: ${(error as Error).message}`);
        return null;
      }
      await sleep(60 * (attempt + 1));
    }
  }
  return null;
}

/** Run a single command, e.g. ["GET", "key"]. */
export async function command(...args: RedisArg[]): Promise<unknown | null> {
  const body = (await post("", args)) as { result?: unknown; error?: string } | null;
  if (!body || body.error) {
    if (body?.error) noteFailure(body.error);
    return null;
  }
  return body.result ?? null;
}

/** Run several commands in ONE HTTP request; returns results in order. */
export async function pipeline(commands: RedisArg[][]): Promise<Array<unknown | null> | null> {
  if (commands.length === 0) return [];
  const body = (await post("/pipeline", commands)) as
    | Array<{ result?: unknown; error?: string }>
    | null;
  if (!Array.isArray(body)) {
    noteFailure("pipeline failed");
    return null;
  }
  return body.map((entry) => (entry?.error ? null : (entry?.result ?? null)));
}

function cacheKey(key: string): string {
  return key.startsWith(KEY_PREFIX) ? key : `${KEY_PREFIX}${key.replace(/^:+/, "")}`;
}

/** Read a JSON value. */
export async function getJson<T>(key: string): Promise<T | null> {
  const raw = await command("GET", cacheKey(key));
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    await command("DEL", cacheKey(key));
    return null;
  }
}

/** Write a JSON value with a mandatory TTL (seconds, minimum 1). */
export async function setJson(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
  const ttl = Math.max(1, Math.floor(ttlSeconds));
  let payload: string;
  try {
    payload = JSON.stringify(value);
  } catch {
    return false;
  }
  // 25 KB is a deliberate ceiling: large values belong in Supabase, not in the
  // 10k-commands/day free Redis allowance.
  if (payload.length > 25_000) return false;
  const result = await command("SET", cacheKey(key), payload, "EX", ttl);
  return result === "OK";
}

/** Delete one or more keys (already prefixed). */
export async function deleteKeys(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  const result = await command("DEL", ...keys.map(cacheKey));
  return typeof result === "number" ? result : 0;
}

/** True when Redis answers PING. */
export async function ping(): Promise<boolean> {
  return (await command("PING")) === "PONG";
}

/** Bounded SCAN (cursor-based, never KEYS *) — safe on the free plan. */
export async function scan(
  match: string,
  count = 100,
  startCursor = "0"
): Promise<{ cursor: string; keys: string[] }> {
  const result = (await command("SCAN", startCursor, "MATCH", match, "COUNT", count)) as
    | [string, string[]]
    | null;
  if (!Array.isArray(result) || result.length < 2) return { cursor: "0", keys: [] };
  return { cursor: String(result[0] ?? "0"), keys: Array.isArray(result[1]) ? result[1] : [] };
}

/** Remaining TTL in seconds (-1 = no expiry, -2 = missing). */
export async function ttl(key: string): Promise<number | null> {
  const result = await command("TTL", cacheKey(key));
  return typeof result === "number" ? result : null;
}
