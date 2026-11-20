/**
 * Supabase REST reads — server only.
 *
 * The service-role key never reaches the browser. Every read specifies its
 * columns explicitly (`select` is required by the type), keeps a short timeout,
 * retries transient failures, and falls through to the project ref embedded in
 * the key when the configured URL is stale. Nothing logs a key or a row.
 */
import { logError, supabaseTargets } from "./env.ts";

const READ_TIMEOUT_MS = 6000;
const READ_RETRIES = 2;

export interface SelectOptions {
  table: string;
  /** Explicit column list — `*` is rejected to protect the free plan. */
  select: string;
  /** PostgREST query params, e.g. { kind: "eq.ad", limit: "50" }. */
  params?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
}

export interface SelectResult<T> {
  rows: T[];
  host: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertSelect(select: string): void {
  const columns = select.trim();
  if (!columns || columns === "*" || columns.includes("*,*")) {
    throw new Error("select must list explicit columns");
  }
}

/** Read rows from Supabase, trying each configured host in order. */
export async function selectRows<T = Record<string, unknown>>(
  options: SelectOptions
): Promise<SelectResult<T> | null> {
  assertSelect(options.select);
  const targets = supabaseTargets();
  if (targets.length === 0) {
    logError("supabase", "not configured (no URL/key)");
    return null;
  }

  const timeoutMs = options.timeoutMs ?? READ_TIMEOUT_MS;
  const retries = options.retries ?? READ_RETRIES;
  const query = new URLSearchParams({ select: options.select, ...(options.params ?? {}) });

  for (const target of targets) {
    let host = "unknown";
    try {
      host = new URL(target.url).host;
    } catch {
      /* keep placeholder */
    }

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const res = await fetch(`${target.url}/rest/v1/${options.table}?${query.toString()}`, {
          headers: {
            apikey: target.key,
            Authorization: `Bearer ${target.key}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          await res.text();
          throw new Error(`HTTP ${res.status}`);
        }
        const rows = (await res.json()) as T[];
        return { rows: Array.isArray(rows) ? rows : [], host };
      } catch (error) {
        if (attempt === retries) {
          logError("supabase", `read ${options.table} failed on ${host}`, {
            reason: (error as Error).message,
          });
        } else {
          await sleep(80 * (attempt + 1));
        }
      }
    }
  }

  return null;
}
