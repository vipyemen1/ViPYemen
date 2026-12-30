// ViP Yemen — shared feed parsers for the staged ingest pipeline (v6.41.0).
// Light feed parsing only: no detail pages, no images download here.
import { decodeEntities, extractItemBlockImages, isNonListingUrl } from "./extract.ts";

export const FEED_UA = "ViPYemenBot/2.0 (+https://vipyemen.app)";

export type FeedItem = {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
  images?: string[];
};

export type FeedText = { ok: boolean; status: number; text: string };

export async function fetchText(url: string, timeoutMs = 10000): Promise<FeedText> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": FEED_UA, "Accept": "application/rss+xml,application/xml,text/xml,application/json,*/*" },
      signal: ctrl.signal,
    });
    return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : "" };
  } catch {
    return { ok: false, status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

export function parseRss(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi)) {
    const block = m[0];
    const title = decodeEntities(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const link = decodeEntities(
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ||
      block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ||
      block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i)?.[1] || "",
    ).trim();
    const description = decodeEntities(
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] || "",
    );
    const pubDate = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ||
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1];
    const images = extractItemBlockImages(block, link);
    if (title && link) items.push({ title, link, description, pubDate, images });
  }
  return items;
}

export function parseJsonItems(json: unknown): FeedItem[] {
  const arr = Array.isArray(json) ? json
    : Array.isArray((json as any)?.items) ? (json as any).items
    : Array.isArray((json as any)?.data) ? (json as any).data
    : [];
  return arr.map((x: any) => {
    const images: string[] = [];
    const add = (u: any) => {
      if (typeof u === "string" && /^https?:\/\//i.test(u) && !images.includes(u)) images.push(u);
    };
    add(x.image || x.image_url || x.imageUrl || x.thumbnail || x.thumb);
    if (Array.isArray(x.images)) x.images.forEach((im: any) => add(typeof im === "string" ? im : im?.url || im?.src));
    return {
      title: String(x.title || x.name || ""),
      link: String(x.url || x.link || x.href || ""),
      description: String(x.description || x.summary || x.body || ""),
      pubDate: x.pubDate || x.date || x.created_at,
      images,
    };
  }).filter((x) => x.title && x.link);
}

export type SitemapEntry = { url: string; lastmod?: string };

export function parseSitemapUrls(xml: string): SitemapEntry[] {
  const out: SitemapEntry[] = [];
  for (const m of xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    const b = m[0];
    const loc = b.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
    const lastmod = b.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1];
    if (loc) out.push({ url: decodeEntities(loc.trim()), lastmod });
  }
  if (!out.length) {
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      out.push({ url: decodeEntities(m[1].trim()) });
    }
  }
  return out;
}

export async function fetchSitemapEntries(
  url: string,
  isAllowed: (raw: string) => boolean,
  maxEntries = 600,
): Promise<SitemapEntry[]> {
  const r = await fetchText(url);
  if (!r.ok || !r.text) return [];
  if (/<sitemapindex/i.test(r.text)) {
    const children = parseSitemapUrls(r.text).sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || "")).slice(0, 6);
    const out: SitemapEntry[] = [];
    for (const ch of children) {
      if (!isAllowed(ch.url)) continue;
      const cr = await fetchText(ch.url);
      if (cr.ok && cr.text) out.push(...parseSitemapUrls(cr.text));
      if (out.length >= maxEntries) break;
    }
    return out;
  }
  return parseSitemapUrls(r.text);
}

export function looksLikeListing(url: string, rejectedPaths?: string[] | null): boolean {
  if (isNonListingUrl(url, rejectedPaths)) return false;
  let p = "";
  try { p = new URL(url).pathname; } catch { return false; }
  if (p === "/" || /\/$/.test(p)) return false;
  if (/\/(jobs?|careers?|opportunities|properties|property|offers|ads?|posts?|categories|cities|static|pages|blog|tags?|brands|shops?)\/?$/i.test(p)) return false;
  const seg = p.split("/").filter(Boolean).pop() || "";
  return seg.length >= 3 && /[a-z\u0600-\u06FF]/i.test(seg);
}

/** Parse an item date (RFC822, ISO or lastmod) to epoch ms, or null. Clamps future dates. */
export function itemTime(item: FeedItem, nowMs = Date.now()): number | null {
  const raw = String(item.pubDate || "").trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  if (ms > nowMs + 36 * 3600 * 1000) return null;
  return ms;
}
