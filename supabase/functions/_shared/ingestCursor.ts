// v6.32.0: sitemap/feed progress cursor and safe revive values.
// Pure helpers so they can be unit-tested without a database.

/**
 * Rotate the feed item list so the run starts with the item right after
 * `lastUrl` (the last link processed by the previous run). When `lastUrl` is
 * missing or no longer in the list, start from the top.
 */
export function orderItemsForCursor<T extends { link: string }>(items: T[], lastUrl?: string | null): T[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const list = items.slice();
  const last = String(lastUrl || "").trim();
  if (!last) return list;
  const idx = list.findIndex((it) => String(it?.link || "").trim() === last);
  if (idx < 0) return list;
  const next = (idx + 1) % list.length;
  if (next === 0) return list;
  return [...list.slice(next), ...list.slice(0, next)];
}

/**
 * published_at is NOT NULL in the live listings table.
 * Never send null: keep the original value when it exists, else use now().
 */
export function resolvePublishedAt(original: unknown, nowIso: string): string {
  const s = typeof original === "string" ? original.trim() : "";
  return s || nowIso;
}
