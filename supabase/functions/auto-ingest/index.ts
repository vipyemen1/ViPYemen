// Supabase Edge Function: auto-ingest (v6.30.9)
// Official RSS / Sitemap / API sources only. No HTML scraping.
// Auth: admin JWT, OR Bearer service_role key, OR x-ingest-secret == INGEST_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeChatId, parseChatIds } from "../_shared/telegram.ts";
import {
  stripHtml as xStripHtml, cleanTitle as xCleanTitle, detectCity as xDetectCity, detectPrice as xDetectPrice,
  extractPhones, detectDistrict, detectPropertyType, detectArea, detectPurpose, stripTitleFromDescription,
  extractFromHtml, fetchPageHtml, extractItemBlockImages, rehostImages, isNonListingUrl, extractListingCode,
  canonicalSourceKey, urlLocale, hrajyeIdUrl, categoryFromSourceCategory,
} from "../_shared/extract.ts";
import { listingQualityMissing, ingestRejectionReasons } from "../_shared/quality.ts";
import { setAppConfig } from "../_shared/appConfig.ts";
import { isServiceRoleKey } from "../_shared/auth.ts";

const UA = "ViPYemenBot/1.0 (+https://vipyemen.app)";
const MAX_PER_SOURCE = 10;
// v6.31.4: direct auto-publish from ingest is OFF until proven with real items.
// Every new item goes to pending_review (quarantine) or rejected; never active.
const DIRECT_PUBLISH_ENABLED = false;
const FETCH_TIMEOUT_MS = 10000;
// Supabase Edge Function idle timeout is 150s. Keep every run well below it
// and continue the remaining work on the next scheduled run.
const TIME_BUDGET_MS = 95000;
const MAX_SOURCES_PER_RUN = 8;
let RUN_STARTED_AT = Date.now();
const timeLeft = () => Date.now() - RUN_STARTED_AT < TIME_BUDGET_MS;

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
// v6.31.4: removed the old summarize fallback helper. A missing description
// must stay empty and cause rejection; it must never be invented from the title or URL.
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

async function insertIngestLog(sb: any, payload: Record<string, any>) {
  const full = { pending: 0, rejected: 0, published: 0, skipped_non_listing: 0, skip_reasons: {}, reject_reasons: {}, ...payload };
  const { error } = await sb.from("ingest_logs").insert(full);
  if (error && /(pending|rejected|published|skipped_non_listing|skip_reasons|reject_reasons)/i.test(String(error.message || ""))) {
    const legacy = { ...payload };
    delete legacy.pending; delete legacy.rejected; delete legacy.published;
    delete legacy.skipped_non_listing; delete legacy.skip_reasons; delete legacy.reject_reasons;
    await sb.from("ingest_logs").insert(legacy);
  }
}

// Find rows already stored for the same ad (locale variants / hrajye ID slug variants).
async function findExistingByUrl(sb: any, sourceUrl: string) {
  const canon = canonicalSourceKey(sourceUrl) || sourceUrl.toLowerCase();
  const cols = "id,title,status,source_url,dedupe_key";
  let rows: any[] = [];
  try {
    const u = new URL(sourceUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "hrajye.com") {
      const m = u.pathname.match(/^\/(\d+)(?:\/|$)/);
      if (m) {
        const { data } = await sb.from("listings").select(cols).like("source_url", `https://hrajye.com/${m[1]}/%`).limit(20);
        rows = data || [];
      }
    } else {
      const path = u.pathname.replace(LOCALE_PREFIX_RE, "").replace(/\/+$/, "");
      const hosts = host.startsWith("www.") ? [host] : [host, `www.${host}`];
      const variants: string[] = [sourceUrl];
      for (const h of hosts) {
        for (const p of [path, `/ar${path}`, `/en${path}`]) variants.push(`https://${h}${p || "/"}`);
      }
      const { data } = await sb.from("listings").select(cols).in("source_url", Array.from(new Set(variants))).limit(30);
      rows = data || [];
    }
  } catch { rows = []; }
  return { canon, rows };
}

const LOCALE_PREFIX_RE = /^\/(ar|en|fr|de|es|tr|ur|id)(?:-[a-z]{2})?(?=\/|$)/i;

async function saveHealth(sb: any, entry: Record<string, unknown>) {
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "telegram_health").maybeSingle();
    const prev = data?.value && typeof data.value === "object" ? data.value : {};
    await setAppConfig(sb, "telegram_health", { ...prev, ...entry, updated_at: new Date().toISOString() });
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

type Item = { title: string; link: string; description: string; pubDate?: string; images?: string[] };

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
    // استخراج صور المنشور من enclosure / media:content / media:thumbnail / <img> بأكبر حجم متاح
    const images = extractItemBlockImages(block, link);
    if (title && link) items.push({ title, link, description, pubDate, images });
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

function looksLikeListing(url: string, rejectedPaths?: string[] | null): boolean {
  if (isNonListingUrl(url, rejectedPaths)) return false;
  let p = "";
  try { p = new URL(url).pathname; } catch { return false; }
  if (p === "/" || /\/$/.test(p)) return false;
  if (/\/(jobs?|careers?|opportunities|properties|property|offers|ads?|posts?|categories|cities|static|pages|blog|tags?|brands|shops?)\/?$/i.test(p)) return false;
  const seg = p.split("/").filter(Boolean).pop() || "";
  return seg.length >= 3 && /[a-z\u0600-\u06FF]/i.test(seg);
}
// v6.31.4: titleFromUrl was removed on purpose. The old fallback turned
// /property/SA-BFA56A into the title "SA BFA56A". Titles must come from the
// feed or the source page, or the item is rejected.

function extractJsonItems(json: unknown): Item[] {
  const arr = Array.isArray(json) ? json : Array.isArray((json as any)?.items) ? (json as any).items : Array.isArray((json as any)?.data) ? (json as any).data : [];
  return arr.map((x: any) => {
    const images: string[] = [];
    const add = (u: any) => { if (typeof u === "string" && /^https?:\/\//i.test(u) && !images.includes(u)) images.push(u); };
    add(x.image || x.image_url || x.imageUrl || x.thumbnail || x.thumb);
    if (Array.isArray(x.images)) x.images.forEach((im: any) => add(typeof im === "string" ? im : im?.url || im?.src));
    return {
      title: String(x.title || x.name || ""),
      link: String(x.url || x.link || x.href || ""),
      description: String(x.description || x.summary || x.body || ""),
      pubDate: x.pubDate || x.date || x.created_at,
      images,
    };
  }).filter((x: Item) => x.title && x.link);
}

// تعبئة رجعية: تُستعاد الصور والأسعار والموقع والمواصفات من صفحة المصدر
// وتُعاد الصور إلى Supabase Storage. أي إعلان منشور يبقى ناقصاً يُعاد للمراجعة.
async function runBackfill(sb: any, limit = 30) {
  const started = Date.now();
  const stats = { checked: 0, enriched_images: 0, enriched_price: 0, enriched_fields: 0, hidden_incomplete: 0, recovered_active: 0, still_missing: 0, updated: 0, errors: [] as string[] };
  const { data: rows, error } = await sb.from("listings").select("*")
    .in("status", ["active", "pending_review", "sold", "hired", "vacant"])
    .not("source_url", "is", null)
    .order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const targets = (rows || []).filter((r: any) => {
    if (r.quality_override) return false;
    const missing = listingQualityMissing(r);
    const phoneInTitle = /\+?\d[\d\s\-]{7,}\d/.test(String(r.title || ""));
    return missing.length > 0 || phoneInTitle;
  }).slice(0, limit);
  for (const r of targets) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    stats.checked++;
    try {
      const url = isAllowedUrl(String(r.source_url || ""));
      if (!url) continue;
      // Do not backfill non-listing site pages (tags, companies, about, blogs...).
      if (isNonListingUrl(url.toString())) { stats.still_missing++; continue; }
      const html = await fetchPageHtml(url.toString());
      if (!html) { stats.still_missing++; continue; }
      const page = extractFromHtml(html, url.toString());
      const existingFields = r.fields && typeof r.fields === "object" ? r.fields : {};
      let title = xCleanTitle(r.title || "");
      if (!/[\u0600-\u06FF]/.test(title) && page.title && /[\u0600-\u06FF]/.test(page.title)) title = xCleanTitle(page.title);
      title = xCleanTitle(title).slice(0, 120);
      let description = stripTitleFromDescription(r.description || "", title);
      if (!description && page.description) description = stripTitleFromDescription(page.description, title);
      description = description.slice(0, 1500);
      const combined = `${title} ${description} ${page.rawText}`;
      const detected = xDetectPrice(combined);
      const price = Number(r.price) > 0 ? Number(r.price) : (detected.price || page.price || null);
      const currency = Number(r.price) > 0 ? (r.currency || "YER") : (detected.price ? detected.currency : (page.currency || r.currency || "YER"));
      const cityExisting = String(r.city || "").trim();
      const genericCity = !cityExisting || ["اليمن", "yemen", "الجمهورية اليمنية"].includes(cityExisting.toLowerCase());
      const city = (genericCity ? (xDetectCity(combined) || page.city || cityExisting) : cityExisting) || null;
      const fields: Record<string, any> = { ...existingFields };
      const propertyType = fields.propertyType || detectPropertyType(combined) || page.propertyType;
      if (propertyType) fields.propertyType = propertyType;
      const area = fields.area || detectArea(page.rawText || combined) || page.area;
      if (area) fields.area = area;
      const district = fields.district || detectDistrict(combined) || page.district;
      if (district) fields.district = district;
      if (!fields.purpose) { const purpose = detectPurpose(combined) || page.purpose; if (purpose) fields.purpose = purpose; }
      let images: string[] = Array.isArray(fields.images) ? fields.images.filter((u: any) => typeof u === "string" && /^https?:\/\//.test(u)) : [];
      let imageUrl: string | null = r.image_url || fields.imageUrl || images[0] || null;
      if (!imageUrl && page.images.length) {
        const rehosted = await rehostImages(sb, r.id, page.images, 8);
        if (rehosted.stored.length) {
          images = rehosted.stored; imageUrl = images[0]; fields.images = images; fields.imageUrl = imageUrl;
          stats.enriched_images++;
        }
      }
      const phones = extractPhones(`${r.description || ""} ${page.rawText}`);
      const contactPhone = r.contact_phone || (phones[0] ? `+${phones[0]}` : null);
      const merged = { ...r, title, description, price, currency, city, image_url: imageUrl, fields, contact_phone: contactPhone, quality_override: Boolean(r.quality_override) };
      const missing = listingQualityMissing(merged);
      const patch: any = { title, description, price, currency, city, image_url: imageUrl, fields, updated_at: new Date().toISOString() };
      if (!r.contact_phone && contactPhone) patch.contact_phone = contactPhone;
      if (!r.contact_whatsapp && contactPhone) patch.contact_whatsapp = contactPhone;
      if (price && !(Number(r.price) > 0)) stats.enriched_price++;
      if (title !== (r.title || "") || description !== (r.description || "") || fields.propertyType !== existingFields.propertyType || fields.area !== existingFields.area || fields.district !== existingFields.district || contactPhone !== (r.contact_phone || null)) stats.enriched_fields++;
      if (missing.length > 0) {
        if (["active", "sold", "hired", "vacant"].includes(String(r.status))) { patch.status = "pending_review"; stats.hidden_incomplete++; }
        patch.admin_note = `بوابة الجودة — ناقص: ${missing.join("، ")}`;
        stats.still_missing++;
      } else if (r.status === "active") {
        stats.recovered_active++;
      }
      const { error: uErr } = await sb.from("listings").update(patch).eq("id", r.id);
      if (uErr) { stats.errors.push(`${r.id}: ${uErr.message}`.slice(0, 200)); continue; }
      stats.updated++;
    } catch (e) {
      stats.errors.push(`${r.id}: ${String((e as any)?.message || e)}`.slice(0, 200));
    }
  }
  return stats;
}

Deno.serve(async (req) => {
  RUN_STARTED_AT = Date.now();
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) return json({ ok: false, error: "missing_env" }, 500);
    const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // ---- Auth gate (function is never open to anonymous callers) ----
    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const ingestSecret = Deno.env.get("INGEST_SECRET") || "";
    let authorized = (await isServiceRoleKey(supabaseUrl, bearer, serviceKey)) || Boolean(ingestSecret && req.headers.get("x-ingest-secret") === ingestSecret);
    if (!authorized && bearer) {
      const { data: u } = await sb.auth.getUser(bearer);
      if (u?.user?.id) {
        const { data: p } = await sb.from("profiles").select("role,status").eq("id", u.user.id).maybeSingle();
        authorized = p?.role === "admin" && p?.status === "active";
      }
    }
    if (!authorized) return json({ ok: false, error: "UNAUTHORIZED: admin JWT, service role key or x-ingest-secret required" }, 401);

    let body: Record<string, any> = {};
    try { body = await req.json(); } catch { /* empty body = sync */ }
    const action = String(body.action || "sync");
    if (action === "backfill") {
      const startedAt = new Date().toISOString();
      const limit = Math.min(Math.max(Number(body.limit) || 30, 1), 100);
      try {
        const backfill = await runBackfill(sb, limit);
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "backfill",
            p_status: backfill.errors.length ? "warning" : "ok",
            p_summary: backfill,
            p_error: backfill.errors[0] || null,
            p_started_at: startedAt,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, backfill });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 300) }, 500);
      }
    }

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
    // إيقاف النشر التلقائي من المصادر (تنظيف عاجل / بوابة الجودة):
    // العناصر الجديدة تدخل المراجعة فقط ولا تُنشر مباشرة.
    // افتراضياً النشر التلقائي متوقف: لا ينشر إلا إذا ضبطت الإدارة auto_publish_paused=false صراحةً.
    let autoPublishPaused = true;
    try {
      const { data: ac } = await sb.from("app_config").select("value").eq("key", "automation_control").maybeSingle();
      autoPublishPaused = ac?.value?.auto_publish_paused !== false;
    } catch { autoPublishPaused = true; }
    let telegramPosted = 0;
    let telegramErrors = 0;
    const TELEGRAM_MAX_PER_RUN = 40;

    // ---- Lifecycle cleanup first (expire -> archive -> delete) ----
    let cleanup: any = null;
    try { const r = await sb.rpc("cleanup_listings_lifecycle"); cleanup = r.data; } catch { /* optional */ }

    const { data: blockRows } = await sb.from("ingest_blocklist").select("keyword");
    const blocklist = (blockRows || []).map((r: any) => String(r.keyword));

    let sourcesRes = await sb.from("ingest_sources")
      .select("id,name,url,category,type,is_active,mixed,fail_count,rejected_paths")
      .eq("is_active", true)
      .lt("fail_count", 3)
      .order("last_run_at", { ascending: true, nullsFirst: true })
      .order("name", { ascending: true })
      .limit(50);
    // Migration v6.31.1 adds rejected_paths; keep working before it is applied.
    if (sourcesRes.error && /rejected_paths/i.test(String(sourcesRes.error.message || ""))) {
      sourcesRes = await sb.from("ingest_sources")
        .select("id,name,url,category,type,is_active,mixed,fail_count")
        .eq("is_active", true)
        .lt("fail_count", 3)
        .order("last_run_at", { ascending: true, nullsFirst: true })
        .order("name", { ascending: true })
        .limit(50);
    }
    const sources = sourcesRes.data;
    const srcErr = sourcesRes.error;
    if (srcErr) return json({ ok: false, error: srcErr.message }, 500);

    // Merge sources that share one host (e.g. حراج اليمن + حراجية = hrajye.com)
    // so the same site is fetched only once per run. Prefer sitemap_opportunities.
    const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return u; } };
    const sourceRank = (s: any) => (String(s.url || "").includes("sitemap_opportunities") ? 0 : 2) + (String(s.url || "").replace(/\/+$/, "").split("/").length <= 3 ? 1 : 0);
    const picked: any[] = [];
    const hostIndex = new Map<string, number>();
    for (const s of sources || []) {
      const h = hostOf(String(s.url || ""));
      if (!hostIndex.has(h)) { hostIndex.set(h, picked.length); picked.push(s); }
      else {
        const i = hostIndex.get(h)!;
        if (sourceRank(s) < sourceRank(picked[i])) picked[i] = s;
      }
    }

    const results: any[] = [];
    for (const source of picked) {
      if (results.length >= MAX_SOURCES_PER_RUN || (results.length > 0 && !timeLeft())) break;
      const nowIso = new Date().toISOString();
      const runId = crypto.randomUUID();
      const stats: any = { source: source.name, source_id: source.id, feed_url: source.url, fetched: 0, inserted: 0, revived: 0, published: 0, pending: 0, rejected: 0, skipped_duplicate: 0, skipped_non_listing: 0, blocked: 0, telegram_posted: 0, telegram_errors: 0, skip_reasons: {} as Record<string, number>, reject_reasons: {} as Record<string, number>, error: null as string | null };
      const bump = (obj: Record<string, number>, key: string) => { obj[key] = (obj[key] || 0) + 1; };

      try {
        const feedUrl = isAllowedUrl(source.url);
        if (!feedUrl) {
          stats.error = `source_not_allowed: ${source.url}`;
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_status: "invalid_url", last_checked_at: nowIso }).eq("id", source.id);
          await insertIngestLog(sb, { source_id: source.id, run_id: runId, run_at: nowIso, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
          results.push(stats);
          continue;
        }

        let items: Item[] = [];
        const fetched = await fetchText(feedUrl.toString());
        if (!fetched.ok || !fetched.text) {
          stats.error = `feed_http_${fetched.status || "error"}`;
          const failCount = (source.fail_count || 0) + 1;
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: stats.error, fail_count: failCount, is_active: failCount >= 5 ? false : source.is_active }).eq("id", source.id);
          await insertIngestLog(sb, { source_id: source.id, run_id: runId, run_at: nowIso, fetched: 0, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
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
            .filter((e) => looksLikeListing(e.url, source.rejected_paths))
            .sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || ""))
            // v6.31.4: never invent a title from the URL slug (SA-BFA56A).
            // Leave it empty so the page title is fetched or the item is rejected.
            .map((e) => ({ title: "", link: e.url, description: "", pubDate: e.lastmod }));
        }
        if (source.type !== "sitemap") stats.fetched = items.length;

        if (!items.length) {
          stats.error = "no_items";
          await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: "no_items_http_200", feed_items: 0 }).eq("id", source.id);
          await insertIngestLog(sb, { source_id: source.id, run_id: runId, run_at: nowIso, fetched: stats.fetched, inserted: 0, skipped_duplicate: 0, blocked: 0, error: stats.error });
          results.push(stats);
          continue;
        }

        let newRows = 0;
        for (const item of items) {
          if (newRows >= MAX_PER_SOURCE || !timeLeft()) break;
          const rawLink = String(item.link || "").trim();
          if (!rawLink) {
            // v6.31.4: missing source link is rejected and recorded, never silent.
            const rejectId = crypto.randomUUID();
            const rejectTitle = xCleanTitle(item.title || "") || "(بلا عنوان)";
            const rejectDedupe = await sha256Hex(`${source.id}|nolink|${rejectTitle}|${rejectId}`);
            const nowR = new Date().toISOString();
            const { error: rejErr } = await sb.from("listings").insert({
              id: rejectId, source_id: source.id, source_url: null, source_name: source.name,
              dedupe_key: rejectDedupe, origin: "auto_ingest", status: "rejected", category: source.category,
              title: rejectTitle.slice(0, 120), description: xStripHtml(item.description || "").slice(0, 1200) || null,
              currency: "YER", fields: { rejectionReasons: ["رابط المصدر مفقود"] },
              admin_note: "بوابة الجودة — مرفوض: رابط المصدر مفقود",
              created_at: nowR, updated_at: nowR,
            });
            if (!rejErr) { newRows++; stats.inserted++; stats.rejected++; }
            else { stats.error = `reject_insert_error: ${String(rejErr.message || "")}`.slice(0, 300); }
            continue;
          }
          const link = isAllowedUrl(rawLink);
          if (!link) { stats.skipped_non_listing++; bump(stats.skip_reasons, "رابط غير مسموح"); continue; }
          let sourceUrl = link.toString();
          // Reject non-listing site pages before any fetch/insert (with recorded reason).
          const nonListingReason = isNonListingUrl(sourceUrl, source.rejected_paths);
          if (nonListingReason) { stats.skipped_non_listing++; bump(stats.skip_reasons, nonListingReason); continue; }
          // v6.31.4: no title fallback from URL/slug. Empty stays empty and is rejected later.
          const rawTitle0 = xCleanTitle(item.title || "");
          if (/^(jobs?|jobtypes|careers?|وظائف|عقارات|عروض|إعلانات|الرئيسية)$/i.test(rawTitle0)) { stats.skipped_non_listing++; bump(stats.skip_reasons, "صفحة قسم/فهرس"); continue; }

          // v6.31.5: URL dedupe before fetch — /en and /ar of one ad are one item.
          // Prefer Arabic; skip the English duplicate when a live copy exists.
          const incomingLocale = urlLocale(sourceUrl);
          const existingInfo = await findExistingByUrl(sb, sourceUrl);
          const existingRows: any[] = existingInfo.rows;
          const canon = existingInfo.canon;
          const liveExisting = existingRows.filter((x: any) => String(x.status || "") !== "rejected");
          if (liveExisting.some((x: any) => urlLocale(String(x.source_url || "")) === incomingLocale)) { stats.skipped_duplicate++; continue; }
          if (incomingLocale === "en" && liveExisting.length) { stats.skipped_duplicate++; continue; }
          if (incomingLocale !== "en" && liveExisting.some((x: any) => urlLocale(String(x.source_url || "")) === "en")) {
            for (const x of liveExisting.filter((r: any) => urlLocale(String(r.source_url || "")) === "en")) {
              await sb.from("listings").update({
                status: "rejected",
                admin_note: "مكرر لغة v6.31.5 — النسخة العربية هي المعتمدة",
                updated_at: new Date().toISOString(),
              }).eq("id", x.id);
            }
          }
          const reusableRejected = existingRows.find((x: any) => String(x.status || "") === "rejected" && canonicalSourceKey(String(x.source_url || "")) === canon);

          // 1) جمع النص والصور من عنصر الخلاصة، ثم من صفحة الإعلان عند النقص
          const feedDesc = xStripHtml(item.description || "");
          const feedImages = Array.isArray(item.images) ? item.images : [];
          const feedText = `${rawTitle0} ${feedDesc}`;
          const feedPrice = xDetectPrice(feedText).price;
          let page: ReturnType<typeof extractFromHtml> | null = null;
          if (!rawTitle0 || !/[\u0600-\u06FF]/.test(rawTitle0) || !feedDesc || feedImages.length === 0 || !feedPrice || !xDetectCity(feedText)) {
            let fetchUrl = sourceUrl;
            let html = await fetchPageHtml(fetchUrl);
            if (!html) {
              const idUrl = hrajyeIdUrl(sourceUrl);
              if (idUrl && idUrl !== fetchUrl) {
                html = await fetchPageHtml(idUrl);
                if (html) { fetchUrl = idUrl; sourceUrl = idUrl; }
              }
            }
            if (html) page = extractFromHtml(html, fetchUrl);
          }
          // عنوان عربي وصفي من الخلاصة أو صفحة المصدر فقط — لا يُخترع من الرابط أبداً
          const baseTitle = /[\u0600-\u06FF]/.test(rawTitle0) ? rawTitle0 : (page?.title && /[\u0600-\u06FF]/.test(page.title) ? page.title : (page?.title || rawTitle0));
          const rawTitle = xCleanTitle(baseTitle);

          // 1ب) منع تكرار اللغة لنفس كود العقار (sakank SA-xxxx):
          // النسخة الإنجليزية لا تُدرج إذا وُجدت العربية، وإن وصلت العربية بعد
          // إدراج الإنجليزية تُخفى الإنجليزية (rejected) ثم تُدرج العربية.
          const listingCode = extractListingCode(sourceUrl);
          const titleIsArabic = /[\u0600-\u06FF]/.test(rawTitle);
          if (listingCode) {
            const { data: sameCodeRows } = await sb.from("listings")
              .select("id,title,status")
              .ilike("source_url", `%/property/${listingCode}%`)
              .limit(20);
            const liveRows = (sameCodeRows || []).filter((x: any) => String(x.status || "") !== "rejected");
            const hasArabic = liveRows.some((x: any) => /[\u0600-\u06FF]/.test(String(x.title || "")));
            const nonArabicRows = liveRows.filter((x: any) => !/[\u0600-\u06FF]/.test(String(x.title || "")));
            if (!titleIsArabic && hasArabic) { stats.skipped_duplicate++; continue; }
            if (titleIsArabic && nonArabicRows.length) {
              for (const x of nonArabicRows) {
                await sb.from("listings").update({
                  status: "rejected",
                  admin_note: `مكرر لغة v6.31.1 — نسخة إنجليزية مكررة لكود ${listingCode}`,
                  updated_at: new Date().toISOString(),
                }).eq("id", x.id);
              }
            }
          }
          const descSource = page?.description || feedDesc;
          const desc = stripTitleFromDescription(descSource, rawTitle).slice(0, 1200);
          const fullText = `${rawTitle} ${desc} ${page?.rawText || ""} ${feedText}`;
          const blockedWord = isBlocked(fullText, blocklist);

          // 2) استخراج الحقول: الصور، السعر، المدينة/الحي، النوع، المساحة، الغرض، الهاتف
          const listingId = reusableRejected?.id || crypto.randomUUID();
          const candidateImages = [...(page?.images || []), ...feedImages];
          const rehosted = candidateImages.length ? await rehostImages(sb, listingId, candidateImages, 8) : { stored: [], failed: [] };
          const detectedPrice = xDetectPrice(fullText);
          const priceInfo = detectedPrice.price ? detectedPrice : (page?.price ? { price: page.price, currency: page.currency || "YER" } : { price: null, currency: "YER" });
          const city = (page?.city || "") || xDetectCity(fullText) || "";
          const district = (page?.district || "") || detectDistrict(fullText) || "";
          const propertyType = page?.propertyType || detectPropertyType(`${rawTitle} ${desc}`) || "";
          const area = page?.area || detectArea(fullText) || "";
          const purpose = page?.purpose || detectPurpose(fullText) || "";
          const phones = page?.phone ? [String(page.phone).replace(/\D/g, "")] : extractPhones(`${feedText} ${page?.rawText || ""}`);
          const contactPhone = phones[0] ? `+${phones[0]}` : null;
          const fields: Record<string, any> = {};
          if (rehosted.stored.length) { fields.imageUrl = rehosted.stored[0]; fields.images = rehosted.stored; }
          if (propertyType) fields.propertyType = propertyType;
          if (area) fields.area = area;
          if (district) fields.district = district;
          if (purpose) fields.purpose = purpose;
          if (page?.sourceCategory) fields.sourceCategory = page.sourceCategory;
          if (page?.sourceSubcategory) fields.sourceSubcategory = page.sourceSubcategory;
          if (/عند\s*التواصل/.test(desc)) fields.priceText = "عند التواصل";
          if (rawTitle0 && /[\u0600-\u06FF]/.test(rawTitle0) && rawTitle0 !== rawTitle) fields.sourceTitle = rawTitle0.slice(0, 200);

          // 3) التصنيف: تصنيف المصدر الأصلي أولاً (hrajye categories/tags)، ثم الافتراضي.
          let category = source.category;
          let certain = true;
          const sourceCat = categoryFromSourceCategory(page?.sourceCategory || "");
          if (sourceCat) {
            category = sourceCat;
            certain = true;
          } else if (source.mixed) {
            const cls = classifyMixed(fullText, sourceUrl);
            category = cls.category;
            certain = cls.certain;
          }
          // Property-only fields make sense only for real-estate listings.
          if (category !== "real_estate") { delete fields.propertyType; delete fields.area; }

          const displayTitle = (rawTitle || "(بلا عنوان)").slice(0, 120);
          const draftRow = {
            title: rawTitle,
            description: desc,
            category,
            price: priceInfo.price,
            currency: priceInfo.currency || "YER",
            city,
            image_url: rehosted.stored[0] || null,
            contact_phone: contactPhone,
            fields,
            quality_override: false,
            source_url: sourceUrl,
          };
          const rejectReasons = ingestRejectionReasons(draftRow);
          const missing = listingQualityMissing(draftRow);
          if (rejectReasons.length) {
            fields.rejectionReasons = rejectReasons;
            fields.rejectedAt = nowIso;
            for (const rr of rejectReasons) bump(stats.reject_reasons, rr);
          }
          // v6.31.4: hard quarantine. DIRECT_PUBLISH_ENABLED is false, so the
          // only outcomes for new auto-ingested rows are pending_review or rejected.
          const canDirectPublish = DIRECT_PUBLISH_ENABLED && !autoPublishPaused && certain && rejectReasons.length === 0 && missing.length === 0;
          const status = blockedWord ? "blocked" : rejectReasons.length > 0 ? "rejected" : canDirectPublish ? "active" : "pending_review";
          const note = blockedWord
            ? `محظور — كلمة محظورة: ${blockedWord}`
            : rejectReasons.length > 0
              ? `بوابة الجودة — مرفوض: ${rejectReasons.join("، ")}`
              : missing.length > 0
                ? `بوابة الجودة — ناقص: ${missing.join("، ")}`
                : "بانتظار المراجعة — النشر التلقائي المباشر معطّل مؤقتاً (وضع الحجر)";
          const dedupe = await sha256Hex(canon);
          const days = CATEGORY_DAYS[category] || 21;
          const activeLike = status === "active";
          const row = {
            id: listingId,
            source_id: source.id,
            source_url: sourceUrl,
            source_name: source.name,
            dedupe_key: dedupe,
            origin: "auto_ingest",
            status,
            category,
            title: displayTitle,
            description: desc || null,
            price: priceInfo.price,
            currency: priceInfo.currency || "YER",
            city: city || null,
            image_url: rehosted.stored[0] || null,
            fields,
            admin_note: note,
            contact_name: null,
            contact_phone: contactPhone,
            contact_whatsapp: contactPhone,
            phone_verified: false,
            expires_at: activeLike ? new Date(Date.now() + days * 86400000).toISOString() : null,
            platform_visible_days: days,
            published_at: activeLike ? nowIso : null,
            created_at: nowIso,
            updated_at: nowIso,
          };

          // v6.31.5: a rejected row with the same source URL is re-evaluated.
          // If the fixed extraction now passes, revive it to pending_review (no new row).
          if (reusableRejected) {
            if (status === "rejected") { newRows++; stats.rejected++; continue; }
            if (status === "blocked") { newRows++; stats.blocked++; continue; }
            const { id: _rid, created_at: _rcreated, dedupe_key: _rdk, ...patch } = row;
            const upd = { ...patch, dedupe_key: reusableRejected.dedupe_key || dedupe };
            const { error: uErr } = await sb.from("listings").update(upd).eq("id", reusableRejected.id);
            if (uErr) { stats.error = `revive_error: ${String(uErr.message || "")}`.slice(0, 300); continue; }
            newRows++;
            stats.inserted++;
            stats.revived++;
            if (status === "pending_review") { stats.pending++; continue; }
            stats.published++;
            continue;
          }

          const { error } = await sb.from("listings").insert(row);
          if (error) {
            const msg = String(error.message || "");
            if (msg.toLowerCase().includes("duplicate") || error.code === "23505") { stats.skipped_duplicate++; continue; }
            stats.error = `insert_error: ${msg}`.slice(0, 300);
            continue;
          }
          newRows++;
          stats.inserted++;
          if (status === "blocked") { stats.blocked++; continue; }
          if (status === "rejected") { stats.rejected++; continue; }
          if (status === "pending_review") { stats.pending++; continue; }

          // active + new => publish to Telegram exactly once (disabled in v6.31.4).
          stats.published++;
          if (DIRECT_PUBLISH_ENABLED && status === "active" && tgToken && tgChannel && !paused && !autoPublishPaused && telegramPosted < TELEGRAM_MAX_PER_RUN) {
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
        await insertIngestLog(sb, {
          source_id: source.id, run_id: runId, run_at: nowIso,
          fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate,
          skipped_non_listing: stats.skipped_non_listing, skip_reasons: stats.skip_reasons, reject_reasons: stats.reject_reasons,
          blocked: stats.blocked, pending: stats.pending, rejected: stats.rejected, published: stats.published,
          error: stats.error, telegram_posted: stats.telegram_posted, telegram_errors: stats.telegram_errors,
        });
      } catch (e) {
        const msg = String((e as any)?.message || e).slice(0, 300);
        await sb.from("ingest_sources").update({ last_run_at: nowIso, last_checked_at: nowIso, last_status: "error" }).eq("id", source.id);
        await insertIngestLog(sb, { source_id: source.id, run_id: runId, run_at: nowIso, fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate, skipped_non_listing: stats.skipped_non_listing, skip_reasons: stats.skip_reasons, reject_reasons: stats.reject_reasons, blocked: stats.blocked, pending: stats.pending, rejected: stats.rejected, published: stats.published, error: `run_error: ${msg}` });
        stats.error = `run_error: ${msg}`;
      }
      results.push(stats);
    }

    const totals = results.reduce((a, r) => ({
      fetched: a.fetched + r.fetched, inserted: a.inserted + r.inserted, revived: a.revived + (r.revived || 0),
      skipped_duplicate: a.skipped_duplicate + r.skipped_duplicate,
      skipped_non_listing: a.skipped_non_listing + r.skipped_non_listing,
      blocked: a.blocked + r.blocked, pending: a.pending + r.pending, rejected: a.rejected + r.rejected,
      published: a.published + r.published, telegram_posted: a.telegram_posted + r.telegram_posted,
      telegram_errors: a.telegram_errors + r.telegram_errors,
    }), { fetched: 0, inserted: 0, revived: 0, skipped_duplicate: 0, skipped_non_listing: 0, blocked: 0, pending: 0, rejected: 0, published: 0, telegram_posted: 0, telegram_errors: 0 });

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
