// Supabase Edge Function: auto-ingest (v6.30.9)
// Official RSS / Sitemap / API sources only. No HTML scraping.
// Auth: admin JWT, OR Bearer service_role key, OR x-ingest-secret == INGEST_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeChatId, parseChatIds } from "../_shared/telegram.ts";
import { sendListingToChat } from "../_shared/telegramFormat.ts";
// v6.38.0: sakank area from description and datePosted are filled by extractFromHtml.
import {
  stripHtml as xStripHtml, cleanTitle as xCleanTitle, detectCity as xDetectCity, detectPrice as xDetectPrice,
  detectPriceInfo, extractPhones, extractYemeniPhone, detectDistrict, detectPropertyType, detectArea, detectPurpose,
  stripTitleFromDescription, stripDuplicateTitlePrefix, resolveCity, sourceCurrencyDefault, normalizeCurrency,
  extractFromHtml, fetchPageHtml, extractItemBlockImages, rehostImages, isNonListingUrl, extractListingCode,
  canonicalSourceKey, urlLocale, hrajyeIdUrl, categoryFromSourceCategory, sourceHost,
} from "../_shared/extract.ts";
import { listingQualityMissing, ingestRejectionReasons, looksLikeCodeTitle, normalizeDescForDedupe, publishGate, isNearDuplicatePublished } from "../_shared/quality.ts";
import { setAppConfig } from "../_shared/appConfig.ts";
import { isServiceRoleKey } from "../_shared/auth.ts";
import { orderItemsForCursor, resolvePublishedAt } from "../_shared/ingestCursor.ts";
import { parseBabYemenLlms, parseYemenHrHtml, parseYemenHrList, jobPublishGate, jobDedupeKey, isJobRelevantToYemen, type JobItem } from "../_shared/jobs.ts";

const UA = "ViPYemenBot/1.0 (+https://vipyemen.app)";
const MAX_PER_SOURCE = 10;
// v6.36.3: direct auto-publish is ON for items that pass every quality-gate
// check. Items that fail go to pending_review (quarantine) or rejected.
// The admin kill switch is app_config/automation_control.auto_publish_paused=true.
const DIRECT_PUBLISH_ENABLED = true;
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
  const cols = "id,title,status,source_url,dedupe_key,published_at";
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

// v6.36.3: publishing health — last successful publish per section, plus a
// visible admin alert when publishing stalls. Written to app_config so both the
// web dashboard and the admin app read the same truth.
const PUBLISH_SECTIONS = [
  { key: "jobs", label: "إعلانات التوظيف" },
  { key: "real_estate", label: "العقارات" },
  { key: "e_marketing", label: "التسويق الإلكتروني" },
  { key: "software", label: "البرمجيات" },
];
const PUBLISH_STALE_MS = 24 * 3600 * 1000;
const INGEST_STALE_MS = 90 * 60 * 1000;

async function recordPublishHealth(sb: any, totals: Record<string, number>) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const out: any = { checked_at: nowIso, sections: [], stalled: false, alerts: [] as string[], last_ingest_at: nowIso, auto_publish_last: { inserted: totals.inserted || 0, published: totals.published || 0, pending: totals.pending || 0, rejected: totals.rejected || 0 } };
  try {
    for (const s of PUBLISH_SECTIONS) {
      const { data } = await sb.from("listings").select("published_at,created_at").eq("category", s.key).eq("status", "active").order("published_at", { ascending: false }).limit(1);
      const row = Array.isArray(data) ? data[0] : null;
      const lastIso = row?.published_at || row?.created_at || null;
      const age = lastIso ? now - new Date(lastIso).getTime() : null;
      const status = age === null ? "red" : age > PUBLISH_STALE_MS ? "red" : age > 6 * 3600 * 1000 ? "amber" : "green";
      out.sections.push({ key: s.key, label: s.label, last_published_at: lastIso, age_hours: age === null ? null : Math.round(age / 360000) / 10, status });
    }
    const anyNewPublish = out.sections.some((x: any) => x.last_published_at && now - new Date(x.last_published_at).getTime() <= PUBLISH_STALE_MS);
    out.stalled = !anyNewPublish;
    if (out.stalled) out.alerts.push("لا يوجد نشر جديد ناجح خلال آخر 24 ساعة");
    if (autoPausedForHealth()) out.alerts.push("النشر التلقائي موقوف بمفتاح auto_publish_paused");
    await setAppConfig(sb, "publish_health", { ...out, updated_at: nowIso });
    // Alert active admins once per 6 hours while stalled (targeted to admins only).
    if (out.stalled) {
      const since = new Date(now - 6 * 3600 * 1000).toISOString();
      const { data: existing } = await sb.from("notifications").select("id").gte("created_at", since).contains("payload", { kind: "publish_stalled" }).limit(1);
      if (!Array.isArray(existing) || existing.length === 0) {
        const { data: admins } = await sb.from("profiles").select("id").eq("role", "admin").eq("status", "active").limit(50);
        const detail = out.sections.map((x: any) => `${x.label}: ${x.last_published_at || "لا يوجد"}`).join(" · ");
        for (const a of (admins || []) as any[]) {
          try {
            await sb.from("notifications").insert({
              title: "تنبيه: توقف النشر التلقائي",
              message: `لا يوجد نشر جديد في آخر 24 ساعة. ${detail}`,
              category: "system", target_type: "user", target_user_id: a.id, status: "sent",
              payload: { kind: "publish_stalled", sections: out.sections },
            });
          } catch { /* alert best effort */ }
        }
      }
    }
  } catch { /* health must never fail the run */ }
  return out;
}

let __autoPausedFlag = false;
function autoPausedForHealth() { return __autoPausedFlag; }

// v6.32.0: per-source feed cursor stored in app_config (no SQL migration).
async function loadIngestCursors(sb: any): Promise<Record<string, any>> {
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "ingest_cursor").limit(1);
    const v = Array.isArray(data) ? data[0]?.value : (data as any)?.value;
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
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

// v6.31.6: re-extract pending/public rows from their source pages.
// Fills fields.currency (+currencySource), fields.phone (+phoneSource), fixes
// district->city mapping, keeps full description (no 280 cut), and rejects
// system pages / short descriptions / duplicate descriptions. It never sets a
// row to active and never touches sources or quarantine.
async function reprocessListings(sb: any, limit = 100, pendingOnly = true, forceHost = "") {
  const started = Date.now();
  const stats = {
    checked: 0, updated: 0, pending: 0, rejected: 0, enriched_currency: 0, enriched_phone: 0,
    fixed_city: 0, fixed_description: 0, enriched_images: 0, errors: [] as string[],
    reasons: {} as Record<string, number>, items: [] as any[],
  };
  const { data: rows, error } = await sb.from("listings").select("*")
    .in("status", pendingOnly ? ["pending_review"] : ["active", "pending_review", "sold", "hired", "vacant"])
    .not("source_url", "is", null)
    .order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  let targets = (rows || []).filter((r: any) => !r.quality_override);
  if (forceHost) {
    // v6.38.0: targeted re-extraction for one source, ignoring the old marker.
    targets = targets.filter((r: any) => sourceHost(String(r.source_url || "")) === forceHost);
  } else if (pendingOnly) {
    // One-shot marker: a second call in the same run continues with the
    // remaining rows instead of re-fetching the rows already processed.
    targets = targets.filter((r: any) => !(r.fields && r.fields.reprocessVersion === "v6.31.6"));
  }
  if (!pendingOnly) {
    targets = targets.filter((r: any) => {
      const f = r.fields && typeof r.fields === "object" ? r.fields : {};
      const missing = listingQualityMissing(r);
      const phoneInTitle = /\+?\d[\d\s\-]{7,}\d/.test(String(r.title || ""));
      return missing.length > 0 || phoneInTitle || !f.currency || !f.phone;
    });
  }
  targets = targets.slice(0, limit);
  // Snapshot of live rows for verbatim-duplicate description detection.
  const { data: liveRows } = await sb.from("listings").select("id,source_url,description,status")
    .in("status", ["active", "pending_review", "rejected"]).limit(2000);
  const descGroups = new Map<string, Array<{ id: string; key: string }>>();
  for (const lr of liveRows || []) {
    const k = normalizeDescForDedupe((lr as any).description);
    if (!k || k.length < 20) continue;
    const arr = descGroups.get(k) || [];
    arr.push({ id: String((lr as any).id), key: canonicalSourceKey(String((lr as any).source_url || "")) || "" });
    descGroups.set(k, arr);
  }
  const bump = (k: string) => { stats.reasons[k] = (stats.reasons[k] || 0) + 1; };
  const isBoilerplate = (s: string) => /أضخم دليل لـ?\s*عقارات صنعاء|موقع صنعاء أونلاين للعقارات \|/.test(s) && s.length < 320;

  for (const r of targets) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    stats.checked++;
    try {
      const sourceUrl = String(r.source_url || "");
      const allowed = isAllowedUrl(sourceUrl);
      const nonListing = isNonListingUrl(sourceUrl, null);
      let page: ReturnType<typeof extractFromHtml> | null = null;
      if (!nonListing && allowed) {
        const html = await fetchPageHtml(sourceUrl, 15000);
        if (html) page = extractFromHtml(html, sourceUrl);
      }
      const existingFields = r.fields && typeof r.fields === "object" ? r.fields : {};
      let title = xCleanTitle(r.title || "");
      if ((!title || !/[\u0600-\u06FF]/.test(title) || looksLikeCodeTitle(title)) && page?.title) title = xCleanTitle(page.title);
      title = title.slice(0, 120);
      const rowDesc = String(r.description || "");
      const pageDesc = String(page?.description || "");
      let bestDesc = pageDesc && !isBoilerplate(pageDesc) && pageDesc.length >= rowDesc.length ? pageDesc : rowDesc;
      if (isBoilerplate(bestDesc) && pageDesc && !isBoilerplate(pageDesc)) bestDesc = pageDesc;
      let desc = stripTitleFromDescription(bestDesc, title).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 4000);
      if (desc.length < 40 && rowDesc.trim().length >= 40 && !isBoilerplate(rowDesc)) desc = stripTitleFromDescription(rowDesc, title).slice(0, 4000);
      if (desc.length > rowDesc.trim().length) stats.fixed_description++;
      const adText = `${title} ${desc} ${page?.adText || ""}`;

      const ld = page && page.ldPrice ? { price: page.ldPrice, currency: page.ldCurrency || "" } : undefined;
      const priceInfo = detectPriceInfo(adText, sourceUrl, ld);
      let price: number | null = priceInfo.price;
      let currency = priceInfo.currency;
      let currencySource = priceInfo.currencySource;
      if (price === null && Number(r.price) > 0) {
        price = Number(r.price);
        const fallback = sourceCurrencyDefault(sourceUrl);
        const storedCur = normalizeCurrency(r.currency);
        currency = storedCur || fallback?.currency || "";
        currencySource = storedCur ? "العملة المحفوظة في الصف" : (fallback?.label || "غير محدد");
      }
      if (!currency) {
        const fallback = sourceCurrencyDefault(sourceUrl);
        const storedCur = normalizeCurrency(r.currency);
        if (storedCur) { currency = storedCur; currencySource = "العملة المحفوظة في الصف"; }
        else if (fallback && price !== null) { currency = fallback.currency; currencySource = fallback.label; }
      }
      if (currency && !existingFields.currency) stats.enriched_currency++;

      // v6.38.0: sakank wa.me phone from page HTML wins over the template blocklist.
      const sakankPagePhone = sourceHost(sourceUrl) === "sakank.com" && /^\+?9677\d{8}$/.test(String(page?.phone || "").replace(/\s/g, "")) ? String(page?.phone) : "";
      let phone = sakankPagePhone || extractYemeniPhone(`${r.title || ""} ${title} ${desc} ${page?.adText || ""} ${page?.phone || ""}`);
      let phoneSource = phone ? (sakankPagePhone ? "صفحة المصدر (wa.me)" : "نص العنوان/الوصف") : "";
      if (!phone) {
        const oldPhone = String(existingFields.phone || r.contact_phone || "");
        const p = extractPhones(oldPhone)[0];
        if (p) { phone = `+${p}`; phoneSource = String(existingFields.phoneSource || "محفوظ من تشغيل سابق"); }
      }
      if (phone && !existingFields.phone) stats.enriched_phone++;

      const cityResolved = resolveCity(adText, page?.city || "");
      const oldCity = String(r.city || "").trim();
      const city = cityResolved || detectCity(`${r.title || ""} ${rowDesc}`) || (oldCity && oldCity !== "لحج" ? oldCity : "");
      if (city && oldCity && city !== oldCity) stats.fixed_city++;
      const district = detectDistrict(adText) || page?.district || String(existingFields.district || "");
      const category = String(r.category || page?.sourceCategory || "real_estate");
      const propertyType = page?.propertyType || detectPropertyType(adText) || String(existingFields.propertyType || "");
      const area = page?.area || detectArea(`${adText} ${rowDesc}`) || String(existingFields.area || "");
      const purpose = page?.purpose || detectPurpose(adText) || String(existingFields.purpose || "");

      const fields: Record<string, any> = { ...existingFields };
      if (currency) fields.currency = currency;
      fields.currencySource = currencySource || "غير محدد";
      fields.priceSource = priceInfo.priceSource === "text" ? "نص الإعلان" : priceInfo.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
      if (priceInfo.priceConflict) fields.priceConflict = priceInfo.priceConflict; else delete fields.priceConflict;
      if (phone) { fields.phone = phone; fields.phoneSource = phoneSource; }
      if (page?.postedAt) fields.postedAt = page.postedAt;
      if (district) fields.district = district;
      if (propertyType && category === "real_estate") fields.propertyType = propertyType;
      if (area && category === "real_estate") fields.area = area;
      if (purpose) fields.purpose = purpose;
      if (page?.sourceCategory) fields.sourceCategory = page.sourceCategory;
      if (page?.sourceSubcategory) fields.sourceSubcategory = page.sourceSubcategory;
      if (/عند\s*التواصل/.test(desc)) fields.priceText = "عند التواصل";

      let images: string[] = Array.isArray(fields.images) ? fields.images.filter((u: any) => typeof u === "string" && /^https?:\/\//.test(u)) : [];
      let imageUrl: string | null = r.image_url || fields.imageUrl || images[0] || null;
      if (!imageUrl && !nonListing && page?.images?.length) {
        const rehosted = await rehostImages(sb, r.id, page.images, 8);
        if (rehosted.stored.length) {
          images = rehosted.stored; imageUrl = images[0]; fields.images = images; fields.imageUrl = imageUrl;
          stats.enriched_images++;
        }
      }
      if (imageUrl) { fields.imageUrl = imageUrl; if (images.length) fields.images = images; }

      const norm = normalizeDescForDedupe(desc);
      const group = descGroups.get(norm) || [];
      const selfKey = canonicalSourceKey(sourceUrl) || "";
      const duplicateDescription = group.some((g) => g.id !== String(r.id) && (!selfKey || g.key !== selfKey));
      const reasons: string[] = [];
      if (nonListing) reasons.push(`صفحة نظام/غير إعلان (${nonListing})`);
      const draft = {
        title, description: desc, category, price, currency, city,
        image_url: imageUrl, fields, contact_phone: phone || null, source_url: sourceUrl,
        duplicateDescription,
      };
      // Reprocess keeps real existing ads even when the price is not stated; the
      // reviewer sees the missing price in the table before deciding. New ingest
      // still rejects missing price normally.
      for (const rr of ingestRejectionReasons(draft)) {
        if (rr === "لا يوجد سعر ولا وصف حقيقي") continue;
        if (!reasons.includes(rr)) reasons.push(rr);
      }
      if (price === null) fields.priceNote = "السعر غير مذكور في الإعلان";
      const status = reasons.length > 0 ? "rejected" : (["active", "sold", "hired", "vacant"].includes(String(r.status)) ? String(r.status) : "pending_review");
      if (reasons.length > 0) {
        fields.rejectionReasons = reasons;
        fields.rejectedAt = new Date().toISOString();
        fields.rejectedBy = "v6.31.6_reprocess";
        for (const rr of reasons) bump(rr);
      } else {
        delete fields.rejectionReasons; delete fields.rejectedAt; delete fields.rejectedBy;
      }
      const note = reasons.length > 0
        ? `بوابة الجودة v6.31.6 — مرفوض: ${reasons.join("، ")}`
        : "بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي)";
      if (pendingOnly) {
        fields.reprocessVersion = "v6.31.6";
        fields.reprocessedAt = new Date().toISOString();
      }
      const patch: any = {
        title, description: desc || null, price, category,
        currency: price === null ? null : (currency || null), city: city || null,
        image_url: imageUrl, fields, status, admin_note: note,
        updated_at: new Date().toISOString(),
      };
      if (phone) { patch.contact_phone = phone; patch.contact_whatsapp = phone; }
      const { error: uErr } = await sb.from("listings").update(patch).eq("id", r.id);
      if (uErr) { stats.errors.push(`${r.id}: ${uErr.message}`.slice(0, 200)); continue; }
      stats.updated++;
      if (status === "rejected") stats.rejected++; else stats.pending++;
      stats.items.push({
        id: r.id, title, price, currency: currency || null, currency_source: currencySource || null,
        price_source: priceInfo.priceSource, price_conflict: priceInfo.priceConflict,
        phone: phone || null, city: city || null, district: district || null,
        has_image: Boolean(imageUrl), status, reasons, source_url: sourceUrl, source_name: r.source_name || null,
        price_text: price ? null : (/عند\s*التواصل/.test(desc) ? "عند التواصل" : null),
        description_length: desc.length,
      });
    } catch (e) {
      stats.errors.push(`${r.id}: ${String((e as any)?.message || e)}`.slice(0, 200));
    }
  }
  return stats;
}

async function runBackfill(sb: any, limit = 100) {
  return reprocessListings(sb, limit, false);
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

    // v6.33.0: apply the mandatory quality gate to pending_review rows of one
    // source host only (staged trial). Passers become active; the rest stay
    // pending_review with the exact hold reasons. Nothing is deleted.
    if (action === "gate_pending") {
      const nowIso = new Date().toISOString();
      try {
        const hostWanted = String(body.source_host || "hrajye.com").toLowerCase().replace(/^www\./, "");
        const strictRE = body.profile === "strict_real_estate" || (hostWanted === "sakank.com" && body.profile !== "standard");
        const limit = Math.min(Math.max(Number(body.limit) || 50, 1), 200);
        const { data: rows, error: rowsErr } = await sb.from("listings").select("*")
          .eq("status", "pending_review").order("created_at", { ascending: false }).limit(500);
        if (rowsErr) throw new Error(rowsErr.message);
        const { data: activeRows } = await sb.from("listings").select("id,title,description,source_url,price,currency,contact_phone,fields").eq("status", "active").limit(2000);
        const activeSnap = (activeRows || []).map((a: any) => ({
          key: canonicalSourceKey(String(a.source_url || "")) || "",
          title: normalizeDescForDedupe(a.title),
          desc: normalizeDescForDedupe(a.description),
          raw: a,
        }));
        const targets = (rows || []).filter((r: any) => sourceHost(String(r.source_url || "")) === hostWanted).slice(0, limit);
        const items: any[] = [];
        let published = 0;
        let held = 0;
        for (const r of targets) {
          const fields = r.fields && typeof r.fields === "object" ? { ...r.fields } : {};
          const curKey = canonicalSourceKey(String(r.source_url || "")) || "";
          const nTitle = normalizeDescForDedupe(r.title);
          const nDesc = normalizeDescForDedupe(r.description);
          const duplicatePublished = activeSnap.some((a) => a.key !== curKey && ((nTitle && a.title === nTitle) || (nDesc.length >= 20 && a.desc === nDesc) || isNearDuplicatePublished({ ...r, fields, source_key: curKey, currency: r.currency, contact_phone: (r as any).contact_phone || fields.phone }, { ...a.raw, source_key: a.key })));
          const gate = publishGate({
            title: r.title, description: r.description, category: r.category,
            price: r.price, currency: r.currency, city: r.city, image_url: r.image_url,
            fields, quality_override: r.quality_override === true,
          }, { duplicatePublished, strictRealEstate: strictRE });
          fields.gateVersion = "v6.34.1";
          fields.gateCheckedAt = nowIso;
          fields.gateChecks = gate.checks;
          fields.gateReasons = gate.reasons;
          const patch: any = { fields, updated_at: nowIso };
          // v6.36.0: normalize currency to null when price is missing.
          if (r.price === null || r.price === undefined || String(r.price).trim() === "") patch.currency = null;
          let decision = "held";
          if (gate.ok) {
            const days = CATEGORY_DAYS[String(r.category)] || 21;
            patch.status = "active";
            patch.published_at = resolvePublishedAt(r.published_at, nowIso);
            patch.expires_at = new Date(Date.now() + days * 86400000).toISOString();
            patch.admin_note = `بوابة الجودة v6.36.0 — اجتاز كل الشروط${strictRE ? " (عقار: معيار الاكتمال الثماني)" : ""} (نشر تلقائي)`;
            decision = "published";
            published++;
            // v6.38.0: deliver newly published listings through the queue once.
            try {
              await sb.rpc("enqueue_system_job", {
                p_job_type: "telegram_publish",
                p_payload: { listing_id: r.id },
                p_dedupe_key: `telegram:listing:${r.id}`,
              });
            } catch { /* worker retries on next pass */ }
          } else {
            patch.status = "pending_review";
            patch.admin_note = `بوابة الجودة v6.36.0 — محجوز: ${gate.reasons.join("، ")}`;
            held++;
          }
          const { error: uErr } = await sb.from("listings").update(patch).eq("id", r.id);
          if (uErr) throw new Error(`update ${r.id}: ${uErr.message}`);
          items.push({
            id: r.id, title: r.title, source_url: r.source_url, category: r.category,
            price: r.price, currency: r.currency, city: r.city,
            image_ok: gate.checks.find((c) => c.key === "image")?.ok === true,
            checks: gate.checks, decision, reasons: gate.reasons, admin_note: patch.admin_note,
          });
        }
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "gate_pending", p_status: "ok",
            p_summary: { source_host: hostWanted, checked: targets.length, published, held },
            p_error: null, p_started_at: nowIso,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, gate: { source_host: hostWanted, strict_real_estate: strictRE, checked: targets.length, published, held, items } });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 300) }, 500);
      }
    }
    // v6.39.0: dedicated jobs sync for HR Yemen and Bab Al Yemen.
    // No price and no image required; title, organization, city, deadline,
    // apply link, short Arabic summary and source attribution are mandatory.
    if (action === "jobs_sync") {
      const nowIso = new Date().toISOString();
      try {
        const perSource = Math.min(Math.max(Number(body.limit) || 10, 1), 20);
        const only = String(body.source || "").toLowerCase();
        const wanted = [
          { key: "yemenhr", name: "HR Yemen", feed: "https://yemenhr.com/jobs", match: (u: string) => u.includes("yemenhr.com") },
          { key: "al-yemen", name: "باب اليمن", feed: "https://al-yemen.com/jobs/llms-full.txt", match: (u: string) => u.includes("al-yemen.com") },
        ];
        const { data: allSources } = await sb.from("ingest_sources").select("id,name,url,category,type,is_active").limit(500);
        const srcByKey: Record<string, any> = {};
        for (const w of wanted) {
          let row = (allSources || []).find((s: any) => w.match(String(s.url || "")) && s.category === "jobs")
            || (allSources || []).find((s: any) => w.match(String(s.url || "")));
          if (!row) {
            const ins = await sb.from("ingest_sources").insert({
              name: w.name, url: w.feed, category: "jobs", type: "rss", is_active: true, mixed: false,
              proof_note: "v6.39.0 dedicated jobs parser", last_status: "jobs_parser_v6.39.0", last_checked_at: nowIso,
            }).select().maybeSingle();
            row = ins.data;
          } else {
            await sb.from("ingest_sources").update({
              is_active: true, fail_count: 0, last_status: "jobs_parser_v6.39.0", inactive_reason: null, last_checked_at: nowIso,
            }).eq("id", row.id);
          }
          if (row) srcByKey[w.key] = row;
        }
        const { data: existingJobs } = await sb.from("listings")
          .select("id,title,source_url,status,fields").eq("category", "jobs").limit(5000);
        const urlSet = new Set<string>();
        const applySet = new Set<string>();
        const keySet = new Set<string>();
        for (const x of existingJobs || []) {
          if (String(x.status) === "rejected") continue;
          if (x.source_url) urlSet.add(String(x.source_url).replace(/\/$/, "").toLowerCase());
          const f = (x.fields && typeof x.fields === "object") ? x.fields : {};
          if (f.applyUrl) applySet.add(String(f.applyUrl).replace(/\/$/, "").toLowerCase());
          keySet.add(jobDedupeKey({ title: f.jobTitle || x.title, organization: f.company || "" }));
        }
        const results: any[] = [];
        for (const w of wanted) {
          if (only && only !== w.key) continue;
          const source = srcByKey[w.key];
          const stats: any = { source: w.name, source_key: w.key, fetched: 0, inserted: 0, pending: 0, published: 0, telegram_queued: 0, skipped_duplicate: 0, held_reasons: {} as Record<string, number>, items: [] as any[], error: null as string | null };
          const bump = (k: string) => { stats.held_reasons[k] = (stats.held_reasons[k] || 0) + 1; };
          const processJob = async (job: JobItem) => {
            const applyNorm = String(job.applyUrl || "").replace(/\/$/, "").toLowerCase();
            const pageNorm = String(job.sourceUrl || "").replace(/\/$/, "").toLowerCase();
            const dKey = jobDedupeKey(job);
            if (urlSet.has(pageNorm) || applySet.has(applyNorm) || keySet.has(dKey)) {
              stats.skipped_duplicate++; bump("duplicate");
              return;
            }
            if (!isJobRelevantToYemen(job.city, job.title, job.description)) {
              stats.skipped_duplicate++; bump("غير ذات صلة باليمن");
              return;
            }
            const hasArabic = /[\u0600-\u06FF]/.test(job.description || "");
            // Short Arabic factual brief: organization, city, work type, deadline,
            // apply link and source attribution. Never repeats the job title
            // (the database quality gate rejects a description that repeats it).
            const brief = `فرصة عمل لدى ${job.organization} في ${job.city}. نوع الدوام: ${job.workType || "غير محدد"}. آخر موعد للتقديم: ${job.deadline || "غير محدد"}. المصدر: ${w.name}.`;
            const srcDesc = String(job.description || "").replace(/\s+/g, " ").trim();
            const safeSrc = hasArabic && srcDesc && !srcDesc.toLowerCase().includes(String(job.title).toLowerCase()) ? srcDesc.slice(0, 280) : "";
            const summary = `${brief}${safeSrc ? " " + safeSrc : ""} رابط التقديم: ${job.applyUrl}`;
            // The database quality gate requires an Arabic title. Keep the original
            // job title inside an Arabic descriptive title when it is English.
            const displayTitle = /[\u0600-\u06FF]/.test(job.title) ? job.title : `وظيفة ${job.title} لدى ${job.organization} — ${job.city}`;
            const gateJob = { ...job, description: summary };
            const gate = jobPublishGate(gateJob, { now: new Date(), duplicateAcrossSources: false });
            const id = crypto.randomUUID();
            const status = gate.ok ? "active" : "pending_review";
            const fields: Record<string, any> = {
              jobTitle: job.title, company: job.organization, profession: job.title, workType: job.workType,
              deadline: job.deadline, applyUrl: job.applyUrl, sourcePage: job.sourceUrl,
              sourceAttribution: `${w.name} — ${w.feed}`, fetchedAt: nowIso,
              dedupeKey: dKey, gateVersion: "v6.39.0", gateCheckedAt: nowIso, gateChecks: gate.publish.checks, gateReasons: gate.publish.reasons,
            };
            const row: any = {
              id, source_id: source?.id || null, source_url: job.sourceUrl, source_name: w.name,
              dedupe_key: await sha256Hex(`job|${w.key}|${job.externalId}`), origin: "auto_ingest", status, category: "jobs",
              title: displayTitle.slice(0, 120), description: summary.slice(0, 1200), price: null, currency: null,
              city: job.city, image_url: null, fields, contact_name: null, contact_phone: null, contact_whatsapp: null,
              phone_verified: false, quality_override: false,
              admin_note: gate.ok ? "بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي)" : `بوابة الوظائف v6.39.0 — محجوز: ${gate.publish.reasons.join("، ")}`,
              expires_at: status === "active" ? new Date(Date.now() + 30 * 86400000).toISOString() : null,
              platform_visible_days: 30, published_at: nowIso, created_at: nowIso, updated_at: nowIso,
            };
            const ins = await sb.from("listings").insert(row);
            if (ins.error) {
              const msg = String(ins.error.message || "");
              if (msg.toLowerCase().includes("duplicate") || ins.error.code === "23505") { stats.skipped_duplicate++; bump("duplicate"); return; }
              stats.error = (`insert_error: ${msg}`).slice(0, 300);
              return;
            }
            urlSet.add(pageNorm); applySet.add(applyNorm); keySet.add(dKey);
            stats.inserted++;
            if (status === "active") {
              stats.published++;
              try {
                const enq = await sb.rpc("enqueue_system_job", {
                  p_job_type: "telegram_publish", p_payload: { listing_id: id }, p_dedupe_key: `telegram:listing:${id}`,
                });
                if (!enq.error) stats.telegram_queued++;
              } catch { /* worker retries on next pass */ }
            } else {
              stats.pending++;
              for (const rr of gate.publish.reasons) bump(rr);
            }
            stats.items.push({ id, title: job.title, organization: job.organization, city: job.city, deadline: job.deadline, applyUrl: job.applyUrl, status, admin_note: row.admin_note, reasons: gate.publish.reasons });
          };

          try {
            if (w.key === "yemenhr") {
              const list = await fetchText(w.feed);
              if (!list.ok) throw new Error(`list_http_${list.status}`);
              const urls = parseYemenHrList(list.text);
              stats.fetched = urls.length;
              let handled = 0;
              for (const u of urls) {
                if (handled >= perSource) break;
                const pageNorm = u.replace(/\/$/, "").toLowerCase();
                if (urlSet.has(pageNorm)) { stats.skipped_duplicate++; bump("duplicate"); continue; }
                const page = await fetchText(u);
                if (page.ok && page.text) {
                  const job = parseYemenHrHtml(page.text, u);
                  if (job) await processJob(job);
                  else bump("تعذر تحليل صفحة الوظيفة");
                } else bump(`page_http_${page.status}`);
                handled++;
                // robots.txt Crawl-delay: 3 seconds for HR Yemen.
                await new Promise((r) => setTimeout(r, 3000));
              }
            } else {
              const feed = await fetchText(w.feed);
              if (!feed.ok) throw new Error(`feed_http_${feed.status}`);
              const jobs = parseBabYemenLlms(feed.text);
              stats.fetched = jobs.length;
              let handled = 0;
              for (const job of jobs) {
                if (handled >= perSource) break;
                const pageNorm = String(job.sourceUrl || "").replace(/\/$/, "").toLowerCase();
                if (urlSet.has(pageNorm)) { stats.skipped_duplicate++; bump("duplicate"); continue; }
                await processJob(job);
                handled++;
              }
            }
            await sb.from("ingest_sources").update({
              last_run_at: nowIso, last_checked_at: nowIso, last_status: stats.error ? "ok_with_errors" : "jobs_parser_v6.39.0",
              fail_count: 0, http_status: 200, feed_items: stats.fetched,
            }).eq("id", source?.id || "00000000-0000-0000-0000-000000000000");
            await insertIngestLog(sb, {
              source_id: source?.id || null, run_id: crypto.randomUUID(), run_at: nowIso,
              fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_duplicate,
              pending: stats.pending, rejected: 0, published: stats.published, blocked: 0,
              telegram_posted: stats.telegram_queued, error: stats.error,
              reject_reasons: stats.held_reasons,
            });
          } catch (e) {
            stats.error = String((e as any)?.message || e).slice(0, 300);
          }
          results.push(stats);
        }
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "jobs_sync", p_status: results.some((r) => r.error) ? "warning" : "ok",
            p_summary: { sources: results.map((r) => ({ source: r.source, fetched: r.fetched, inserted: r.inserted, pending: r.pending, published: r.published, telegram_queued: r.telegram_queued })) },
            p_error: results.find((r) => r.error)?.error || null, p_started_at: nowIso,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, jobs_sync: results });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 300) }, 500);
      }
    }

    // v6.40.0: dedicated Alaqarya parser. Its sitemap.xml contains only
    // http://localhost URLs (broken), while /ar/offers is server-rendered with
    // full Nuxt data. This action reads the offers page, takes up to `limit`
    // new offers, stores them as pending_review; the strict 8-item gate is
    // applied separately by gate_pending. Never deletes anything.
    if (action === "alaqarya_sync") {
      const startedIso = new Date().toISOString();
      const started = Date.now();
      const limit = Math.min(Math.max(Number(body.limit) || 10, 1), 20);
      const listUrl = "https://ye.alaqarya.com/ar/offers";
      const stats: any = {
        source: "العقارية.كوم", source_key: "alaqarya", list_url: listUrl,
        fetched: 0, inspected: 0, inserted: 0, pending: 0, published: 0,
        skipped_existing: 0, skipped_duplicate: 0, held_reasons: {} as Record<string, number>,
        items: [] as any[], error: null as string | null,
      };
      const bump = (k: string) => { stats.held_reasons[k] = (stats.held_reasons[k] || 0) + 1; };
      const resolveNuxt = (data: any[], idx: any, depth = 0): any => {
        if (depth > 12) return null;
        if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx >= data.length) return idx;
        const v = data[idx];
        if (v === null || typeof v !== "object") return v;
        if (Array.isArray(v)) return v.map((x: any) => resolveNuxt(data, x, depth + 1));
        const o: Record<string, any> = {};
        for (const [k, x] of Object.entries(v)) o[k] = resolveNuxt(data, x, depth + 1);
        return o;
      };
      const nuxtJson = (html: string): any[] | null => {
        const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
        if (!m) return null;
        try { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : null; } catch { return null; }
      };
      try {
        const { data: srcRows } = await sb.from("ingest_sources").select("id,name,url").ilike("url", "%alaqarya.com%").limit(10);
        const source = (srcRows || []).find((s: any) => /sitemap\.xml/i.test(String(s.url || ""))) || (srcRows || [])[0] || null;

        const listRes = await fetchText(listUrl);
        if (!listRes.ok || !listRes.text) throw new Error(`list_http_${listRes.status || "error"}`);
        const ids: string[] = [...new Set(Array.from(listRes.text.matchAll(/\/ar\/offers\/(\d+)/g)).map((m: any) => String(m[1])))];
        stats.fetched = ids.length;

        // createdAt map from the offers list cards (Nuxt payload).
        const createdMap = new Map<string, string>();
        const listData = nuxtJson(listRes.text);
        if (listData) {
          for (let i = 0; i < listData.length; i++) {
            const v: any = listData[i];
            if (v && typeof v === "object" && !Array.isArray(v) && "id" in v && "createdAt" in v) {
              const r = resolveNuxt(listData, i);
              if (r && r.id != null && r.createdAt) createdMap.set(String(r.id), String(r.createdAt));
            }
          }
        }

        const { data: existingRows } = await sb.from("listings").select("source_url").ilike("source_url", "%alaqarya.com%").limit(2000);
        const existing = new Set<string>((existingRows || []).map((r: any) => String(r.source_url || "").toLowerCase()));

        for (const oid of ids) {
          if (stats.inserted >= limit || Date.now() - started > 85000) break;
          const url = `https://ye.alaqarya.com/ar/offers/${oid}`;
          if (existing.has(url.toLowerCase())) { stats.skipped_existing++; continue; }
          stats.inspected++;
          const pr = await fetchText(url);
          if (!pr.ok || !pr.text) { bump(`page_http_${pr.status || "error"}`); continue; }
          const data = nuxtJson(pr.text);
          if (!data) { bump("no_nuxt_data"); continue; }
          let off: any = null;
          for (let i = 0; i < data.length; i++) {
            const v: any = data[i];
            if (v && typeof v === "object" && !Array.isArray(v) && "richText" in v && "title" in v && "price" in v) {
              const r = resolveNuxt(data, i);
              if (r && r.title) { off = r; break; }
            }
          }
          if (!off) { bump("offer_object_not_found"); continue; }

          const rawTitle = xCleanTitle(String(off.title || "")).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
          const cleanDesc = xStripHtml(String(off.richText || ""))
            .replace(/https?:\/\/\S+/gi, " ")
            .replace(/[*#_`>]+/g, " ")
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
            .replace(/\s+/g, " ").trim().slice(0, 1200);
          const priceNum = Number(String(off.price ?? "").replace(/[^0-9.]/g, ""));
          const price = Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null;
          const curRaw = String(off.currency || "");
          const currency = price === null ? null : (/دولار|USD/i.test(curRaw) ? "USD" : /سعودي|SAR/i.test(curRaw) ? "SAR" : /يمني|ريال|YER/i.test(curRaw) ? "YER" : null);
          const locParts = String(off.location || "").split(/\s*-\s*/).map((s: string) => s.trim()).filter(Boolean);
          let city = locParts[0] || xDetectCity(`${rawTitle} ${cleanDesc}`);
          let district = locParts[1] || detectDistrict(`${rawTitle} ${cleanDesc}`) || "";
          if (/^(اليمن|الجمهورية اليمنية)$/.test(city) && locParts[1]) { city = locParts[1]; district = locParts[2] || district; }
          const propertyType = String(off.category || off.estateTypeName || "").trim();
          const purpose = String(off.offerType || "").trim();
          const area = String(off.area || [off.landArea, off.areaUnit].filter(Boolean).join(" ") || "").trim();
          const phoneDigits = String(off.phone || "").replace(/\D/g, "");
          const contactPhone = phoneDigits ? (phoneDigits.startsWith("967") ? `+${phoneDigits}` : `+967${phoneDigits.replace(/^0/, "")}`) : null;
          let postedAt = createdMap.get(oid) || "";
          if (!postedAt) {
            const added = String(off.stats?.addedAt || "");
            const m = added.match(/قبل\s+(\d+)\s+(دقيقة|دقائق|ساعة|ساعات|يوم|أيام)/);
            if (m) {
              const n = Number(m[1]);
              const unit = /دقيق/.test(m[2]) ? 60000 : /ساع/.test(m[2]) ? 3600000 : 86400000;
              postedAt = new Date(Date.now() - n * unit).toISOString();
            }
          }
          const id = crypto.randomUUID();
          const imgUrls: string[] = [];
          const addImg = (u: any) => { if (typeof u === "string" && /^https?:\/\//i.test(u) && !imgUrls.includes(u)) imgUrls.push(u); };
          addImg(off.mainImage);
          if (Array.isArray(off.images)) off.images.forEach(addImg);
          const rehosted = imgUrls.length ? await rehostImages(sb, id, imgUrls, 8) : { stored: [], failed: [] };
          const nowIso = new Date().toISOString();
          const fields: Record<string, any> = {
            propertyType, purpose, area, district, city,
            sourceCategory: propertyType, sourcePage: url, sourceUrl: url,
            sourceAttribution: "العقارية.كوم — https://ye.alaqarya.com/ar/offers",
            listingCode: String(off.listingCode || ""), fetchedAt: nowIso,
            imageUrl: rehosted.stored[0] || null, images: rehosted.stored,
            sourceImagesCount: imgUrls.length,
            currencySource: "صفحة المصدر (بيانات Nuxt)", priceSource: "بيانات المصدر (Nuxt)",
          };
          if (currency) fields.currency = currency;
          if (contactPhone) { fields.phone = contactPhone; fields.phoneSource = "صفحة المصدر"; }
          if (postedAt) fields.postedAt = postedAt;
          const dedupe = await sha256Hex(url);
          const row: any = {
            id, source_id: source?.id || null, source_url: url, source_name: "العقارية.كوم",
            dedupe_key: dedupe, origin: "auto_ingest", status: "pending_review", category: "real_estate",
            title: rawTitle, description: cleanDesc || null, price, currency, city: city || null,
            image_url: rehosted.stored[0] || null, fields, contact_name: null,
            contact_phone: contactPhone, contact_whatsapp: contactPhone, phone_verified: false, quality_override: false,
            admin_note: "بوابة العقارية v6.40.0 — بانتظار تطبيق معيار الاكتمال الثماني",
            expires_at: null, platform_visible_days: 45, published_at: nowIso, created_at: nowIso, updated_at: nowIso,
          };
          const ins = await sb.from("listings").insert(row);
          if (ins.error) {
            const msg = String(ins.error.message || "");
            if (msg.toLowerCase().includes("duplicate") || ins.error.code === "23505") { stats.skipped_duplicate++; continue; }
            stats.error = (`insert_error: ${msg}`).slice(0, 300);
            bump("insert_error");
            continue;
          }
          existing.add(url.toLowerCase());
          stats.inserted++; stats.pending++;
          stats.items.push({ id, offer_id: oid, title: rawTitle, source_url: url, status: "pending_review", price, currency, city, district, propertyType, purpose, area, postedAt, images: rehosted.stored.length, source_images: imgUrls.length });
        }

        await sb.from("ingest_sources").update({
          last_run_at: startedIso, last_checked_at: startedIso, last_status: stats.error ? "ok_with_errors" : "alaqarya_parser_v6.40.0", http_status: 200, feed_items: stats.fetched,
        }).eq("id", source?.id || "00000000-0000-0000-0000-000000000000");
        await insertIngestLog(sb, {
          source_id: source?.id || null, run_id: crypto.randomUUID(), run_at: startedIso,
          fetched: stats.fetched, inserted: stats.inserted, skipped_duplicate: stats.skipped_existing + stats.skipped_duplicate,
          pending: stats.pending, rejected: 0, published: 0, blocked: 0, telegram_posted: 0, error: stats.error,
          reject_reasons: stats.held_reasons,
        });
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "alaqarya_sync", p_status: stats.error ? "warning" : "ok",
            p_summary: { fetched: stats.fetched, inspected: stats.inspected, inserted: stats.inserted, pending: stats.pending, skipped_existing: stats.skipped_existing },
            p_error: stats.error, p_started_at: startedIso,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, alaqarya_sync: stats });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 500), alaqarya_sync: stats }, 500);
      }
    }

    if (action === "backfill") {
      const startedAt = new Date().toISOString();
      const limit = Math.min(Math.max(Number(body.limit) || 30, 1), 100);
      try {
        const backfill = await runBackfill(sb, limit);
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "backfill",
            p_status: backfill.errors.length ? "warning" : "ok",
            p_summary: { ...backfill, items: undefined },
            p_error: backfill.errors[0] || null,
            p_started_at: startedAt,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, backfill });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 300) }, 500);
      }
    }

    // v6.31.6: one-shot reprocess of pending_review rows (fills currency/phone,
    // fixes city/description, rejects invalid rows with recorded reasons).
    if (action === "reprocess_pending") {
      const startedAt = new Date().toISOString();
      const limit = Math.min(Math.max(Number(body.limit) || 100, 1), 200);
      try {
        const reprocess = await reprocessListings(sb, limit, true, String(body.source_host || "").trim().toLowerCase());
        try {
          await sb.rpc("record_automation_run", {
            p_run_type: "reprocess_pending",
            p_status: reprocess.errors.length ? "warning" : "ok",
            p_summary: { ...reprocess, items: undefined },
            p_error: reprocess.errors[0] || null,
            p_started_at: startedAt,
          });
        } catch { /* run log is best effort */ }
        return json({ ok: true, reprocess });
      } catch (e) {
        return json({ ok: false, error: String((e as any)?.message || e).slice(0, 300) }, 500);
      }
    }

    // ---- Telegram config ----
    const tgToken = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
    // Channel id: saved settings first, then TELEGRAM_CHANNEL_ID (Supabase Secrets only).
    // Always normalized (100... -> -100...). No TELEGRAM_CHAT_ID alias.
    let tgChannel = normalizeChatId(Deno.env.get("TELEGRAM_CHANNEL_ID") || "");
    let tgChannelSource = tgChannel ? "env:TELEGRAM_CHANNEL_ID" : "none";
    try {
      const { data: ch } = await sb.from("app_config").select("value").eq("key", "telegram_channel").maybeSingle();
      const saved = parseChatIds(ch?.value?.chat_ids?.length ? ch.value.chat_ids : (ch?.value?.chat_id || ch?.value?.channel_id || ""));
      if (saved.length) { tgChannel = saved[0]; tgChannelSource = "settings"; }
    } catch { /* env value is enough */ }
    let paused = false;
    try {
      const { data: state } = await sb.from("app_config").select("value").eq("key", "telegram_channel_state").maybeSingle();
      paused = Boolean(state?.value?.paused);
    } catch { paused = false; }
    // v6.36.3: auto_publish_paused is an explicit kill switch (default OFF = publish).
    // It pauses auto-publish only. Ingestion and review always continue, so a
    // paused publish never stops new items from arriving into pending_review.
    let autoPublishPaused = false;
    let gateAutoPublish = true;
    try {
      const { data: ac } = await sb.from("app_config").select("value").eq("key", "automation_control").maybeSingle();
      autoPublishPaused = ac?.value?.auto_publish_paused === true;
      gateAutoPublish = ac?.value?.gate_auto_publish !== false;
    } catch { autoPublishPaused = false; gateAutoPublish = true; }
    // v6.33.0: the quality gate is the only route to automatic publish.
    const gatePublishEnabled = body.gate_publish === true || gateAutoPublish;
    __autoPausedFlag = autoPublishPaused;
    let telegramPosted = 0;
    let telegramErrors = 0;
    const TELEGRAM_MAX_PER_RUN = 40;

    // v6.40.0: optional single-host run for a controlled first batch
    // (e.g. Alaqarya 10 items). It skips lifecycle cleanup and only reads
    // active sources whose URL matches the requested host.
    const onlyHost = String(body.source_host || "").trim().toLowerCase().replace(/^www\./, "");

    // ---- Lifecycle cleanup first (expire -> archive -> delete) ----
    let cleanup: any = null;
    if (!onlyHost) {
      try { const r = await sb.rpc("cleanup_listings_lifecycle"); cleanup = r.data; } catch { /* optional */ }
    }

    const { data: blockRows } = await sb.from("ingest_blocklist").select("keyword");
    const blocklist = (blockRows || []).map((r: any) => String(r.keyword));

    let sourcesQuery: any = sb.from("ingest_sources")
      .select("id,name,url,category,type,is_active,mixed,fail_count,rejected_paths")
      .eq("is_active", true)
      .lt("fail_count", 3);
    if (onlyHost) sourcesQuery = sourcesQuery.ilike("url", `%${onlyHost}%`);
    let sourcesRes = await sourcesQuery
      .order("last_run_at", { ascending: true, nullsFirst: true })
      .order("name", { ascending: true })
      .limit(50);
    // Migration v6.31.1 adds rejected_paths; keep working before it is applied.
    if (sourcesRes.error && /rejected_paths/i.test(String(sourcesRes.error.message || ""))) {
      let legacyQuery: any = sb.from("ingest_sources")
        .select("id,name,url,category,type,is_active,mixed,fail_count")
        .eq("is_active", true)
        .lt("fail_count", 3);
      if (onlyHost) legacyQuery = legacyQuery.ilike("url", `%${onlyHost}%`);
      sourcesRes = await legacyQuery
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
    const cursors = await loadIngestCursors(sb);
    for (const source of picked) {
      // v6.39.0: HR Yemen and Bab Al Yemen run only through the dedicated
      // jobs_sync action (never the generic listing extractor).
      const srcHost = hostOf(String(source.url || ""));
      if (srcHost === "yemenhr.com" || srcHost === "al-yemen.com") continue;
      if (onlyHost && srcHost !== onlyHost) continue;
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

        // v6.32.0: continue after the last link processed by the previous run
        // so repeated runs reach the rest of the sitemap instead of the first items.
        const cursorLastUrl = cursors?.[source.id]?.last_url || null;
        const orderedItems = orderItemsForCursor(items, cursorLastUrl);
        let processedLink: string | null = null;
        let newRows = 0;
        // v6.33.0: snapshot of published listings for the duplicate gate check.
        const { data: activeRowsForGate } = await sb.from("listings").select("id,title,description,source_url,price,currency,contact_phone,fields")
          .eq("status", "active").limit(2000);
        const activeSnapForGate = (activeRowsForGate || []).map((a: any) => ({
          key: canonicalSourceKey(String(a.source_url || "")) || "",
          title: normalizeDescForDedupe(a.title),
          desc: normalizeDescForDedupe(a.description),
          raw: a,
        }));
        for (const item of orderedItems) {
          if (newRows >= MAX_PER_SOURCE || !timeLeft()) break;
          processedLink = String(item.link || "").trim();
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
          if (!rawTitle0 || !/[\u0600-\u06FF]/.test(rawTitle0) || !feedDesc || feedDesc.length <= 280 || feedImages.length === 0 || !feedPrice || !xDetectCity(feedText)) {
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
          let rawTitle = xCleanTitle(baseTitle);
          // v6.31.9: remove duplicated sakank title prefix ("بيت للبيع ذمار - ...").
          if (sourceHost(sourceUrl) === "sakank.com") rawTitle = xCleanTitle(stripDuplicateTitlePrefix(rawTitle));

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
          let desc = stripTitleFromDescription(descSource, rawTitle).slice(0, 4000);
          // Ignore site boilerplate meta description when the feed has real ad text.
          if (/أضخم دليل لـ?\s*عقارات صنعاء/.test(desc) && feedDesc && !/أضخم دليل/.test(feedDesc)) {
            desc = stripTitleFromDescription(feedDesc, rawTitle).slice(0, 4000);
          }
          const adExtractText = `${rawTitle} ${desc} ${page?.adText || ""}`;
          const fullText = `${adExtractText} ${page?.rawText || ""} ${feedText}`;
          const blockedWord = isBlocked(fullText, blocklist);

          // 2) استخراج الحقول: الصور، السعر، المدينة/الحي، النوع، المساحة، الغرض، الهاتف
          const listingId = reusableRejected?.id || crypto.randomUUID();
          const candidateImages = [...(page?.images || []), ...feedImages];
          const rehosted = candidateImages.length ? await rehostImages(sb, listingId, candidateImages, 8) : { stored: [], failed: [] };
          const ldOffer = page && page.ldPrice ? { price: page.ldPrice, currency: page.ldCurrency || "" } : undefined;
          const detectedPrice = detectPriceInfo(adExtractText, sourceUrl, ldOffer);
          const priceInfo = { price: detectedPrice.price, currency: detectedPrice.currency };
          const currencySource = detectedPrice.currencySource;
          const currencyValue = priceInfo.currency || null;
          const city = resolveCity(adExtractText, page?.city || "") || xDetectCity(`${rawTitle} ${desc}`) || "";
          const district = (page?.district || "") || detectDistrict(adExtractText) || "";
          const propertyType = page?.propertyType || detectPropertyType(adExtractText) || "";
          const area = page?.area || detectArea(`${adExtractText} ${desc} ${page?.adText || ""}`) || "";
          const purpose = page?.purpose || detectPurpose(adExtractText) || "";
          const sakankPagePhone = sourceHost(sourceUrl) === "sakank.com" && /^\+?9677\d{8}$/.test(String(page?.phone || "").replace(/\s/g, "")) ? String(page?.phone) : "";
          const extractedPhone = sakankPagePhone || extractYemeniPhone(`${item.title || ""} ${rawTitle0} ${desc} ${page?.phone || ""} ${page?.adText || ""}`);
          const phones = extractedPhone ? [extractedPhone.replace(/\D/g, "")] : (page?.phone ? [String(page.phone).replace(/\D/g, "")] : extractPhones(`${rawTitle} ${desc}`));
          const contactPhone = extractedPhone || (phones[0] ? `+${phones[0]}` : null);
          const fields: Record<string, any> = {};
          if (rehosted.stored.length) { fields.imageUrl = rehosted.stored[0]; fields.images = rehosted.stored; }
          if (propertyType) fields.propertyType = propertyType;
          if (area) fields.area = area;
          if (district) fields.district = district;
          if (purpose) fields.purpose = purpose;
          if (page?.postedAt) fields.postedAt = page.postedAt;
          if (currencyValue) fields.currency = currencyValue;
          fields.currencySource = currencySource || "غير محدد";
          fields.priceSource = detectedPrice.priceSource === "text" ? "نص الإعلان" : detectedPrice.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
          if (detectedPrice.priceConflict) fields.priceConflict = detectedPrice.priceConflict; else delete fields.priceConflict;
          if (contactPhone) { fields.phone = contactPhone; fields.phoneSource = extractedPhone ? "نص العنوان/الوصف" : "صفحة المصدر"; }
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
          // v6.31.6: reject a description duplicated verbatim on another ad/source URL.
          let duplicateDescription = false;
          if (desc.trim().length >= 20) {
            const { data: sameDesc } = await sb.from("listings").select("id,source_url,status")
              .eq("description", desc).neq("status", "rejected").limit(20);
            const curKey = canonicalSourceKey(sourceUrl) || "";
            duplicateDescription = (sameDesc || []).some((x: any) =>
              String(x.id) !== String(listingId) && canonicalSourceKey(String(x.source_url || "")) !== curKey
            );
          }
          const draftRow = {
            title: rawTitle,
            description: desc,
            category,
            price: priceInfo.price,
            currency: currencyValue,
            city,
            image_url: rehosted.stored[0] || null,
            contact_phone: contactPhone,
            fields,
            quality_override: false,
            source_url: sourceUrl,
            duplicateDescription,
          };
          const rejectReasons = ingestRejectionReasons(draftRow);
          const missing = listingQualityMissing(draftRow);
          // v6.33.0: mandatory publish gate (all five checks).
          const curGateKey = canonicalSourceKey(sourceUrl) || "";
          const gateTitle = normalizeDescForDedupe(rawTitle);
          const gateDesc = normalizeDescForDedupe(desc);
          const duplicatePublished = activeSnapForGate.some((a: any) =>
            a.key !== curGateKey && ((gateTitle && a.title === gateTitle) || (gateDesc.length >= 20 && a.desc === gateDesc) || isNearDuplicatePublished({ ...draftRow, source_key: curGateKey, currency: currencyValue, contact_phone: contactPhone }, { ...a.raw, source_key: a.key }))
          );
          const gate = publishGate({ ...draftRow, fields }, { duplicatePublished });
          fields.gateVersion = "v6.33.0";
          fields.gateCheckedAt = nowIso;
          fields.gateChecks = gate.checks;
          fields.gateReasons = gate.reasons;
          if (rejectReasons.length) {
            fields.rejectionReasons = rejectReasons;
            fields.rejectedAt = nowIso;
            for (const rr of rejectReasons) bump(stats.reject_reasons, rr);
          }
          // v6.33.0: quality gate replaces quarantine as the ONLY route to
          // automatic publish. Every gate check is mandatory. When sync gate
          // publishing is not enabled yet, passers still stay pending_review
          // with their gate result recorded (staged rollout).
          const canDirectPublish = DIRECT_PUBLISH_ENABLED && !autoPublishPaused && rejectReasons.length === 0 && !blockedWord && gate.ok && gatePublishEnabled;
          const status = blockedWord ? "blocked" : rejectReasons.length > 0 ? "rejected" : canDirectPublish ? "active" : "pending_review";
          const note = blockedWord
            ? `محظور — كلمة محظورة: ${blockedWord}`
            : rejectReasons.length > 0
              ? `بوابة الجودة — مرفوض: ${rejectReasons.join("، ")}`
              : gate.ok
                ? (canDirectPublish
                  ? "بوابة الجودة v6.33.0 — اجتاز الشروط الخمسة (نشر تلقائي)"
                  : "بوابة الجودة v6.33.0 — اجتاز الشروط الخمسة؛ النشر التلقائي في وضع المرحلة التجريبية")
                : `بوابة الجودة v6.33.0 — محجوز: ${gate.reasons.join("، ")}`;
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
            currency: currencyValue,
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
            // live listings.published_at is NOT NULL: never insert null.
            published_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          };

          // v6.31.5: a rejected row with the same source URL is re-evaluated.
          // If the fixed extraction now passes, revive it to pending_review (no new row).
          if (reusableRejected) {
            // Already rejected and the new extraction still rejects it: not new work,
            // so it must not consume the per-run limit.
            if (status === "rejected") { stats.skipped_duplicate++; bump(stats.skip_reasons, "مرفوض سابقاً بلا تغيير"); continue; }
            if (status === "blocked") { stats.skipped_duplicate++; bump(stats.skip_reasons, "محظور سابقاً بلا تغيير"); continue; }
            const { id: _rid, created_at: _rcreated, dedupe_key: _rdk, ...patch } = row;
            // v6.32.0: a revived row must always have published_at (NOT NULL column).
            const upd = {
              ...patch,
              dedupe_key: reusableRejected.dedupe_key || dedupe,
              published_at: resolvePublishedAt(reusableRejected.published_at, nowIso),
            };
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

          // active + new => enqueue one Telegram publish job (DB trigger only
          // covers UPDATE of status, so a new active row needs this explicitly).
          stats.published++;
          try {
            await sb.rpc("enqueue_system_job", {
              p_job_type: "telegram_publish",
              p_payload: { listing_id: row.id },
              p_dedupe_key: `telegram:listing:${row.id}`,
            });
          } catch { /* worker picks it up on the next run */ }
          if (DIRECT_PUBLISH_ENABLED && status === "active" && tgToken && tgChannel && !paused && !autoPublishPaused && telegramPosted < TELEGRAM_MAX_PER_RUN) {
            try {
              const sent = await sendListingToChat(tgApi, tgToken, tgChannel, row);
              await sb.from("listings").update({ telegram_message_id: sent.message_id, telegram_published_at: new Date().toISOString() }).eq("id", row.id);
              telegramPosted++; stats.telegram_posted++;
              await saveHealth(sb, {
                channel_id: tgChannel, channel_ids: [tgChannel], channel_source: tgChannelSource, channel_env_var: "TELEGRAM_CHANNEL_ID",
                checked_at: nowIso, last_success: { at: nowIso, message_id: sent.message_id, title: row.title, listing_id: row.id, chat_id: String(sent.chat?.id ?? tgChannel) },
                last_check: { at: nowIso, method: "auto_ingest_sendMessage", ok: true, channel_id: tgChannel, channel_ids: [tgChannel], channel_source: tgChannelSource },
              });
            } catch (tgErr) {
              const tgMsg = String((tgErr as any)?.message || tgErr).slice(0, 300);
              telegramErrors++; stats.telegram_errors++;
              stats.error = (stats.error ? stats.error + "; " : "") + `telegram_error: ${tgMsg}`.slice(0, 300);
              await saveHealth(sb, {
                channel_id: tgChannel || null, channel_ids: tgChannel ? [tgChannel] : [], channel_source: tgChannelSource, channel_env_var: "TELEGRAM_CHANNEL_ID",
                checked_at: nowIso,
                last_check: { at: nowIso, method: "auto_ingest_sendMessage", ok: false, channel_id: tgChannel || null, channel_ids: tgChannel ? [tgChannel] : [], channel_source: tgChannelSource, error: tgMsg, listing_id: row.id },
                last_error: { at: nowIso, text: tgMsg, listing_id: row.id, channel_id: tgChannel || null, channel_source: tgChannelSource },
              });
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

        if (processedLink) {
          cursors[source.id] = { last_url: processedLink, updated_at: new Date().toISOString() };
          await setAppConfig(sb, "ingest_cursor", cursors);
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

    // v6.36.3: record publishing health (last successful publish per section)
    // and alert admins when publishing stalls. Never silent.
    const publishHealth = await recordPublishHealth(sb, totals);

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

    return json({ ok: true, run_id: crypto.randomUUID(), sources: results.length, only_host: onlyHost || null, totals, cleanup, paused, auto_publish_paused: autoPublishPaused, publish_health: publishHealth, results });
  } catch (e) {
    const msg = String((e as any)?.message || e).slice(0, 500);
    return json({ ok: false, error: "internal_error", detail: msg }, 500);
  }
});
