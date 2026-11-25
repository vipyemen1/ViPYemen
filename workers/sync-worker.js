/**
 * ViP Yemen — bidirectional sync worker (server only).
 *
 * PocketBase (local, then Render)  ⇄  Supabase, with Upstash as the queue that
 * holds every write that could not be applied while a target was offline.
 * Nothing is lost: operations are retried with attempts tracking and parked in
 * a bounded dead-letter list only after 5 failures.
 *
 * Run:
 *   node workers/sync-worker.js            # continuous loop
 *   node workers/sync-worker.js --once     # one pass (cron / CI / manual test)
 *
 * Environment (names only): POCKETBASE_LOCAL_URL, POCKETBASE_RENDER_URL,
 * POCKETBASE_ADMIN_EMAIL, POCKETBASE_ADMIN_PASSWORD, SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN,
 * SYNC_INTERVAL_MS, SYNC_PAGE_SIZE.
 */

import { pathToFileURL } from "node:url";
import {
  logEvent,
  pocketBaseList,
  pocketBaseTargets,
  pocketBaseUpsert,
  supabaseSelect,
  supabaseUpsert,
} from "../lib/db-client.js";
import {
  complete,
  depth,
  enqueue,
  getCursor,
  release,
  reserve,
  setCursor,
} from "../lib/upstash-queue.js";

/** Collections mirrored on both sides. `columns` exist in the SQL migration. */
const SYNC_TABLES = [
  {
    collection: "submissions",
    table: "submissions",
    columns: [
      "category",
      "type",
      "status",
      "title",
      "description",
      "full_name",
      "phone",
      "address",
      "price",
      "currency",
      "fields",
      "attachments",
      "phone_verified",
      "created_at",
      "updated_at",
    ],
  },
  {
    collection: "ads",
    table: "ads",
    columns: [
      "title",
      "message",
      "status",
      "priority",
      "link",
      "starts_at",
      "ends_at",
      "created_at",
    ],
  },
  {
    collection: "offers",
    table: "offers",
    columns: [
      "title",
      "description",
      "image_url",
      "video_url",
      "original_price",
      "offer_price",
      "discount_percent",
      "is_featured",
      "status",
      "created_at",
    ],
  },
  {
    collection: "releases",
    table: "releases",
    columns: ["version", "title", "description", "platform", "file_url", "size", "notes", "created_at"],
  },
  {
    collection: "notifications",
    table: "notifications",
    columns: ["title", "message", "category", "is_read", "created_at"],
  },
  {
    collection: "ratings",
    table: "ratings",
    columns: ["target_type", "target_id", "phone", "stars", "comment", "created_at", "updated_at"],
  },
  {
    collection: "settings",
    table: "settings",
    columns: ["key", "value", "updated_at"],
  },
];

const PAGE_SIZE = Math.min(Math.max(Number(process.env.SYNC_PAGE_SIZE) || 200, 1), 500);
const INTERVAL_MS = Math.max(Number(process.env.SYNC_INTERVAL_MS) || 30_000, 5_000);
const DRAIN_BATCH = 50;

function toIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** PocketBase expects `YYYY-MM-DD HH:MM:SS.sssZ` in filters. */
function toPocketBaseDate(value) {
  const iso = toIso(value);
  return iso ? iso.replace("T", " ") : "";
}

function toRow(table, record) {
  const row = {
    external_id: String(record.id ?? ""),
    updated_at: toIso(record.updated) ?? new Date().toISOString(),
  };
  for (const column of table.columns) {
    if (column === "created_at" || column === "updated_at") continue;
    if (record[column] !== undefined && record[column] !== null) row[column] = record[column];
  }
  if (table.columns.includes("created_at")) {
    row.created_at = toIso(record.created) ?? row.updated_at;
  }
  return row;
}

function toRecord(table, row) {
  const record = {};
  for (const column of table.columns) {
    if (column === "created_at" || column === "updated_at") continue;
    if (row[column] !== undefined && row[column] !== null) record[column] = row[column];
  }
  return record;
}

// ── PocketBase → Supabase ───────────────────────────────────────────────────

async function pullFromPocketBase(table) {
  const cursorName = `pb:${table.collection}`;
  const since = await getCursor(cursorName);
  const filter = since ? `updated > '${toPocketBaseDate(since)}'` : "";

  const page = await pocketBaseList(table.collection, {
    filter,
    sort: "updated",
    perPage: PAGE_SIZE,
  });
  if (!page) return { pulled: 0, queued: 0 };

  const rows = page.items.map((record) => toRow(table, record)).filter((row) => row.external_id);
  if (rows.length === 0) return { pulled: 0, queued: 0 };

  const written = await supabaseUpsert(table.table, rows);
  if (!written) {
    for (const row of rows) {
      await enqueue({ kind: "upsert_supabase", table: table.table, row });
    }
    logEvent("sync", "supabase unavailable — rows queued", {
      table: table.table,
      count: rows.length,
    });
    return { pulled: 0, queued: rows.length };
  }

  const newest = page.items[page.items.length - 1]?.updated;
  if (newest) await setCursor(cursorName, toIso(newest) ?? "");
  return { pulled: rows.length, queued: 0 };
}

// ── Supabase → PocketBase ───────────────────────────────────────────────────

async function pushToPocketBase(table) {
  const cursorName = `sb:${table.table}`;
  const since = await getCursor(cursorName);
  const columns = ["external_id", "created_at", "updated_at", ...table.columns];
  const params = {
    order: "updated_at.asc",
    limit: String(PAGE_SIZE),
    ...(since ? { updated_at: `gt.${since}` } : {}),
  };

  const result = await supabaseSelect(table.table, {
    select: [...new Set(columns)].join(","),
    params,
  });
  if (!result || result.rows.length === 0) return { pushed: 0, queued: 0 };

  let queued = 0;
  let pushed = 0;
  let newest = since;

  for (const row of result.rows) {
    const externalId = String(row.external_id ?? "");
    const written = await pocketBaseUpsert(table.collection, toRecord(table, row), externalId);
    if (!written) {
      queued += 1;
      await enqueue({
        kind: "upsert_pocketbase",
        collection: table.collection,
        record: toRecord(table, row),
        externalId,
      });
      continue;
    }
    pushed += 1;
    if (row.updated_at && (!newest || String(row.updated_at) > newest)) newest = String(row.updated_at);
  }

  if (pushed > 0 && newest) await setCursor(cursorName, newest);
  return { pushed, queued };
}

// ── public_cache: Supabase → PocketBase ─────────────────────────────────────
// This is what makes the local/Render copy able to SERVE reads: the public
// payloads produced by the write system are mirrored into PocketBase so the
// reading chain has the same data as Supabase.

async function syncPublicCacheToPocketBase() {
  const cursorName = "pc:public_cache";
  const since = await getCursor(cursorName);
  const params = {
    order: "updated_at.asc",
    limit: String(PAGE_SIZE),
    ...(since ? { updated_at: `gt.${since}` } : {}),
  };

  const result = await supabaseSelect("public_cache", {
    select: "cache_key,kind,category,payload,generation,updated_at",
    params,
  });
  if (!result || result.rows.length === 0) return { copied: 0, queued: 0 };

  let copied = 0;
  let queued = 0;
  let newest = since;

  for (const row of result.rows) {
    const record = {
      kind: row.kind,
      category: row.category ?? "",
      payload: row.payload,
      generation: Number(row.generation) || 0,
    };
    const written = await pocketBaseUpsert("public_cache", record, String(row.cache_key));
    if (!written) {
      queued += 1;
      await enqueue({
        kind: "upsert_pocketbase",
        collection: "public_cache",
        record,
        externalId: String(row.cache_key),
      });
      continue;
    }
    copied += 1;
    if (row.updated_at && (!newest || String(row.updated_at) > newest)) newest = String(row.updated_at);
  }

  if (copied > 0 && newest) await setCursor(cursorName, newest);
  return { copied, queued };
}

// ── Offline queue ───────────────────────────────────────────────────────────

async function drainQueue(limit = DRAIN_BATCH) {
  let applied = 0;
  for (let index = 0; index < limit; index += 1) {
    const raw = await reserve();
    if (!raw) break;

    let operation;
    try {
      operation = JSON.parse(raw);
    } catch {
      await complete(raw);
      continue;
    }

    try {
      let ok = false;
      if (operation.kind === "upsert_supabase") {
        ok = await supabaseUpsert(operation.table, [operation.row]);
      } else if (operation.kind === "upsert_pocketbase") {
        ok = Boolean(
          await pocketBaseUpsert(operation.collection, operation.record, operation.externalId)
        );
      } else {
        // Unknown operations must not loop forever.
        ok = true;
      }

      if (ok) {
        await complete(raw);
        applied += 1;
      } else {
        await release(raw, "target still unreachable");
      }
    } catch (error) {
      await release(raw, error?.message ?? String(error));
    }
  }
  return applied;
}

// ── Entry points ────────────────────────────────────────────────────────────

export async function runOnce({ quiet = false } = {}) {
  const summary = {
    at: new Date().toISOString(),
    targets: pocketBaseTargets().map((target) => target.name),
    tables: {},
    drained: 0,
    queue: null,
  };

  if (summary.targets.length === 0) {
    if (!quiet) {
      logEvent("sync", "no PocketBase target configured — pass skipped", {
        hint: "set POCKETBASE_LOCAL_URL or POCKETBASE_RENDER_URL",
      });
    }
    summary.queue = await depth();
    return summary;
  }

  for (const table of SYNC_TABLES) {
    const pulled = await pullFromPocketBase(table);
    const pushed = await pushToPocketBase(table);
    summary.tables[table.table] = { ...pulled, ...pushed };
  }

  summary.publicCache = await syncPublicCacheToPocketBase();
  summary.drained = await drainQueue();
  summary.queue = await depth();
  if (!quiet) logEvent("sync", "pass complete", summary);
  return summary;
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const once = process.argv.includes("--once");

  if (once) {
    const summary = await runOnce();
    process.exitCode = summary.targets.length === 0 ? 0 : 0;
  } else {
    let stopping = false;
    const stop = (signal) => {
      stopping = true;
      logEvent("sync", "stop requested", { signal });
    };
    process.on("SIGINT", () => stop("SIGINT"));
    process.on("SIGTERM", () => stop("SIGTERM"));

    logEvent("sync", "worker started", { intervalMs: INTERVAL_MS, pageSize: PAGE_SIZE });
    while (!stopping) {
      try {
        await runOnce();
      } catch (error) {
        logEvent("sync", "pass crashed — continuing", {
          reason: String(error?.message ?? error).slice(0, 200),
        });
      }
      await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    }
    logEvent("sync", "worker stopped");
  }
}
