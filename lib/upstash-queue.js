/**
 * Upstash Redis — queue + cache for the dual-mode sync (server only).
 *
 * Key space: vip:sync:*
 *  - ops        pending operations (LPUSH / LMOVE to inflight)
 *  - inflight   reserved operations (removed on success, recycled on failure)
 *  - dlq        operations that exceeded MAX_ATTEMPTS (bounded, inspectable)
 *  - cache:*    short-lived JSON cache (always carries a TTL)
 *  - cursor:*   sync cursors (small strings, long TTL)
 *
 * Free-plan discipline: one HTTP request per pipeline, every key has a TTL, the
 * queue is capped, and a read-only token (NOPERM) pauses writes for 5 minutes
 * instead of retrying on every call.
 */

const COMMAND_TIMEOUT_MS = 1500;
const MAX_ATTEMPTS = 5;
const QUEUE_CAP = 5000;
const DLQ_CAP = 1000;
const DENIED_COOLDOWN_MS = 5 * 60 * 1000;

export const PREFIX = "vip:sync:";
const OPS = `${PREFIX}ops`;
const INFLIGHT = `${PREFIX}inflight`;
const DLQ = `${PREFIX}dlq`;

let deniedUntil = 0;
let denialLogged = false;
let failureLogged = false;

export function env(...names) {
  for (const name of names) {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function upstashConfig() {
  const url = env("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL").replace(/\/+$/, "");
  const token = env("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  return url && token ? { url, token } : null;
}

export function writesAllowed() {
  return Date.now() >= deniedUntil;
}

function noteError(message) {
  const text = String(message ?? "");
  if (text.includes("NOPERM") || text.includes("no permissions")) {
    deniedUntil = Date.now() + DENIED_COOLDOWN_MS;
    if (!denialLogged) {
      denialLogged = true;
      console.error("[upstash-queue] token is read-only — write commands paused for 5m");
    }
    return;
  }
  if (!failureLogged) {
    failureLogged = true;
    console.error(`[upstash-queue] ${text.slice(0, 140)}`);
  }
}

/**
 * Run commands in a single /pipeline request.
 * Returns an array of `{ result, error }` in command order, or null when the
 * transport itself failed. Never throws.
 */
export async function pipeline(commands) {
  const config = upstashConfig();
  if (!config || !Array.isArray(commands) || commands.length === 0) return null;
  if (!writesAllowed()) return null;

  try {
    const response = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
    });
    if (!response.ok) {
      noteError(`HTTP ${response.status}`);
      return null;
    }
    const data = await response.json();
    return Array.isArray(data) ? data : null;
  } catch (error) {
    noteError(error?.message ?? error);
    return null;
  }
}

export async function command(args) {
  const results = await pipeline([args]);
  return results?.[0] ?? null;
}

// ── Queue ───────────────────────────────────────────────────────────────────

/** Append an operation. `operation` must be JSON-serialisable. */
export async function enqueue(operation) {
  const raw = JSON.stringify({ ...operation, enqueuedAt: new Date().toISOString() });
  if (raw.length > 100_000) return false;
  const results = await pipeline([
    ["LPUSH", OPS, raw],
    ["LTRIM", OPS, 0, QUEUE_CAP - 1],
    ["EXPIRE", OPS, 7 * 24 * 60 * 60],
  ]);
  return Boolean(results && !results[0]?.error);
}

/** Atomically move one operation from `ops` to `inflight`. */
export async function reserve() {
  const entry = await command(["LMOVE", OPS, INFLIGHT, "RIGHT", "LEFT"]);
  return typeof entry?.result === "string" ? entry.result : null;
}

/** Mark a reserved operation as done. */
export async function complete(raw) {
  await pipeline([["LREM", INFLIGHT, 1, raw]]);
}

/** Recycle a failed operation: retry later, or park it in the DLQ. */
export async function release(raw, reason) {
  let operation;
  try {
    operation = JSON.parse(raw);
  } catch {
    operation = { kind: "corrupt" };
  }

  operation.attempts = (operation.attempts ?? 0) + 1;
  operation.lastError = String(reason ?? "").slice(0, 200);
  operation.failedAt = new Date().toISOString();
  const next = JSON.stringify(operation);

  if (operation.attempts > MAX_ATTEMPTS) {
    await pipeline([
      ["LPUSH", DLQ, next],
      ["LTRIM", DLQ, 0, DLQ_CAP - 1],
      ["LREM", INFLIGHT, 1, raw],
    ]);
    return { queued: false, dead: true, attempts: operation.attempts };
  }

  await pipeline([
    ["LPUSH", OPS, next],
    ["LREM", INFLIGHT, 1, raw],
  ]);
  return { queued: true, dead: false, attempts: operation.attempts };
}

/** Queue depth snapshot (for logs and /api/health). */
export async function depth() {
  const results = await pipeline([
    ["LLEN", OPS],
    ["LLEN", INFLIGHT],
    ["LLEN", DLQ],
  ]);
  if (!results) return null;
  const [pending, inflight, dead] = results.map((entry) => Number(entry?.result ?? 0));
  return { pending, inflight, dead };
}

// ── Cache ───────────────────────────────────────────────────────────────────

export async function cacheGet(key) {
  const entry = await command(["GET", `${PREFIX}cache:${key}`]);
  const raw = entry?.result;
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds = 60) {
  let payload;
  try {
    payload = JSON.stringify(value);
  } catch {
    return false;
  }
  if (payload.length > 25_000) return false;
  const entry = await command(["SET", `${PREFIX}cache:${key}`, payload, "EX", Math.max(1, ttlSeconds)]);
  return entry?.result === "OK";
}

// ── Cursors ─────────────────────────────────────────────────────────────────

export async function getCursor(name) {
  const entry = await command(["GET", `${PREFIX}cursor:${name}`]);
  return typeof entry?.result === "string" && entry.result ? entry.result : "";
}

export async function setCursor(name, value) {
  const entry = await command(["SET", `${PREFIX}cursor:${name}`, String(value), "EX", 30 * 24 * 60 * 60]);
  return entry?.result === "OK";
}

export { MAX_ATTEMPTS };
