import { useQuery_experimental } from "convex/react";

/**
 * Reads a Convex query without throwing when the backend is unavailable,
 * disabled, or over quota. Convex's `useQuery` throws server errors into the
 * React tree, which unmounts the whole screen; this variant returns
 * `undefined` so screens keep their normal loading/empty state.
 */
export function useOptionalQuery<T>(query: any, args: any = {}): T | undefined {
  const result = (useQuery_experimental as any)({
    query,
    args,
    throwOnError: false,
  });
  return result.status === "success" ? (result.data as T) : undefined;
}
