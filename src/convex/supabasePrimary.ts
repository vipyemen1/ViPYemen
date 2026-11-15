"use node";

/**
 * 🗂️ Supabase public read cache — the READ side of the primary-database plan.
 *
 * Public queries (listings, offers, ads, releases) are serialized exactly as the
 * Convex public API returns them and written to `public.public_cache` using the
 * service-role key. The browser then reads `/api/public-cache` on Vercel, which
 * reads Supabase server-side; Convex remains the write/transaction system.
 *
 * Guarantees:
 *   • No secret ever reaches the browser (service key stays in Convex/Vercel).
 *   • Only public payloads are written — never admin notes, originals, source
 *     URLs, or job-seeker phone/email.
 *   • A generation number makes refresh atomic for readers: upsert new rows,
 *     then delete older generations.
 *   • Missing Supabase config or a Supabase error never throws into a cron.
 */

import { action, internalAction, type ActionCtx } from "./_generated/server";
import { api } from "./_generated/api";
import { resolve, rest, type Cfg } from "./supabaseSink";

const CATEGORIES = ["jobs", "real_estate", "emarket", "software"] as const;
const KINDS = ["submission", "offer", "ad", "release"] as const;
const PAGE = 200;

type CacheRow = {
  cache_key: string;
  kind: (typeof KINDS)[number];
  category: string | null;
  payload: Record<string, unknown>;
  generation: number;
  updated_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Collect the exact public shapes — identical to what the app already renders. */
async function collect(ctx: ActionCtx): Promise<CacheRow[]> {
  const generation = Date.now();
  const updatedAt = new Date(generation).toISOString();
  const rows: CacheRow[] = [];

  for (const category of CATEGORIES) {
    const list = (await ctx.runQuery(api.submissions.listPublished, {
      category,
      limit: PAGE,
    })) as unknown;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!isRecord(item) || typeof item._id !== "string") continue;
      rows.push({
        cache_key: `submission:${item._id}`,
        kind: "submission",
        category,
        payload: item,
        generation,
        updated_at: updatedAt,
      });
    }
  }

  const collections: { kind: CacheRow["kind"]; rows: unknown }[] = [
    { kind: "offer", rows: await ctx.runQuery(api.offers.listPublished, {}) },
    { kind: "ad", rows: await ctx.runQuery(api.ads.listActive, {}) },
    { kind: "release", rows: await ctx.runQuery(api.releases.listPublished, {}) },
  ];

  for (const collection of collections) {
    if (!Array.isArray(collection.rows)) continue;
    for (const item of collection.rows) {
      if (!isRecord(item) || typeof item._id !== "string") continue;
      rows.push({
        cache_key: `${collection.kind}:${item._id}`,
        kind: collection.kind,
        category: null,
        payload: item,
        generation,
        updated_at: updatedAt,
      });
    }
  }

  return rows;
}

async function deleteOldGeneration(cfg: Cfg, kind: string, generation: number): Promise<void> {
  const res = await rest(
    cfg,
    `public_cache?kind=eq.${encodeURIComponent(kind)}&generation=lt.${generation}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } }
  );
  if (!res.ok) {
    throw new Error(`delete HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  }
}

async function writeRows(cfg: Cfg, rows: CacheRow[]): Promise<void> {
  // Small batches keep every request below common free-tier body limits.
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const res = await rest(cfg, "public_cache?on_conflict=cache_key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      throw new Error(`upsert HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
  }
}

async function syncWith(cfg: Cfg, ctx: ActionCtx) {
  const startedAt = Date.now();
  const rows = await collect(ctx);
  const generation = rows[0]?.generation ?? startedAt;

  await writeRows(cfg, rows);
  // Only after every upsert succeeds: remove rows that left the public lists.
  for (const kind of KINDS) {
    await deleteOldGeneration(cfg, kind, generation);
  }

  return {
    ok: true,
    generation,
    total: rows.length,
    perKind: Object.fromEntries(
      KINDS.map((kind) => [kind, rows.filter((row) => row.kind === kind).length])
    ),
    latencyMs: Date.now() - startedAt,
  };
}

/** Scheduled refresh — every 5 minutes. Never throws into the cron scheduler. */
export const syncPublic = internalAction({
  args: {},
  handler: async (ctx) => {
    const resolved = await resolve();
    if (!resolved.cfg) {
      return { ok: false, configured: false, reason: resolved.reason, failures: resolved.failures };
    }
    try {
      return { configured: true, ...(await syncWith(resolved.cfg, ctx)) };
    } catch (error) {
      return {
        ok: false,
        configured: true,
        error: String((error as Error)?.message ?? error).slice(0, 300),
      };
    }
  },
});

/**
 * One-time bootstrap used after deploying the migration. It is intentionally
 * a no-op once cache rows exist, so calling it publicly cannot be used to run
 * a write loop. The 5-minute cron owns subsequent refreshes.
 */
export const ensurePublicCache = action({
  args: {},
  handler: async (ctx) => {
    const resolved = await resolve();
    if (!resolved.cfg) {
      return {
        ok: false,
        configured: false,
        reason: resolved.reason,
        failures: resolved.failures,
      };
    }
    try {
      const probe = await rest(resolved.cfg, "public_cache?select=cache_key&limit=1", {
        method: "GET",
      });
      if (!probe.ok) {
        return {
          ok: false,
          configured: true,
          error: `public_cache HTTP ${probe.status}: ${(await probe.text()).slice(0, 200)}`,
        };
      }
      const existing = (await probe.json()) as { cache_key?: string }[];
      if (existing.length > 0) {
        return { ok: true, skipped: true, cached: existing.length };
      }
      return { configured: true, ...(await syncWith(resolved.cfg, ctx)) };
    } catch (error) {
      return {
        ok: false,
        configured: true,
        error: String((error as Error)?.message ?? error).slice(0, 300),
      };
    }
  },
});
