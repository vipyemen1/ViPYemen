import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { useEffect, useMemo, useState } from "react";
import { fetchPublicRows, fetchPublicStats, readCachedRows, type PublicKind } from "./publicData";
import { getSupabase } from "./supabase";

type Target = { kind: PublicKind | "stats"; category?: string };
type Refetch = () => Promise<void>;

const PUBLIC_QUERIES: Record<string, PublicKind | "stats"> = {
  "controlPanel:publicState": "stats",
  "ads:listActive": "ad",
  "offers:listPublished": "offer",
  "submissions:listPublished": "submission",
};
const activeRefetches = new Map<string, Set<Refetch>>();

function queryKey(target: Target) {
  return `${target.kind}:${target.category || "all"}`;
}

export async function refreshNativeQuery(key: string) {
  const tasks = [...(activeRefetches.get(key) || [])];
  await Promise.allSettled(tasks.map((task) => task()));
}

function normalizeCategory(value: unknown): string {
  const category = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (category === "realestate") return "real_estate";
  if (category === "emarket") return "e_marketing";
  return category;
}

function categoryAliases(category: string): string[] {
  if (category === "e_marketing") return ["e_marketing", "emarket"];
  if (category === "real_estate") return ["real_estate", "realestate"];
  return [category];
}

async function fetchStats(sb: any, now: string) {
  const [jobs, realEstate, ads, offers] = await Promise.all([
    sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "active").eq("category", "jobs").or(`expires_at.is.null,expires_at.gt.${now}`),
    sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "active").eq("category", "real_estate").or(`expires_at.is.null,expires_at.gt.${now}`),
    sb.from("ads").select("id", { count: "exact", head: true }).eq("status", "active").or(`starts_at.is.null,starts_at.lte.${now}`).or(`ends_at.is.null,ends_at.gte.${now}`),
    sb.from("offers").select("id", { count: "exact", head: true }).eq("status", "published").or(`starts_at.is.null,starts_at.lte.${now}`).or(`ends_at.is.null,ends_at.gte.${now}`),
  ]);
  const failed = [jobs, realEstate, ads, offers].find((result) => result.error);
  if (failed?.error) throw failed.error;
  return {
    counts: { vacant: jobs.count ?? 0, available: realEstate.count ?? 0, ads: ads.count ?? 0, offers: offers.count ?? 0 },
    activeAds: ads.count ?? 0,
    liveOffers: offers.count ?? 0,
  };
}

async function fetchSubmissions(sb: any, target: Target, now: string) {
  let query = sb.from("listings").select("*").eq("status", "active").or(`expires_at.is.null,expires_at.gt.${now}`);
  if (target.category) {
    const aliases = categoryAliases(normalizeCategory(target.category));
    query = aliases.length > 1 ? query.in("category", aliases) : query.eq("category", aliases[0]);
  }
  const { data, error } = await query.order("published_at", { ascending: false }).limit(300);
  if (error) throw error;
  // إخفاء هوية المصدر: لا نُرسل رابط المصدر إلى البطاقات/الصفحات عندما يكون الإخفاء مفعلاً.
  let hideSource = false;
  try {
    const { data: anon } = await sb.from("app_config").select("value").eq("key", "anonymity").maybeSingle();
    hideSource = anon?.value?.enabled === true && anon?.value?.hide_source_url !== false;
  } catch { hideSource = false; }
  return (data || []).map((row: any) => {
    const mapped = mapListing(row);
    if (hideSource) { mapped.sourceUrl = null; mapped.source_url = null; mapped.sourceName = null; mapped.source_name = null; }
    return mapped;
  });
}

async function fetchPromotions(sb: any, kind: "ad" | "offer", now: string) {
  const isAd = kind === "ad";
  const table = isAd ? "ads" : "offers";
  const status = isAd ? "active" : "published";
  const { data, error } = await sb.from(table).select("*").eq("status", status)
    .or(`starts_at.is.null,starts_at.lte.${now}`).or(`ends_at.is.null,ends_at.gte.${now}`)
    .order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return (data || []).map((row: any) => ({ ...row, _id: row.id, id: row.id }));
}

function mapListing(row: any) {
  const category = normalizeCategory(row?.category || row?.type);
  const city = row?.city || row?.location || row?.address || "";
  const id = String(row?.id || row?._id || "");
  return {
    ...row,
    _id: id,
    id,
    category,
    type: row?.type || row?.property_type || row?.job_type || category,
    status: row?.status || "active",
    title: row?.title || row?.name || "إعلان",
    description: row?.description || row?.details || "",
    address: row?.address || city,
    city,
    imageUrl: row?.image_url || row?.imageUrl || row?.image || row?.fields?.imageUrl || (Array.isArray(row?.fields?.images) ? row.fields.images[0] : null) || null,
    image: row?.image_url || row?.imageUrl || row?.image || row?.fields?.imageUrl || (Array.isArray(row?.fields?.images) ? row.fields.images[0] : null) || null,
    createdAt: row?.published_at || row?.created_at || row?.createdAt || null,
    expiresAt: row?.expires_at || row?.expiresAt || null,
    sourceUrl: row?.source_url || row?.sourceUrl || null,
    sourceName: row?.source_name || row?.sourceName || null,
    fields: {
      ...(row?.fields && typeof row.fields === "object" ? row.fields : {}),
      city,
      location: city,
      propertyType: row?.property_type || row?.fields?.propertyType || "",
      workType: row?.work_type || row?.fields?.workType || "",
    },
  };
}

function targetOf(query: any, args: any): Target | null {
  const name = typeof query === "string" ? query : "";
  const kind = PUBLIC_QUERIES[name];
  if (!kind) return null;
  if (kind === "submission") {
    const category = typeof args?.category === "string" ? normalizeCategory(args.category) : undefined;
    return { kind, category };
  }
  return { kind };
}

async function fetchFromSupabase(target: Target): Promise<any | undefined> {
  try {
    const sb = getSupabase();
    const now = new Date().toISOString();
    if (target.kind === "stats") return await fetchStats(sb, now);
    if (target.kind === "submission") return await fetchSubmissions(sb, target, now);
    if (target.kind === "ad" || target.kind === "offer") return await fetchPromotions(sb, target.kind, now);
  } catch {
    return undefined;
  }
  return undefined;
}

function tablesForTarget(target: Target): string[] {
  if (target.kind === "stats") return ["listings", "ads", "offers"];
  if (target.kind === "submission") return ["listings"];
  if (target.kind === "ad") return ["ads"];
  return ["offers"];
}

/** Reads Supabase first, then the public cache mirror, then the last offline copy. */
export function useOptionalQuery<T>(query: any, args: any = {}): T | undefined {
  const target = useMemo(() => targetOf(query, args), [query, args?.category]);
  const skipped = args === "skip";
  const key = target ? queryKey(target) : "";
  const [remote, setRemote] = useState<T | undefined>(undefined);
  const [offline, setOffline] = useState<T | undefined>(undefined);

  useEffect(() => {
    if (!target || skipped) { setRemote(undefined); setOffline(undefined); return; }
    let alive = true;
    const load: Refetch = async () => {
      const direct = await fetchFromSupabase(target);
      if (alive && direct !== undefined) {
        setRemote(direct as T);
        setOffline(undefined);
        return;
      }
      if (target.kind === "stats") {
        const value = await fetchPublicStats().catch(() => null);
        if (alive && value) setRemote(value as unknown as T);
        return;
      }
      const rows = await fetchPublicRows(target.kind, target.category).catch(() => null);
      if (alive && rows) { setRemote(rows as unknown as T); return; }
      const cached = await readCachedRows(target.kind, target.category).catch(() => null);
      if (alive && cached) setOffline(cached as unknown as T);
    };

    const refs = activeRefetches.get(key) || new Set<Refetch>();
    refs.add(load);
    activeRefetches.set(key, refs);
    void load();

    const tables = tablesForTarget(target);
    const channels: any[] = [];
    try {
      const sb = getSupabase();
      tables.forEach((table) => {
        const channel = sb.channel(`native-${table}-${Math.random().toString(36).slice(2)}`)
          .on("postgres_changes", { event: "*", schema: "public", table }, () => { void load(); })
          .subscribe();
        channels.push(channel);
      });
    } catch {}

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      if (state.isConnected) void load();
    });

    return () => {
      alive = false;
      refs.delete(load);
      if (refs.size === 0) activeRefetches.delete(key);
      channels.forEach((channel) => { try { channel.unsubscribe?.(); } catch {} });
      appStateSubscription.remove();
      unsubscribeNetInfo();
    };
  }, [key, skipped]);

  const limit = typeof args?.limit === "number" ? args.limit : undefined;
  const shape = (value: T | undefined): T | undefined => {
    if (value === undefined) return undefined;
    if (!limit || target?.kind === "stats" || !Array.isArray(value)) return value;
    return value.slice(0, limit) as unknown as T;
  };

  return shape(remote) ?? shape(offline);
}
