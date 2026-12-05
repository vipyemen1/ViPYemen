import { useEffect, useMemo, useState } from "react";
import { fetchPublicRows, fetchPublicStats, readCachedRows, type PublicKind } from "./publicData";
import { getSupabase } from "./supabase";

type Target = { kind: PublicKind | "stats"; category?: string };

const PUBLIC_QUERIES: Record<string, PublicKind | "stats"> = {
  "controlPanel:publicState": "stats",
  "ads:listActive": "ad",
  "offers:listPublished": "offer",
  "submissions:listPublished": "submission",
};

function targetOf(query: any, args: any): Target | null {
  const name = typeof query === "string" ? query : "";
  const kind = PUBLIC_QUERIES[name];
  if (!kind) return null;
  if (kind === "submission") {
    const category = typeof args?.category === "string" ? args.category : undefined;
    return { kind, category };
  }
  return { kind };
}

async function fetchFromSupabase(target: Target): Promise<any | undefined> {
  try {
    const sb = getSupabase();
    if (target.kind === "stats") {
      // best-effort counts from public tables; keep shape loose
      const [ads, offers] = await Promise.all([
        sb.from("ads").select("id", { count: "exact", head: true }).eq("status", "active"),
        sb.from("offers").select("id", { count: "exact", head: true }).eq("status", "published"),
      ]);
      return { ads: ads.count ?? 0, offers: offers.count ?? 0 };
    }
    if (target.kind === "ad") {
      const { data, error } = await sb.from("ads").select("*").eq("status", "active").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data || [];
    }
    if (target.kind === "offer") {
      const { data, error } = await sb.from("offers").select("*").eq("status", "published").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data || [];
    }
    if (target.kind === "submission") {
      let q = sb.from("submissions").select("*").eq("status", "approved").order("created_at", { ascending: false }).limit(300);
      if (target.category) q = q.eq("category", target.category);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Reads public data without Convex. Source order:
 * 1) Supabase direct (when configured)
 * 2) /api/public-cache (web replica)
 * 3) local cached rows (offline)
 */
export function useOptionalQuery<T>(query: any, args: any = {}): T | undefined {
  const target = useMemo(() => targetOf(query, args), [query, args?.category]);
  const skipped = args === "skip";
  const key = target ? `${target.kind}:${target.category || "all"}` : "";
  const [remote, setRemote] = useState<T | undefined>(undefined);
  const [offline, setOffline] = useState<T | undefined>(undefined);

  useEffect(() => {
    if (!target || skipped) { setRemote(undefined); setOffline(undefined); return; }
    let alive = true;
    setRemote(undefined); setOffline(undefined);

    (async () => {
      // 1) Supabase direct
      const direct = await fetchFromSupabase(target);
      if (alive && direct !== undefined) { setRemote(direct as T); return; }

      // 2) public-cache
      if (target.kind === "stats") {
        const value = await fetchPublicStats().catch(() => null);
        if (alive && value) setRemote(value as unknown as T);
      } else {
        const rows = await fetchPublicRows(target.kind, target.category).catch(() => null);
        if (alive && rows) setRemote(rows as unknown as T);
        const cached = await readCachedRows(target.kind, target.category).catch(() => null);
        if (alive && cached && cached.length > 0) setOffline(cached as unknown as T);
      }
    })();

    // realtime refresh for ads/offers
    let channel: any;
    try {
      if (!skipped && (target.kind === "ad" || target.kind === "offer")) {
        const sb = getSupabase();
        const table = target.kind === "ad" ? "ads" : "offers";
        channel = sb.channel(`native-${table}`)
          .on("postgres_changes", { event: "*", schema: "public", table }, async () => {
            const direct = await fetchFromSupabase(target);
            if (alive && direct !== undefined) setRemote(direct as T);
          })
          .subscribe();
      }
    } catch {}

    return () => { alive = false; try { channel?.unsubscribe?.(); } catch {} };
  }, [key, skipped]);

  const limit = typeof args?.limit === "number" ? args.limit : undefined;
  const shape = (value: T | undefined): T | undefined => {
    if (value === undefined) return undefined;
    if (!limit || target?.kind === "stats" || !Array.isArray(value)) return value;
    return value.slice(0, limit) as unknown as T;
  };

  return shape(remote) ?? shape(offline);
}
