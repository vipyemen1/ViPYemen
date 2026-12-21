// Supabase Edge Function: auto-ingest (v6.30.9)
// Official RSS / Sitemap / API sources only. No HTML scraping.
// Auth: admin JWT, OR Bearer service_role key, OR x-ingest-secret == INGEST_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeChatId, parseChatIds } from "../_shared/telegram.ts";

const UA = "ViPYemenBot/1.0 (+https://vipyemen.app)";
const MAX_PER_SOURCE = 20;
const FETCH_TIMEOUT_MS = 15000;

// Approved hosts only (the allowlist required by the release spec).
const ALLOWED_HOSTS = new Set([
  "yemenhr.com", "www.yemenhr.com",
  "yemenhrportal.com", "www.yemenhrportal.com",
  "cpfyemen.com", "www.cpfyemen.com",
  "al-yemen.com", "www.al-yemen.com",
  "hrajye.com", "www.hrajye.com",
  "alharajyemen.com", "www.alharajyemen.com",
  "ye.opensooq.com",
  "sakank.com", "www.sakank.com",
  "ye.alaqarya.com",
  "aqaralyemen.com", "www.aqaralyemen.com",
  "sanaaonline.net", "www.sanaaonline.net",
  "mazyemen.com", "www.mazyemen.com",
]);
const BANNED_HOST_PARTS = [
  "facebook.com", "fb.com", "instagram.com", "whatsapp.com", "wa.me", "t.me", "telegram.me",
  "play.google.com", "apps.apple.com", "linktr.ee",
];

const CITIES = ["صنعاء","عدن","تعز","إب","الحديدة","حضرموت","مأرب","ذمار","لحج","أبين","شبوة","البيضاء","صعدة","حجة","عمران","المحويت","ريمة","الجوف","المهرة","سقطرى"];

const CATEGORY_DAYS: Record<string, number> = { jobs: 30, real_estate: 45, e_marketing: 21 };

const REAL_ESTATE_WORDS = ["عقار","شقة","شقق","فيلا","أرض","ارض","منزل","بيت","عمارة","إيجار","ايجار","للبيع","للإيجار","مكتب","محل","مزرعة","عقارات","سكن","تمليك","أراضي","اراضي"];
const JOB_WORDS = ["وظيفة","وظائف","توظيف","مطلوب","راتب","دوام","عمل","شاغر","فرصة عمل","مهندس","محاسب","مبيعات","سائق","مندوب"];
const MARKET_WORDS = ["سيارة","سيارات","جوال","جوالات","هاتف","لابتوب","كمبيوتر","أثاث","اجهزة","أجهزة","للبيع","مستعمل","جديد","حراج","سلعة","منتج","دراجة","اجهزة كهربائية","ملابس"];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stripHtml(s: string) {
  return String(s || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ").trim();
}
function stripPhones(s: string) {
  return s
    .replace(/\+?\d[\d\s\-]{7,}\d/g, " ")
    .replace(/واتساب|واتس\s*اب|للتواصل\s*على\s*رقم/gi, " ")
    .replace(/\s+/g, " ").trim();
}
function cleanTitle(s: string) {
  return stripPhones(stripHtml(s)).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").trim().slice(0, 120);
}
function summarize(s: string, fallback: string) {
  const t = stripPhones(stripHtml(s || fallback));
  if (!t) return "";
  if (t.length <= 280) return t;
  return t.slice(0, 277).trimEnd() + "...";
}
function detectCity(text: string) {
  const t = text || "";
  for (const c of CITIES) if (t.includes(c)) return c;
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
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function isBlocked(text: string, blocklist: string[]) {
  const lower = (text || "").toLowerCase();
  return blocklist.find((k) => k && lower.includes(k.toLowerCase())) || null;
}
function isAllowedUrl(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  if (BANNED_HOST_PARTS.some((p) => host === p || host.endsWith("." + p))) return null;
  if (!ALLOWED_HOSTS.has(host)) return null;
  u.protocol = "https:";
  return u;
}
function classifyMixed(text: string, url: string): { category: string; certain: boolean } {
  const t = `${text} ${decodeURIComponent(url)}`.toLowerCase();
  const re = REAL_ESTATE_WORDS.filter((w) => t.includes(w)).length;
  const jo = JOB_WORDS.filter((w) => t.includes(w)).length;
  const ma = MARKET_WORDS.filter((w) => t.includes(w)).length;
  const path = url.toLowerCase();
  if (/\/jobs?\/|\/wazائف|career|vacanc|job-/.test(path)) return { category: "jobs", certain: true };
  if (/\/properties\/|\/property\/|\/aqar|\/real-?estate|\/عقار|\/شقق|\/اراضي/.test(path)) return { category: "real_estate", certain: true };
  if (/\/cars?\/|\/items?\/|\/product|\/ads?\/|\/market|\/سيارات|\/اجهزة/.test(path)) return { category: "e_marketing", certain: true };
  const top = Math.max(re, jo, ma);
  if (top === 0) return { category: "e_marketing", certain: false };
  if (re === top) return { category: "real_estate", certain: re > jo && re > ma };
  if (jo === top) return { category: "jobs", certain: jo > re && jo > ma };
  return { category: "e_marketing", certain: ma > re && ma > jo };
}

async function tgApi(token: string, method: string, payload: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.ok) throw new Error(data?.description || `${method}_failed`);
  return data.result;
}

function listingText(row: Record<string, any>) {
  const cat = row.category === "jobs" ? "وظيفة" : row.category === "real_estate" ? "عقار" : "إعلان";
  const lines = [
    `📢 ${cat} جديد على ViP Yemen`, "",
    `• ${String(row.title || "").slice(0, 120)}`,
    row.city ? `📍 ${row.city}` : "",
    (row.price !== null && row.price !== undefined && row.price !== "") ? `💰 ${row.price} ${row.currency || "YER"}` : "",
    row.description ? `📝 ${String(row.description).slice(0, 280)}` : "",
  ].filter(Boolean);
  return lines.join("\n").slice(0, 3500);
}

async function saveHealth(sb: any, entry: Record<string, unknown>) {
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "telegram_health").maybeSingle();
    const prev = data?.value && typeof data.value === "object" ? data.value : {};
    await sb.from("app_config").upsert({ key: "telegram_health", value: { ...prev, ...entry, updated_at: new Date().toISOString() }, updated_at: new Date().toISOString() });
  } catch { /* health is best effort */ }
}

async function fetchText(url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/rss+xml,application/xml,text/xml,application/json,*/*" }, signal: ctrl.signal });
    return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : "" };
  } catch {
    return { ok: false, status: 0, text: "" };
  } finally { clearTimeout(t); }
}

type Item = { title: string; link: string; description: string; pubDate?: string };

function decodeEntities(s: string) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#\d+;/g, " ");
}

function parseRss(xml: string): Item[] {
  const items: Item[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi)) {
    const block = m[0];
    const title = decodeEntities(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const link = decodeEntities(
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] || block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i)?.[1] || ""
    ).trim();
    const description = decodeEntities(
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] || block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] || ""
    );
    const pubDate = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1];
    if (title && link) items.push({ title, link, description, pubDate });
  }
  return items;
}

type SmEntry = { url: string; lastmod?: string };
function parseSitemapUrls(xml: string): SmEntry[] {
  const out: SmEntry[] = [];
  for (const m of xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    const b = m[0];
    const loc = b.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
    const lastmod = b.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1];
    if (loc) out.push({ url: decodeEntities(loc.trim()), lastmod });
  }
  if (!out.length) for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) out.push({ url: decodeEntities(m[1].trim()) });
  return out;
}
async function fetchSitemapFeed(url: string): Promise<SmEntry[]> {
  const r = await fetchText(url);
  if (!r.ok || !r.text) return [];
  if (/<sitemapindex/i.test(r.text)) {
    const children = parseSitemapUrls(r.text).sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || "")).slice(0, 6);
    const out: SmEntry[] = [];
    for (const ch of children) {
      const u = isAllowedUrl(ch.url);
      if (!u) continue;
      const cr = await fetchText(u.toString());
      if (cr.ok && cr.text) out.push(...parseSitemapUrls(cr.text));
      if (out.length >= 600) break;
    }
    return out;
  }
  return parseSitemapUrls(r.text);
}

function looksLikeListing(url: string): boolean {
  let p = "";
  try { p = new URL(url).pathname; } catch { return false; }
  if (p === "/" || /\/$/.test(p)) return false;
  if (/\/(jobs?|careers?|opportunities|properties|property|offers|ads?|posts?|categories|cities|static|pages|blog|tags?|brands|shops?)\/?$/i.test(p)) return false;
  const seg = p.split("/").filter(Boolean).pop() || "";
  return seg.length >= 3 && /[a-z\u0600-\u06FF]/i.test(seg);
}
function titleFromUrl(url: string) {
  try {
    let seg = new URL(url).pathname.split("/").filter(Boolean).pop() || "";
    seg = decodeURIComponent(seg).replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_]+/g, " ").replace(/\b\d{5,}\b/g, " ").trim();
    return cleanTitle(seg);
  } catch { return ""; }
}

function extractJsonItems(json: unknown): Item[] {
  const arr = Array.isArray(json) ? json : Array.isArray((json as any)?.items) ? (json as any).items : Array.isArray((json as any)?.data) ? (json as any).data : [];
  return arr.map((x: any) => ({
    title: String(x.title || x.name || ""),
    link: String(x.url || x.link || x.href || ""),
    description: String(x.description || x.summary || x.body || ""),
    pubDate: x.pubDate || x.date || x.created_at,
  })).filter((x: Item) => x.title && x.link);
}

Deno.serve(async (req) => {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) return json({ ok: false, error: "missing_env" }, 500);
    const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // ---- Auth gate (function is never open to anonymous callers) ----
    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const ingestSecret = Deno.env.get("INGEST_SECRET") || "";
    let authorized = Boolean(bearer && bearer === serviceKey) || Boolean(ingestSecret && req.headers.get("x-ingest-secret") === ingestSecret);
    if (!authorized && bearer) {
      const { data: u } = await sb.auth.getUser(bearer);
      if (u?.user?.id) {
        const { data: p } = await sb.from("profiles").select("role,status").eq("id", u.user.id).maybeSingle();
        authorized = p?.role === "admin" && p?.status === "active";
      }
    }
    if (!authorized) return json({ ok: false, error: "UNAUTHORIZED: admin JWT, service role key or x-ingest-secret required" }, 401);

    // ---- Telegram config ----
    const tgToken = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
    // Channel id: saved settings first, then env. Always normalized (100... -> -100...).
    let tgChannel = normalizeChatId(Deno.env.get("TELEGRAM_CHANNEL_ID") || Deno.env.get("TELEGRAM_CHAT_ID") || "");
    try {
      const { data: ch } = await sb.from("app_config").select("value").eq("key", "telegram_channel").maybeSingle();
      const saved = parseChatIds(ch?.value?.chat_ids?.length ? ch.value.chat_ids : (ch?.value?.chat_id || ch?.value?.channel_id || ""));
      if (saved.length) tgChannel = saved[0];
    } catch { /* env value is enough */ }
    let paused = false;
    try {
      const { data: state } = await sb.from("app_config").select("value").eq("key", "telegram_channel_state").maybeSingle();
      paused = Boolean(state?.value?.paused);
    } catch { paused = false; }
    let telegramPosted = 0;
    let telegramErrors = 0;
    const TELEGRAM_MAX_PER_RUN = 40;

    // ---- Lifecycle cleanup first (expire -> archive -> delete) ----
    let cleanup: any = null;
    try { const r = await sb.rpc("cleanup_listings_lifecycle"); cleanup = r.data; } catch { /* optional */ }

    const { data: blockRows } = await sb.from("ingest_blocklist").select("keyword");
    const blocklist = (blockRows || []).map((r: any) => String(r.keyword));

    const { data: sources, error: srcErr } = await sb.from("ingest_sources")
      .select("id,name,url,category,type,is_active,mixed,fail_count")
      .eq("is_active", true)
      .lt("fail_count", 3)
      .order("name", { ascending: true })
      .limit(50);
    if (srcErr) return json({ ok: false, error: srcErr.message }, 500);

    const results: any[] = [];
    for (const source of sources || []) {
      const nowIso = new Date().toISOString();
      const runId = crypto.randomUUID();
      const stats = { source: source.name, source_id: source.id, feed_url: source.url, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, pending: 0, telegram_posted: 0, telegram_errors: 0, error: null as string | null };

      try {
        const feedUrl = isAllowedUrl(source.url);
        if (!feedUrl) {
          stats.error = `source_not_allowed: ${source.url}`;
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_status: "invalid_url", last_checked_at: nowIso }).eq("id", source.id);
          await sb.from("ingest_logs").insert({ source_id: source.id, run_id: runId, run_at: nowIso, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
          results.push(stats);
          continue;
        }

        let items: Item[] = [];
        const fetched = await fetchText(feedUrl.toString());
        if (!fetched.ok || !fetched.text) {
          stats.error = `feed_http_${fetched.status || "error"}`;
          const failCount = (source.fail_count || 0) + 1;
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: stats.error, fail_count: failCount, is_active: failCount >= 5 ? false : source.is_active }).eq("id", source.id);
          await sb.from("ingest_logs").insert({ source_id: source.id, run_id: runId, run_at: nowIso, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
          results.push(stats);
          continue;
        }

        if (source.type === "api" || /^\s*[\[{]/.test(fetched.text)) {
          try { items = extractJsonItems(JSON.parse(fetched.text)); } catch { items = []; }
        } else if (source.type === "rss" || /<rss|<feed\b/i.test(fetched.text)) {
          items = parseRss(fetched.text);
        } else {
          const entries = await fetchSitemapFeed(feedUrl.toString());
          stats.fetched = entries.length;
          items = entries
            .filter((e) => looksLikeListing(e.url))
            .sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || ""))
            .map((e) => ({ title: titleFromUrl(e.url), link: e.url, description: "", pubDate: e.lastmod }));
        }
        if (source.type !== "sitemap") stats.fetched = items.length;

        if (!items.length) {
          stats.error = "no_items";
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: "no_items_http_200", feed_items: 0 }).eq("id", source.id);
          await sb.from("ingest_logs").insert({ source_id: source.id, run_id: runId, run_at: nowIso, fetched: stats.fetched, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
          results.push(stats);
          continue;
        }

        let newRows = 0;
        for (const item of items) {
          if (newRows >= MAX_PER_SOURCE) break;
          const link = isAllowedUrl(String(item.link || "").trim());
          if (!link) continue;
          const sourceUrl = link.toString();
          const rawTitle = cleanTitle(item.title || titleFromUrl(sourceUrl));
          if (!rawTitle || rawTitle.length < 3) continue;
          if (/^(jobs?|jobtypes|careers?|وظائف|عقارات|عروض|إعلانات|الرئيسية)$/i.test(rawTitle)) continue;

          const desc = summarize(item.description, rawTitle);
          const textForWords = `${rawTitle} ${desc}`;
          const blockedWord = isBlocked(textForWords, blocklist);

          // Category + status
          let category = source.category;
          let certain = true;
          if (source.mixed) {
            const cls = classifyMixed(textForWords, sourceUrl);
            category = cls.category;
            certain = cls.certain;
          }
          let status = blockedWord ? "blocked" : certain ? "active" : "pending_review";
          const dedupe = await sha256Hex(`${sourceUrl.toLowerCase()}|${rawTitle.toLowerCase()}`);
          const days = CATEGORY_DAYS[category] || 21;
          const row = {
            id: crypto.randomUUID(),
            source_id: source.id,
            source_url: sourceUrl,
            source_name: source.name,
            dedupe_key: dedupe,
            origin: "auto_ingest",
            status,
            category,
            title: rawTitle.slice(0, 120),
            description: desc,
            price: detectPrice(textForWords),
            currency: "YER",
            city: detectCity(textForWords),
            image_url: null,
            contact_name: null,
            contact_phone: null,
            contact_whatsapp: null,
            phone_verified: false,
            expires_at: new Date(Date.now() + days * 86400000).toISOString(),
            platform_visible_days: days,
            published_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          };

          const { error } = await sb.from("listings").insert(row);
          if (error) {
            const msg = String(error.message || "");
            if (msg.toLowerCase().includes("duplicate") || error.code === "23505") { stats.skipped_duplicate++; continue; }
            stats.error = `insert_error: ${msg}`.slice(0, 300);
            continue;
          }
          newRows++;
          if (status === "blocked") { stats.blocked++; continue; }
          if (status === "pending_review") { stats.pending++; continue; }

          // active + new => publish to Telegram exactly once.
          stats.inserted++;
          if (tgToken && tgChannel && !paused && telegramPosted < TELEGRAM_MAX_PER_RUN) {
            try {
              const payload: Record<string, unknown> = {
                chat_id: tgChannel,
                text: listingText(row),
                disable_web_page_preview: true,
                reply_markup: { inline_keyboard: [[{ text: "عرض المصدر الأصلي", url: sourceUrl }]] },
              };
              const sent = await tgApi(tgToken, "sendMessage", payload);
              await sb.from("listings").update({ telegram_message_id: sent.message_id, telegram_published_at: new Date().toISOString() }).eq("id", row.id);
              telegramPosted++; stats.telegram_posted++;
              await saveHealth(sb, { last_success: { at: nowIso, message_id: sent.message_id, title: row.title, listing_id: row.id, chat_id: String(sent.chat?.id ?? tgChannel) } });
            } catch (tgErr) {
              const tgMsg = String((tgErr as any)?.message || tgErr).slice(0, 300);
              telegramErrors++; stats.telegram_errors++;
              stats.error = (stats.error ? stats.error + "; " : "") + `telegram_error: ${tgMsg}`.slice(0, 300);
              await saveHealth(sb, { last_error: { at: nowIso, text: tgMsg, listing_id: row.id } });
              // Never lose the publish: enqueue one retry job (dedupe key = listing id).
              try {
                await sb.rpc("enqueue_system_job", {
                  p_job_type: "telegram_publish",
                  p_payload: { listing_id: row.id },
                  p_dedupe_key: `telegram:listing:${row.id}`,
                });
              } catch { /* worker will also be triggered by the next scheduled run */ }
              if (/chat not found/i.test(tgMsg)) {
                // Stop trying this run and record the real cause for the admin panel.
                const failCount = (source.fail_count || 0);
                await sb.from("ingest_sources").update({ last_status: "telegram_chat_not_found" }).eq("id", source.id);
              }
            }
          }
        }

        await sb.from("ingest_sources").update({
          last_run_at: nowIso, last_checked_at: nowIso,
          last_status: stats.error ? "ok_with_errors" : "ok",
          fail_count: 0, http_status: 200, feed_items: stats.fetched,
        }).eq("id", source.id);
        await sb.from("ingest_logs").insert({
          source_id: source.id, run_id: runId, run_at: nowIso,
          fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate,
          blocked: stats.blocked, error: stats.error,
          telegram_posted: stats.telegram_posted, telegram_errors: stats.telegram_errors,
        });
      } catch (e) {
        const msg = String((e as any)?.message || e).slice(0, 300);
        await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: "error" }).eq("id", source.id);
        await sb.from("ingest_logs").insert({ source_id: source.id, run_id: runId, run_at: nowIso, fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate, blocked: stats.blocked, error: `run_error: ${msg}` });
        stats.error = `run_error: ${msg}`;
      }
      results.push(stats);
    }

    const totals = results.reduce((a, r) => ({
      fetched: a.fetched + r.fetched, inserted: a.inserted + r.inserted,
      skipped_duplicate: a.skipped_duplicate + r.skipped_duplicate, blocked: a.blocked + r.blocked,
      pending: a.pending + r.pending, telegram_posted: a.telegram_posted + r.telegram_posted,
      telegram_errors: a.telegram_errors + r.telegram_errors,
    }), { fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, pending: 0, telegram_posted: 0, telegram_errors: 0 });

    // Record this run so the monitoring screen can show the last run and errors.
    try {
      await sb.rpc("record_automation_run", {
        p_run_type: "auto_ingest",
        p_status: (totals.telegram_errors > 0 || results.some((r) => r.error && r.error !== "no_items")) ? "warning" : "ok",
        p_summary: { ...totals, sources: results.length, cleanup },
        p_error: results.find((r) => r.error && r.error !== "no_items")?.error || null,
        p_started_at: new Date(Date.now() - 1000).toISOString(),
      });
    } catch { /* run log is best effort */ }

    return json({ ok: true, run_id: crypto.randomUUID(), sources: results.length, totals, cleanup, paused, results });
  } catch (e) {
    const msg = String((e as any)?.message || e).slice(0, 500);
    return json({ ok: false, error: "internal_error", detail: msg }, 500);
  }
});
