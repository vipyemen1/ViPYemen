// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
/**
 * Snapshot cache + Supabase-first read path.
 *
 * backend `useQuery` returns `undefined` forever while the backend is
 * unreachable (it keeps retrying internally). Every important public query
 * is therefore mirrored into localStorage after each successful load, and
 * this hook serves that last known snapshot the moment the live query stops
 * producing — so listings, offers, ads and stats stay on screen with ZERO
 * blank states when the backend (or its hosting) is down.
 *
 * On Vercel, public queries are also served by `/api/public-cache`, which
 * reads the Supabase public_cache replica server-side. That makes Supabase the
 * first read source for public listings while backend remains the transactional
 * write system; if the endpoint is missing or empty, backend is used exactly as
 * before. The service-role key never reaches this file.
 */
import { useEffect, useState } from "react";
import { useQuery, useQuery_experimental } from "@/lib/backendShim";
type FunctionReference<T extends string = string, A = any, R = any, V = any> = any;

const PREFIX = "vip_snap_v1:";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_CHARS = 400_000; // ~400 KB per snapshot guard
const PRIMARY_TIMEOUT_MS = 3500;

type PrimaryTarget = { kind: "submission" | "offer" | "ad" | "stats"; category?: string };

function primaryTarget(key: string): PrimaryTarget | null {
  if (key === "offers.published") return { kind: "offer" };
  if (key === "ads.active") return { kind: "ad" };
  if (key === "stats.public") return { kind: "stats" };
  const match = /^subm\.[^.]+\.(jobs|real_estate|emarket|software)$/.exec(key);
  if (match) return { kind: "submission", category: match[1] };
  return null;
}

const STATS_CATEGORIES = ["jobs", "real_estate", "emarket", "software"] as const;

/**
 * نفس أرقام `submissions.getPublicStats` محسوبة من نسخة Supabase العامة،
 * حتى لا تحتاج الصفحة الرئيسية أي استعلام backend لعدّاداتها.
 */
async function computePublicStats(signal: AbortSignal): Promise<Record<string, unknown> | null> {
  const target = `api/public-cache`;
  const urls = [
    ...STATS_CATEGORIES.map(
      (category) => `${target}?kind=submission&category=${category}`
    ),
    `${target}?kind=offer`,
  ];
  const responses = await Promise.all(
    urls.map((url) =>
      fetch(url, { headers: { Accept: "application/json" }, signal }).then((res) =>
        res.ok ? res.json() : null
      )
    )
  ).catch(() => null);
  if (!responses) return null;

  const rowsByCategory = STATS_CATEGORIES.map((_, index) => {
    const rows = (responses[index] as { rows?: unknown } | null)?.rows;
    return Array.isArray(rows) ? rows : [];
  });
  const offerRows = (responses[STATS_CATEGORIES.length] as { rows?: unknown } | null)?.rows;
  if (rowsByCategory.every((rows) => rows.length === 0) && !Array.isArray(offerRows)) return null;

  const counts: Record<string, number> = {};
  let published = 0;
  let sold = 0;
  let hired = 0;
  let jobsOpen = 0;

  STATS_CATEGORIES.forEach((category, index) => {
    const rows = rowsByCategory[index] as Array<{ status?: string }>;
    const visible = rows.filter((row) => row.status === "published" || row.status === "sold");
    counts[category] = visible.length;
    const open = rows.filter((row) => row.status === "published");
    const closed = rows.filter((row) => row.status === "sold");
    published += open.length;
    sold += closed.length;
    if (category === "jobs") {
      jobsOpen = open.length;
      hired = closed.length;
    }
  });

  return {
    counts,
    offers: Array.isArray(offerRows) ? offerRows.length : 0,
    published,
    total: published + sold,
    sold,
    hired,
    soldItems: sold - hired,
    jobsOpen,
    updatedAt: Date.now(),
  };
}

function requestedLimit(args: unknown[]): number | undefined {
  const first = args[0];
  if (typeof first !== "object" || first === null) return undefined;
  const limit = (first as { limit?: unknown }).limit;
  return typeof limit === "number" && Number.isFinite(limit) && limit > 0
    ? Math.floor(limit)
    : undefined;
}

function loadSnapshot<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { t: number; d: T };
    if (!parsed || typeof parsed.t !== "number") return null;
    if (Date.now() - parsed.t > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return parsed.d;
  } catch {
    return null;
  }
}

function saveSnapshot(key: string, data: unknown): void {
  try {
    const payload = JSON.stringify({ t: Date.now(), d: data });
    if (payload.length > MAX_CHARS) return; // too big — skip, never quota-error
    localStorage.setItem(PREFIX + key, payload);
  } catch {
    /* quota/unavailable — continuity degrades to live-only, never crashes */
  }
}

/**
 * Drop-in replacement for backend `useQuery` with an offline backup:
 * returns Supabase-cached public data when available, live backend data when
 * the cache is empty/missing, or the last local snapshot when both are down.
 *
 * `key` must be stable and unique per query + argument shape
 * (e.g. "subm.jobs.l3", "offers.published").
 */
function useLiveQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: unknown[],
  enabled: boolean
): Query["_returnType"] | undefined {
  // `useQuery` throws on a server error and takes the whole page down. The
  // experimental form reports the error in `status` instead, so a disabled or
  // over-quota backend degrades to the UI's normal empty state. `skip` tears
  // the subscription down completely once the Supabase replica has answered.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const state = (useQuery_experimental as any)({
    query,
    args: !enabled ? "skip" : args.length > 0 ? args[0] : {},
    throwOnError: false,
  }) as
    | { status: "pending" }
    | { status: "success"; data: Query["_returnType"] }
    | { status: "error"; error: Error };
  return state.status === "success" ? state.data : undefined;
}

export function useOptionalQuery<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: unknown[]
): Query["_returnType"] | undefined {
  return useLiveQuery(query, args, true);
}

export function useSnapshotQuery<Query extends FunctionReference<"query">>(
  key: string,
  query: Query,
  ...args: unknown[]
): Query["_returnType"] | undefined {
  const [cached] = useState<Query["_returnType"] | undefined>(() =>
    loadSnapshot<Query["_returnType"]>(key)
  );
  const [primary, setPrimary] = useState<Query["_returnType"] | undefined>(undefined);
  const [primaryFallbackReady, setPrimaryFallbackReady] = useState(false);
  const target = primaryTarget(key);
  // Once the Supabase replica (or a saved snapshot) has content for a public
  // query there is nothing to gain from a backend subscription: it only emits
  // errors while the backend is over quota and those errors are what reached
  // the crash screen. Public reads become replica-first; backend stays the
  // write system and still serves public pages when the replica is empty.
  const [replicaServed, setReplicaServed] = useState<boolean>(() => cached !== null && cached !== undefined);
  const live = useLiveQuery(query, args, !(target && replicaServed));

  // Do not flash the replica over a normally-loading backend query. Only use it
  // once backend has been silent long enough to look like an outage, unless the
  // operator explicitly opted into Supabase-first reads.
  useEffect(() => {
    setPrimaryFallbackReady(false);
    const timer = window.setTimeout(() => setPrimaryFallbackReady(true), 2000);
    return () => window.clearTimeout(timer);
  }, [key]);

  useEffect(() => {
    if (!target) {
      setPrimary(undefined);
      return;
    }
    setPrimary(undefined);
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PRIMARY_TIMEOUT_MS);
    if (target.kind === "stats") {
      computePublicStats(controller.signal)
        .then((value) => {
          if (cancelled || !value) return;
          setPrimary(value as unknown as Query["_returnType"]);
          setReplicaServed(true);
        })
        .catch(() => {
          /* endpoint unavailable — the saved snapshot stays on screen */
        })
        .finally(() => window.clearTimeout(timer));

      return () => {
        cancelled = true;
        controller.abort();
        window.clearTimeout(timer);
      };
    }

    const params = new URLSearchParams({ kind: target.kind });
    if (target.category) params.set("category", target.category);

    fetch(`/api/public-cache?${params.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        if (cancelled) return;
        const rows = (body as { rows?: unknown } | null)?.rows;
        if (!Array.isArray(rows) || rows.length === 0) return;
        const limit = requestedLimit(args);
        const selected = limit ? rows.slice(0, limit) : rows;
        setPrimary(selected as Query["_returnType"]);
        setReplicaServed(true);
      })
      .catch(() => {
        /* endpoint unavailable (Pages/Render or missing env) — backend wins */
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
    // `args` is a stable tuple at every call site; key is the cache identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (live !== undefined) saveSnapshot(key, live);
  }, [key, live]);

  const preferPrimary =
    (import.meta.env as unknown as Record<string, string | undefined>)
      .VITE_SUPABASE_PRIMARY === "1";
  const replica = replicaServed || primaryFallbackReady ? primary : undefined;
  return (preferPrimary ? primary ?? live : live ?? replica) ?? cached;
}
