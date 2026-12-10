import { useEffect } from "react";
import { useQuery_experimental } from "@/lib/backendShim";

type FunctionReference<T extends string = string, A = any, R = any, V = any> = {
  _args: A;
  _returnType: R;
};
type QueryFailure = { ok: false; error: string };

const LEGACY_SNAPSHOT_PREFIX = "vip_snap_v1:";
let legacySnapshotsCleared = false;

function clearLegacySnapshots(): void {
  if (legacySnapshotsCleared || typeof window === "undefined") return;
  legacySnapshotsCleared = true;
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(LEGACY_SNAPSHOT_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage may be disabled by the browser; live Supabase reads remain unaffected.
  }
}

function useLiveQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: unknown[],
  enabled: boolean,
  exposeError: boolean
): Query["_returnType"] | QueryFailure | undefined {
  const state = (useQuery_experimental as any)({
    query,
    args: !enabled ? "skip" : args.length > 0 ? args[0] : {},
    throwOnError: false,
  }) as
    | { status: "pending" }
    | { status: "success"; data: Query["_returnType"] }
    | { status: "error"; error: Error; result?: QueryFailure };

  if (state.status === "success") return state.data;
  if (exposeError && state.status === "error") {
    return { ok: false, error: state.error?.message || "تعذّر تحميل البيانات من Supabase" };
  }
  return undefined;
}

export function useOptionalQuery<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: unknown[]
): Query["_returnType"] | undefined {
  return useLiveQuery(query, args, true, false);
}

export function useSnapshotQuery<Query extends FunctionReference<"query">>(
  _key: string,
  query: Query,
  ...args: unknown[]
): Query["_returnType"] | QueryFailure | undefined {
  useEffect(() => {
    clearLegacySnapshots();
  }, []);
  return useLiveQuery(query, args, true, true);
}
