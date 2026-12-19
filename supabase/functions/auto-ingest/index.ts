import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const UA = "ViPYemenBot/1.0 (+https://vipyemen.app)";
const MAX_PER_SOURCE = 20;
const FETCH_TIMEOUT_MS = 12000;

const CITIES = ["صنعاء","عدن","تعز","إب","اب","الحديدة","حضرموت","مأرب","ذمار","لحج","أبين","شبوة","البيضاء","صعدة","حجة","عمران","المحويت","ريمة","الجوف","المهرة","سقطرى"];

async function tgSend(token: string, chatId: string, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: false }),
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.ok) throw new Error(data?.description || "telegram_send_failed");
  return data.result;
}

function listingTelegramText(row: any) {
  const cat = row.category === 'jobs' ? 'وظيفة' : row.category === 'real_estate' ? 'عقار' : 'إعلان';
  const lines = [
    `📢 ${cat} جديد على ViP Yemen`,
    '',
    `• ${row.title || ''}`,
    row.city ? `📍 ${row.city}` : '',
    (row.price !== null && row.price !== undefined && row.price !== '') ? `💰 ${row.price} ${row.currency || 'YER'}` : '',
    row.description ? `📝 ${String(row.description).slice(0, 220)}` : '',
    row.source_url ? `🔗 ${row.source_url}` : '',
  ].filter(Boolean);
  return lines.join('\n').slice(0, 3500);
}


function stripHtml(s: string) {
  return s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
function cleanTitle(s: string) {
  return stripHtml(s).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").trim().slice(0, 120);
}
function summarize(s: string) {
  const t = stripHtml(s).replace(/\s+/g, " ").trim();
  if (t.length <= 280) return t;
  return t.slice(0, 277).trimEnd() + "...";
}
function detectCity(text: string) {
  const t = text || "";
  for (const c of CITIES) if (t.includes(c)) return c === "اب" ? "إب" : c;
  return "اليمن";
}
function detectPrice(text: string): number | null {
  const m = (text || "").replace(/,/g, "").match(/(\d{2,9})\s*(?:ريال|YER|ر\.ي|USD|\$|دولار)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}
async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}
function isBlocked(text: string, blocklist: string[]) {
  const lower = (text || "").toLowerCase();
  return blocklist.find(k => lower.includes(k.toLowerCase())) || null;
}
function categoryForSource(sourceCategory: string) {
  if (sourceCategory === "jobs" || sourceCategory === "real_estate" || sourceCategory === "e_marketing") return sourceCategory;
  return "pending_review";
}
function expiresAt(category: string) {
  const days = category === "jobs" ? 30 : category === "real_estate" ? 45 : 21;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}
async function fetchText(url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/rss+xml,application/xml,text/xml,*/*" }, signal: ctrl.signal });
    return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : "" };
  } finally { clearTimeout(t); }
}

function parseRssItems(xml: string) {
  const items: { title: string; link: string; description: string; pubDate?: string }[] = [];
  const itemRe = /<item[\s\S]*?<\/item>|<entry[\s\S]*?<\/entry>/gi;
  for (const m of xml.matchAll(itemRe)) {
    const block = m[0];
    const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
    const link = (block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
    const desc = (block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] || block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
    const pubDate = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1];
    if (link && title) items.push({ title, link, description: desc, pubDate });
  }
  return items;
}
type SitemapEntry = { url: string; lastmod?: string };

function parseSitemapEntriesFromUrls(xml: string) {
  const entries: SitemapEntry[] = [];
  // <url><loc>...</loc><lastmod>...</lastmod></url>
  for (const m of xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    const block = m[0];
    const loc = block.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
    const lastmod = block.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1];
    if (loc) entries.push({ url: loc.trim(), lastmod: lastmod?.trim() });
  }
  if (entries.length) return entries;
  // fallback: bare <loc>
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) entries.push({ url: m[1].trim() });
  return entries;
}

function parseSitemapIndexEntries(xml: string) {
  const entries: SitemapEntry[] = [];
  for (const m of xml.matchAll(/<sitemap\b[\s\S]*?<\/sitemap>/gi)) {
    const block = m[0];
    const loc = block.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
    const lastmod = block.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1];
    if (loc) entries.push({ url: loc.trim(), lastmod: lastmod?.trim() });
  }
  if (entries.length) return entries;
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) entries.push({ url: m[1].trim() });
  return entries;
}

async function fetchSitemapEntries(url: string, depth = 0): Promise<SitemapEntry[]> {
  const r = await fetchText(url);
  if (!r.ok || !r.text) return [];
  const text = r.text;
  // sitemap index -> fetch child sitemaps (newest first), one level deep
  if (/<sitemapindex/i.test(text)) {
    if (depth >= 1) return [];
    const children = parseSitemapIndexEntries(text)
      .sort((a, b) => (b.lastmod || '').localeCompare(a.lastmod || ''))
      .slice(0, 10);
    const out: SitemapEntry[] = [];
    for (const child of children) {
      out.push(...(await fetchSitemapEntries(child.url, depth + 1)));
    }
    return out;
  }
  return parseSitemapEntriesFromUrls(text);
}

function parseSitemapLocs(xml: string) {
  return parseSitemapEntriesFromUrls(xml).map(e => e.url);
}
function looksLikeListingUrl(url: string) {
  return /job|jobs|vacanc|career|offer|property|real|estate|ad|listing|item|details|product|car|phone|house|land|apartment/i.test(url);
}

Deno.serve(async (req) => {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    // Telegram destination (optional; publish step uses telegram-admin). Support both secret names.
    const telegramBotToken = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
    const telegramChannelId = Deno.env.get("TELEGRAM_CHANNEL_ID") || Deno.env.get("TELEGRAM_CHAT_ID") || "";
    if (!supabaseUrl || !serviceKey) return new Response(JSON.stringify({ ok:false, error: "missing_env", hasUrl: !!supabaseUrl, hasKey: !!serviceKey }), { status: 500, headers: { "Content-Type": "application/json" } });

    const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    let telegramPosted = 0;
    const TELEGRAM_MAX_PER_RUN = 10;

    // archive expired first (cheap)
    try { await sb.rpc("cleanup_listings_lifecycle"); } catch (_) { /* optional */ }

    const { data: blockRows } = await sb.from("ingest_blocklist").select("keyword");
    const blocklist = (blockRows || []).map((r: any) => String(r.keyword));

    const { data: sources, error: srcErr } = await sb.from("ingest_sources")
      .select("id,name,url,category,type,is_active,fail_count")
      .eq("is_active", true)
      .lt("fail_count", 3)
      .limit(10);
    if (srcErr) throw srcErr;

    const results: any[] = [];
    for (const source of (sources || [])) {
      const stats = { source: source.name, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: null as string | null };
      try {
        // Discover feed/sitemap URL
        let candidates: string[] = [source.url];
        try {
          const base = new URL(source.url);
          candidates = source.type === "rss"
            ? [source.url, new URL("/feed", base).toString(), new URL("/rss.xml", base).toString()]
            : [source.url, new URL("/sitemap.xml", base).toString(), new URL("/sitemap_index.xml", base).toString()];
        } catch (_) { /* keep original url only */ }

        let items: { title: string; link: string; description: string }[] = [];
        let lastStatus = 0;
        for (const c of candidates) {
          const r = await fetchText(c);
          lastStatus = r.status;
          if (!r.ok) continue;
          if (source.type === "rss" || /<rss|<feed|<item|<entry/i.test(r.text)) {
            items = parseRssItems(r.text)
              .sort((a, b) => (Date.parse(b.pubDate || '') || 0) - (Date.parse(a.pubDate || '') || 0))
              .map(x => ({ title: x.title, link: x.link, description: x.description || x.title }));
            if (items.length) break;
          }
          // sitemap: support index + lastmod, scan up to 200 listing-like urls
          const entries = await fetchSitemapEntries(c);
          const sorted = entries
            .filter(e => looksLikeListingUrl(e.url))
            .sort((a, b) => (b.lastmod || '').localeCompare(a.lastmod || ''));
          const uniqueUrls = [...new Set(sorted.map(e => e.url))].slice(0, 200);
          if (uniqueUrls.length) {
            items = uniqueUrls.map(u => {
              let slug = u.split("/").filter(Boolean).pop() || "إعلان";
              try { slug = decodeURIComponent(slug); } catch (_) {}
              return { title: slug.replace(/[-_]+/g, " ").slice(0,120), link: u, description: "" };
            });
            break;
          }
        }

        // If still no items, keep source inactive-safe (no HTML scraping) and log
        if (!items.length) {
          const failInc = (lastStatus === 403 || lastStatus === 429) ? 1 : 0;
          await sb.from("ingest_sources").update({ last_run_at: new Date().toISOString(), last_status: lastStatus ? `no_items_http_${lastStatus}` : "no_items", fail_count: (source.fail_count || 0) + failInc, is_active: failInc && (source.fail_count || 0) + 1 >= 3 ? false : source.is_active }).eq("id", source.id);
          await sb.from("ingest_logs").insert({ source_id: source.id, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: lastStatus ? `no_items_http_${lastStatus}` : "no_feed_or_sitemap" });
          stats.error = lastStatus ? `no_items_http_${lastStatus}` : "no_feed_or_sitemap";
          results.push(stats);
          continue;
        }

        // Keep up to 200 candidates; the limit applies to newly inserted rows, not to the first read.
        stats.fetched = items.length;

        let newRows = 0;
        for (const item of items) {
          if (newRows >= MAX_PER_SOURCE) break;
          const title = cleanTitle(item.title || "");
          const sourceUrl = (item.link || "").trim();
          if (!title || !sourceUrl) continue;
          const desc = summarize(item.description || title);
          const blockedWord = isBlocked(`${title} ${desc}`, blocklist);
          const category = categoryForSource(source.category);
          const status = blockedWord ? "blocked" : (category === "pending_review" ? "pending_review" : "active");
          const dedupe = await sha256Hex(`${sourceUrl.toLowerCase().trim()}|${title.toLowerCase().trim()}`);
          const city = detectCity(`${title} ${desc}`);
          const price = detectPrice(`${title} ${desc}`);
          const row = {
            source_id: source.id,
            source_url: sourceUrl,
            source_name: source.name,
            dedupe_key: dedupe,
            origin: "auto_ingest",
            status,
            category: category === "pending_review" ? "e_marketing" : category,
            title,
            description: desc,
            price,
            currency: price ? "YER" : "YER",
            city,
            image_url: null,
            contact_name: null,
            contact_phone: null,
            contact_whatsapp: null,
            expires_at: null,
            published_at: new Date().toISOString(),
          };

          const { error } = await sb.from("listings").insert(row);
          if (!error) newRows++;
          if (error) {
            const msg = String(error.message || "");
            if (msg.toLowerCase().includes("duplicate") || msg.includes("23505")) { stats.skipped_duplicate++; continue; }
            console.error(`[auto-ingest] source=${source.name} insert failed: ${msg}`);
            stats.error = `insert_error: ${msg}`.slice(0, 300);
            continue;
          }
          if (status === "blocked") stats.blocked++; else {
            stats.inserted++;
            // Auto-publish newly inserted active listings to Telegram (best effort)
            if (status === "active" && telegramBotToken && telegramChannelId && telegramPosted < TELEGRAM_MAX_PER_RUN) {
              try {
                await tgSend(telegramBotToken, telegramChannelId, listingTelegramText(row));
                telegramPosted++;
              } catch (tgErr) {
                const tgMsg = String((tgErr as any)?.message || tgErr);
                console.error(`[auto-ingest] source=${source.name} telegram post failed: ${tgMsg}`);
                stats.error = (stats.error ? stats.error + '; ' : '') + `telegram_error: ${tgMsg}`.slice(0, 200);
              }
            }
          }
        }

        await sb.from("ingest_sources").update({ last_run_at: new Date().toISOString(), last_status: "ok", fail_count: 0 }).eq("id", source.id);
        await sb.from("ingest_logs").insert({ source_id: source.id, fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate, blocked: stats.blocked, error: stats.error });
      } catch (e) {
        const msg = String((e as any)?.message || e);
        const status = msg.includes("403") ? 403 : msg.includes("429") ? 429 : 0;
        const failCount = (source.fail_count || 0) + ((status === 403 || status === 429) ? 1 : 0);
        await sb.from("ingest_sources").update({ last_run_at: new Date().toISOString(), last_status: `error`, fail_count: failCount, is_active: failCount >= 3 ? false : source.is_active }).eq("id", source.id);
        console.error(`[auto-ingest] source=${source.name} run failed: ${msg}`);
        await sb.from("ingest_logs").insert({ source_id: source.id, fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate, blocked: stats.blocked, error: `run_error: ${msg}`.slice(0, 300) });
        stats.error = `run_error: ${msg}`.slice(0, 300);
      }
      results.push(stats);
    }

    return new Response(JSON.stringify({ ok: true, sources: results.length, results }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    const msg = String((e as any)?.message || e).slice(0, 500);
    return new Response(JSON.stringify({ ok: false, error: "internal_error", detail: msg }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});

// redeploy trigger: TELEGRAM_BOT_TOKEN rotated
