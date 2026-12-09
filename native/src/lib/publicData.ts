import AsyncStorage from "@react-native-async-storage/async-storage";
import { RENDER_SITE_URL, SITE_URL } from "@/theme";

/**
 * Public read path for the native app.
 *
 * Supabase is the source of truth for public listings, offers and ads. The Vercel endpoint
 * `/api/public-cache`. Calling that endpoint keeps every read-only screen
 * (home, sections, detail pages) working even when Convex is disabled,
 * over quota, or simply unreachable — the same source the website uses.
 */

const BASES = [SITE_URL, RENDER_SITE_URL].filter(Boolean);
const MEMORY_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;
const STORAGE_PREFIX = "vip-public:v1:";

export type PublicKind = "submission" | "offer" | "ad" | "release";
export type PublicStats = {
  vacant: number;
  hired: number;
  available: number;
  sold: number;
};

type MemoryEntry = { at: number; rows: any[] };

const memory = new Map<string, MemoryEntry>();
const statsMemory = new Map<string, { at: number; value: PublicStats }>();
const inflight = new Map<string, Promise<any[] | null>>();

function keyOf(kind: string, category?: string): string {
  return `${kind}:${category || "all"}`;
}

async function requestRows(kind: PublicKind, category?: string): Promise<any[] | null> {
  const params = new URLSearchParams({ kind });
  if (category) params.set("category", category);

  for (const base of BASES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${base}/api/public-cache?${params.toString()}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const body = await response.json();
      const rows = (body as { rows?: unknown } | null)?.rows;
      if (!Array.isArray(rows)) continue;
      return rows;
    } catch {
      // Try the mirror base, then fall back to the offline copy.
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** Live replica rows (memory → network → disk), or null when unreachable. */
export async function fetchPublicRows(kind: PublicKind, category?: string): Promise<any[] | null> {
  const key = keyOf(kind, category);
  const cached = memory.get(key);
  if (cached && Date.now() - cached.at < MEMORY_TTL_MS) return cached.rows;

  const pending = inflight.get(key);
  if (pending) return pending;

  const task = requestRows(kind, category).then((rows) => {
    if (!rows) return null;
    memory.set(key, { at: Date.now(), rows });
    AsyncStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({ t: Date.now(), rows })).catch(() => {});
    return rows;
  });

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

/** Offline copy written by the last successful fetch. */
export async function readCachedRows(kind: PublicKind, category?: string): Promise<any[] | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_PREFIX + keyOf(kind, category));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { rows?: unknown };
    return Array.isArray(parsed?.rows) ? parsed.rows : null;
  } catch {
    return null;
  }
}

function countByStatus(rows: any[], status: string): number {
  return rows.filter((row) => row?.status === status).length;
}

/**
 * Home-screen counters computed from the same public replica. Kept in one
 * cached pass so the free Supabase/Upstash plan is not hit per render.
 */
export async function fetchPublicStats(): Promise<PublicStats | null> {
  const cached = statsMemory.get("stats");
  if (cached && Date.now() - cached.at < MEMORY_TTL_MS) return cached.value;

  const [jobs, estate, market] = await Promise.all([
    fetchPublicRows("submission", "jobs"),
    fetchPublicRows("submission", "real_estate"),
    fetchPublicRows("submission", "e_marketing"),
  ]);
  if (!jobs && !estate && !market) return null;

  const value: PublicStats = {
    vacant: countByStatus(jobs || [], "active") + countByStatus(jobs || [], "published"),
    hired: countByStatus(jobs || [], "hired"),
    available: countByStatus([...(estate || []), ...(market || [])], "active") + countByStatus([...(estate || []), ...(market || [])], "published"),
    sold: countByStatus([...(estate || []), ...(market || [])], "sold"),
  };
  statsMemory.set("stats", { at: Date.now(), value });
  return value;
}
