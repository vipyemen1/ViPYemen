import { useEffect, useMemo, useState } from "react";
import { useQuery_experimental } from "convex/react";
import { getFunctionName } from "convex/server";
import {
  fetchPublicRows,
  fetchPublicStats,
  readCachedRows,
  type PublicKind,
} from "./publicData";

type Target = { kind: PublicKind | "stats"; category?: string };

const PUBLIC_QUERIES: Record<string, PublicKind | "stats"> = {
  "controlPanel:publicState": "stats",
  "ads:listActive": "ad",
  "offers:listPublished": "offer",
  "submissions:listPublished": "submission",
};

function targetOf(query: any, args: any): Target | null {
  let name = "";
  try {
    name = getFunctionName(query);
  } catch {
    return null;
  }
  const kind = PUBLIC_QUERIES[name];
  if (!kind) return null;
  if (kind === "submission") {
    const category = typeof args?.category === "string" ? args.category : undefined;
    return { kind, category };
  }
  return { kind };
}

/**
 * Reads a Convex query without throwing when the backend is unavailable,
 * disabled, or over quota. Convex's `useQuery` throws server errors into the
 * React tree, which unmounts the whole screen; this variant returns
 * `undefined` so screens keep their normal loading/empty state.
 *
 * Public queries (ads, offers, published listings, control-panel counters)
 * additionally read the Supabase replica served by `/api/public-cache`, so a
 * disabled Convex backend no longer leaves every list and detail page stuck on
 * "جارٍ التحميل". The last successful payload is also cached on the device for
 * offline use.
 */
export function useOptionalQuery<T>(query: any, args: any = {}): T | undefined {
  const result = (useQuery_experimental as any)({
    query,
    args,
    throwOnError: false,
  });
  const live = result.status === "success" ? (result.data as T) : undefined;

  const target = useMemo(() => targetOf(query, args), [query, args?.category]);
  const skipped = args === "skip";
  const key = target ? `${target.kind}:${target.category || "all"}` : "";

  const [remote, setRemote] = useState<T | undefined>(undefined);
  const [offline, setOffline] = useState<T | undefined>(undefined);

  useEffect(() => {
    if (!target || skipped) {
      setRemote(undefined);
      setOffline(undefined);
      return;
    }

    let alive = true;
    setRemote(undefined);
    setOffline(undefined);

    if (target.kind === "stats") {
      fetchPublicStats()
        .then((value) => {
          if (alive && value) setRemote(value as unknown as T);
        })
        .catch(() => {});
    } else {
      fetchPublicRows(target.kind, target.category)
        .then((rows) => {
          if (alive && rows) setRemote(rows as unknown as T);
        })
        .catch(() => {});
      readCachedRows(target.kind, target.category)
        .then((rows) => {
          if (alive && rows && rows.length > 0) setOffline(rows as unknown as T);
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [key, skipped]);

  const limit = typeof args?.limit === "number" ? args.limit : undefined;
  const shape = (value: T | undefined): T | undefined => {
    if (value === undefined) return undefined;
    if (!limit || target?.kind === "stats" || !Array.isArray(value)) return value;
    return value.slice(0, limit) as unknown as T;
  };

  return live ?? shape(remote) ?? shape(offline);
}
