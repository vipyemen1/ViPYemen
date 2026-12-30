// Supabase Edge Function: ingest-pipeline (v6.41.0)
// Staged ingest line: fetch (light) -> ingest_queue -> process (one item at a
// time) -> publish (system_jobs/telegram_publish via automation-worker).
//
// - fetch:   reads the feed/sitemap list only, dedupes by URL key + content
//            hash + queue id BEFORE any detail page or image is fetched, keeps
//            an incremental watermark per source, enqueues new items.
// - process: claims a small fair batch from the queue (max per source, time
//            budget), fetches the detail page/images for ONE item, applies the
//            publish gate, stores the listing idempotently and enqueues the
//            publish job. A failure retries with backoff; the source is never
//            re-crawled from zero.
// - alert_failure: called by scheduled workflows on failure (admin alert).
//
// Auth: service_role key or x-ingest-secret (INGEST_SECRET). Never anonymous.
// Deploy: supabase functions deploy ingest-pipeline --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  stripHtml as xStripHtml, cleanTitle as xCleanTitle, detectCity as xDetectCity, detectPrice as xDetectPrice,
  detectPriceInfo, extractPhones, extractYemeniPhone, detectDistrict, detectPropertyType, detectArea, detectPurpose,
  stripTitleFromDescription, stripDuplicateTitlePrefix, resolveCity, extractFromHtml, fetchPageHtml, rehostImages,
  isNonListingUrl, extractListingCode, canonicalSourceKey, urlLocale, hrajyeIdUrl, categoryFromSourceCategory, sourceHost,
} from "../_shared/extract.ts";
import {
  ingestRejectionReasons, publishGate, isNearDuplicatePublished, normalizeDescForDedupe, looksLikeCodeTitle,
} from "../_shared/quality.ts";
import { isServiceRoleKey } from "../_shared/auth.ts";
import {
  fetchText, parseRss, parseJsonItems, fetchSitemapEntries, looksLikeListing, itemTime, type FeedItem,
} from "../_shared/feed.ts";

const AR = /[\u0600-\u06FF]/;

// Hard limits: per source, per run, and time budgets.
const FETCH_MAX_SOURCES_PER_RUN = 4;
const FETCH_MAX_ITEMS_PER_SOURCE = 40;
const FETCH_TIME_BUDGET_MS = 45000;
const PROCESS_MAX_ITEMS_PER_RUN = 8;
const PROCESS_PER_SOURCE = 3;
const PROCESS_TIME_BUDGET_MS = 90000;
const LOCK_TTL_SECONDS = 180;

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

const CATEGORY_DAYS: Record<string, number> = { jobs: 30, real_estate: 45, e_marketing: 21 };
const REAL_ESTATE_WORDS = ["عقار", "شقة", "شقق", "فيلا", "أرض", "ارض", "منزل", "بيت", "عمارة", "إيجار", "ايجار", "للبيع", "للإيجار", "مكتب", "محل", "مزرعة", "عقارات", "سكن", "تمليك", "أراضي", "اراضي"];
const JOB_WORDS = ["وظيفة", "وظائف", "توظيف", "مطلوب", "راتب", "دوام", "عمل", "شاغر", "فرصة عمل", "مهندس", "محاسب", "مبيعات", "سائق", "مندوب"];
const MARKET_WORDS = ["سيارة", "سيارات", "جوال", "جوالات", "هاتف", "لابتوب", "كمبيوتر", "أثاث", "اجهزة", "أجهزة", "للبيع", "مستعمل", "جديد", "حراج", "سلعة", "منتج", "دراجة", "اجهزة كهربائية", "ملابس"];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
  });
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
  if (/\/jobs?\/|career|vacanc|job-/.test(path)) return { category: "jobs", certain: true };
  if (/\/properties\/|\/property\/|\/aqar|\/real-?estate|\/عقار|\/شقق|\/اراضي/.test(path)) return { category: "real_estate", certain: true };
  if (/\/cars?\/|\/items?\/|\/product|\/ads?\/|\/market|\/سيارات|\/اجهزة/.test(path)) return { category: "e_marketing", certain: true };
  const top = Math.max(re, jo, ma);
  if (top === 0) return { category: "e_marketing", certain: false };
  if (re === top) return { category: "real_estate", certain: re > jo && re > ma };
  if (jo === top) return { category: "jobs", certain: jo > re && jo > ma };
  return { category: "e_marketing", certain: ma > re && ma > jo };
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

// ============================================================================
// Stage 1: fetch (light list only)
// ============================================================================
async function runFetch(sb: any, worker: string, opts: { maxSources: number; maxItems: number; budgetMs: number; sourceId?: string | null }) {
  const startedAt = Date.now();
  const deadline = startedAt + opts.budgetMs;
  const results: any[] = [];
  let enqueued = 0, duplicates = 0, candidatesTotal = 0, claimed = 0, failures = 0;
  let lastError: string | null = null;

  while (claimed < opts.maxSources && Date.now() < deadline) {
    const { data: claimRows, error: claimErr } = await sb.rpc("ingest_claim_source", {
      p_worker: worker, p_ttl_seconds: LOCK_TTL_SECONDS, p_source_id: opts.sourceId || null,
    });
    if (claimErr) { lastError = "claim_source_error"; break; }
    const claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
    if (!claim || !claim.source) break;
    claimed++;

    const source = claim.source;
    const sourceId = String(source.id);
    const watermarkMs = claim.watermark ? new Date(claim.watermark).getTime() : null;
    const cursor = claim.cursor && typeof claim.cursor === "object" ? claim.cursor : {};
    const nowIso = new Date().toISOString();
    const stats: any = {
      source_id: sourceId, feed_items: 0, candidates: 0, enqueued: 0, duplicates: 0,
      skipped: 0, error_code: null as string | null,
    };

    const releaseFail = async (code: string) => {
      stats.error_code = code;
      failures++;
      lastError = lastError || code;
      await sb.rpc("ingest_release_source", {
        p_source_id: sourceId, p_worker: worker, p_ok: false, p_error_code: code,
      });
      await insertIngestLog(sb, {
        source_id: sourceId, run_id: crypto.randomUUID(), run_at: nowIso,
        fetched: stats.feed_items, inserted: 0, skipped_duplicate: 0, blocked: 0, error: code,
      });
    };

    try {
      if (!source.url || !isAllowedUrl(String(source.url))) {
        await releaseFail("source_not_allowed");
        results.push(stats);
        continue;
      }
      const feedUrl = isAllowedUrl(String(source.url))!;
      const fetched = await fetchText(feedUrl.toString());
      if (!fetched.ok || !fetched.text) {
        await releaseFail(`feed_http_${fetched.status || "error"}`);
        results.push(stats);
        continue;
      }

      let items: FeedItem[] = [];
      let listCount = 0;
      if (source.type === "api" || /^\s*[\[{]/.test(fetched.text)) {
        try { items = parseJsonItems(JSON.parse(fetched.text)); } catch { items = []; }
        listCount = items.length;
      } else if (source.type === "rss" || /<rss|<feed\b/i.test(fetched.text)) {
        items = parseRss(fetched.text);
        listCount = items.length;
      } else {
        const entries = await fetchSitemapEntries(feedUrl.toString(), (raw) => Boolean(isAllowedUrl(raw)));
        listCount = entries.length;
        items = entries
          .filter((e) => looksLikeListing(e.url, source.rejected_paths))
          .sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || ""))
          .map((e) => ({ title: "", link: e.url, description: "", pubDate: e.lastmod }));
      }
      stats.feed_items = listCount;

      if (!items.length) {
        await sb.rpc("ingest_release_source", {
          p_source_id: sourceId, p_worker: worker, p_ok: true, p_watermark: null,
          p_cursor: { ...cursor, last_run_at: nowIso, seen: 0 }, p_http_status: 200, p_feed_items: 0,
        });
        await insertIngestLog(sb, {
          source_id: sourceId, run_id: crypto.randomUUID(), run_at: nowIso,
          fetched: listCount, inserted: 0, skipped_duplicate: 0, blocked: 0, error: "no_items",
        });
        results.push(stats);
        continue;
      }

      // Incremental: only items newer than the saved watermark, newest first.
      const nowMs = Date.now();
      let maxTime: number | null = watermarkMs;
      const candidates: Array<{ item: FeedItem; link: string; time: number | null }> = [];
      let skipped = 0;
      for (const it of items) {
        const rawLink = String(it.link || "").trim();
        if (!rawLink) { skipped++; continue; }
        const u = isAllowedUrl(rawLink);
        if (!u) { skipped++; continue; }
        const link = u.toString();
        if (isNonListingUrl(link, source.rejected_paths)) { skipped++; continue; }
        const t = itemTime(it, nowMs);
        if (t !== null && (maxTime === null || t > maxTime)) maxTime = t;
        if (watermarkMs !== null && t !== null && t <= watermarkMs) continue;
        candidates.push({ item: it, link, time: t });
      }
      candidates.sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
      const take = candidates.slice(0, opts.maxItems);
      stats.candidates = candidates.length;
      stats.skipped = skipped;

      const queueItems: any[] = [];
      const seenExternal = new Set<string>();
      for (const c of take) {
        const canonical = canonicalSourceKey(c.link) || c.link.toLowerCase();
        if (seenExternal.has(canonical)) { stats.duplicates++; continue; }
        seenExternal.add(canonical);
        const dedupeKey = await sha256Hex(canonical);
        const title = xCleanTitle(c.item.title || "").slice(0, 200);
        const desc = xStripHtml(c.item.description || "").slice(0, 500);
        const contentHash = await sha256Hex(`${canonical}|${title.toLowerCase()}|${desc.toLowerCase()}`);
        queueItems.push({
          external_id: canonical,
          canonical_url: c.link,
          dedupe_key: dedupeKey,
          content_hash: contentHash,
          feed_item: {
            title: c.item.title || "",
            link: c.link,
            description: c.item.description || "",
            images: Array.isArray(c.item.images) ? c.item.images.slice(0, 10) : [],
            pubDate: c.item.pubDate || null,
            content_hash: contentHash,
          },
        });
      }

      let enq = { received: 0, enqueued: 0, duplicates: 0 };
      if (queueItems.length) {
        const { data: enqData, error: enqErr } = await sb.rpc("ingest_enqueue_items", {
          p_source_id: sourceId, p_items: queueItems,
        });
        if (enqErr) throw new Error(`enqueue_error: ${enqErr.message}`);
        if (enqData) enq = enqData;
      }
      stats.enqueued = Number(enq.enqueued || 0);
      stats.duplicates += Number(enq.duplicates || 0);
      enqueued += stats.enqueued;
      duplicates += stats.duplicates;
      candidatesTotal += stats.candidates;

      const lastUrl = take.length ? take[take.length - 1].link : (cursor.last_url || null);
      const nextCursor = {
        ...cursor,
        last_url: lastUrl,
        last_run_at: nowIso,
        seen: candidates.length,
      };
      await sb.rpc("ingest_release_source", {
        p_source_id: sourceId, p_worker: worker, p_ok: true,
        p_watermark: maxTime ? new Date(Math.min(maxTime, Date.now())).toISOString() : null,
        p_cursor: nextCursor, p_http_status: 200, p_feed_items: listCount,
      });
      await insertIngestLog(sb, {
        source_id: sourceId, run_id: crypto.randomUUID(), run_at: nowIso,
        fetched: listCount, inserted: stats.enqueued, skipped_duplicate: stats.duplicates,
        blocked: 0, error: null,
      });
    } catch (e) {
      await releaseFail(String((e as any)?.message || e).slice(0, 300));
    }
    results.push(stats);
  }

  const status = failures > 0 ? (failures === claimed ? "error" : "warning") : "ok";
  const summary = { claimed_sources: claimed, enqueued, duplicates, candidates: candidatesTotal, failures, results };
  try {
    await sb.rpc("record_automation_run", {
      p_run_type: "ingest_fetch", p_status: status, p_summary: summary,
      p_error: lastError, p_started_at: new Date(startedAt).toISOString(),
    });
  } catch { /* run log is best effort */ }

  if (failures > 0) {
    try {
      await sb.rpc("notify_system_alert", {
        p_kind: failures === claimed && claimed > 0 ? "ingest_fetch_failed" : "ingest_fetch_partial",
        p_title: failures === claimed && claimed > 0 ? "تنبيه: فشل جلب الاستيراد بالكامل" : "تنبيه: فشل جزئي في جلب الاستيراد",
        p_message: `فشل ${failures} من ${claimed} مصدر في تشغيلة الجلب. راجع ingest_logs و automation_runs.`,
        p_payload: { claimed, failures, error_code: lastError },
        p_cooldown_minutes: 30,
      });
    } catch { /* alert best effort */ }
  }

  // Free-plan valve: alert at 70% of any limit (cooldown 12h).
  try { await sb.rpc("check_quota_alerts"); } catch { /* quota guard is best effort */ }

  return { ok: true, stage: "fetch", status, summary };
}

// ============================================================================
// Stage 2: process (one queue item at a time, details + gate + idempotent store)
// ============================================================================
type ProcessCtx = {
  blocklist: string[];
  sources: Map<string, any>;
  worker: string;
};

async function loadSource(sb: any, ctx: ProcessCtx, sourceId: string) {
  if (ctx.sources.has(sourceId)) return ctx.sources.get(sourceId);
  let row: any = null;
  let res = await sb.from("ingest_sources")
    .select("id,name,url,category,type,is_active,mixed,rejected_paths").eq("id", sourceId).maybeSingle();
  if (res.error && /rejected_paths/i.test(String(res.error.message || ""))) {
    res = await sb.from("ingest_sources").select("id,name,url,category,type,is_active,mixed").eq("id", sourceId).maybeSingle();
  }
  row = res.data || null;
  ctx.sources.set(sourceId, row);
  return row;
}

async function processQueueItem(sb: any, q: any, ctx: ProcessCtx) {
  const nowIso = new Date().toISOString();
  const feed = q.feed_item && typeof q.feed_item === "object" ? q.feed_item : {};
  const url = String(q.canonical_url || feed.link || "").trim();
  const allowed = isAllowedUrl(url);
  if (!allowed) {
    await sb.rpc("ingest_finish_item", { p_id: q.id, p_outcome: "skipped", p_reason_code: "url_not_allowed" });
    return "skipped";
  }
  const source = await loadSource(sb, ctx, String(q.source_id));
  if (!source) {
    await sb.rpc("ingest_finish_item", { p_id: q.id, p_outcome: "skipped", p_reason_code: "source_missing" });
    return "skipped";
  }
  const sourceUrl = allowed.toString();
  const sourceName = String(source.name || "");
  const rawTitle0 = xCleanTitle(String(feed.title || ""));
  const feedDesc = xStripHtml(String(feed.description || ""));
  const feedImages: string[] = Array.isArray(feed.images) ? feed.images : [];
  const feedText = `${rawTitle0} ${feedDesc}`;
  const feedPrice = xDetectPrice(feedText).price;

  // 1) Detail page only when the light feed item is incomplete.
  let page: ReturnType<typeof extractFromHtml> | null = null;
  if (!rawTitle0 || !AR.test(rawTitle0) || !feedDesc || feedDesc.length <= 280 || feedImages.length === 0 || !feedPrice || !xDetectCity(feedText)) {
    let fetchUrl = sourceUrl;
    let html = await fetchPageHtml(fetchUrl);
    if (!html) {
      const idUrl = hrajyeIdUrl(sourceUrl);
      if (idUrl && idUrl !== fetchUrl) {
        html = await fetchPageHtml(idUrl);
        if (html) fetchUrl = idUrl;
      }
    }
    if (html) page = extractFromHtml(html, fetchUrl);
  }

  const baseTitle = AR.test(rawTitle0) ? rawTitle0 : (page?.title && AR.test(page.title) ? page.title : (page?.title || rawTitle0));
  let rawTitle = xCleanTitle(baseTitle);
  if (sourceHost(sourceUrl) === "sakank.com") rawTitle = xCleanTitle(stripDuplicateTitlePrefix(rawTitle));

  const listingCode = extractListingCode(sourceUrl);
  const titleIsArabic = AR.test(rawTitle);
  if (listingCode) {
    const { data: sameCodeRows } = await sb.from("listings")
      .select("id,title,status").ilike("source_url", `%/property/${listingCode}%`).limit(20);
    const liveRows = (sameCodeRows || []).filter((x: any) => String(x.status || "") !== "rejected");
    const hasArabic = liveRows.some((x: any) => AR.test(String(x.title || "")));
    if (!titleIsArabic && hasArabic) {
      await sb.rpc("ingest_finish_item", { p_id: q.id, p_outcome: "duplicate", p_reason_code: "locale_duplicate" });
      return "duplicate";
    }
  }

  const descSource = page?.description || feedDesc;
  let desc = stripTitleFromDescription(String(descSource || ""), rawTitle).slice(0, 4000);
  if (/أضخم دليل لـ?\s*عقارات صنعاء/.test(desc) && feedDesc && !/أضخم دليل/.test(feedDesc)) {
    desc = stripTitleFromDescription(feedDesc, rawTitle).slice(0, 4000);
  }
  const adExtractText = `${rawTitle} ${desc} ${page?.adText || ""}`;
  const fullText = `${adExtractText} ${page?.rawText || ""} ${feedText}`;
  const blockedWord = isBlocked(fullText, ctx.blocklist);

  const dedupeKey = await sha256Hex(canonicalSourceKey(sourceUrl) || sourceUrl.toLowerCase());
  const { data: existingRows, error: exErr } = await sb.from("listings")
    .select("id,status,dedupe_key,published_at").eq("dedupe_key", dedupeKey).limit(1);
  if (exErr) throw new Error(`existing_lookup_error: ${exErr.message}`);
  const existing = existingRows?.[0] || null;
  if (existing && String(existing.status) !== "rejected") {
    // Idempotent: already stored by a previous try or another worker.
    await sb.rpc("ingest_finish_item", {
      p_id: q.id, p_outcome: "duplicate", p_listing_id: existing.id, p_reason_code: "already_exists",
    });
    return "duplicate";
  }
  const reusableRejected = existing;

  const listingId = reusableRejected?.id || crypto.randomUUID();
  const candidateImages = [...(page?.images || []), ...feedImages];
  const rehosted = candidateImages.length ? await rehostImages(sb, listingId, candidateImages, 8) : { stored: [], failed: [] };
  const ldOffer = page && page.ldPrice ? { price: page.ldPrice, currency: page.ldCurrency || "" } : undefined;
  const detectedPrice = detectPriceInfo(adExtractText, sourceUrl, ldOffer);
  const currencyValue = detectedPrice.currency || null;
  const city = resolveCity(adExtractText, page?.city || "") || xDetectCity(`${rawTitle} ${desc}`) || "";
  const district = (page?.district || "") || detectDistrict(adExtractText) || "";
  const propertyType = page?.propertyType || detectPropertyType(adExtractText) || "";
  const area = page?.area || detectArea(`${adExtractText} ${desc} ${page?.adText || ""}`) || "";
  const purpose = page?.purpose || detectPurpose(adExtractText) || "";
  const sakankPagePhone = sourceHost(sourceUrl) === "sakank.com" && /^\+?9677\d{8}$/.test(String(page?.phone || "").replace(/\s/g, "")) ? String(page?.phone) : "";
  const extractedPhone = sakankPagePhone || extractYemeniPhone(`${feed.title || ""} ${rawTitle0} ${desc} ${page?.phone || ""} ${page?.adText || ""}`);
  const phones = extractedPhone ? [extractedPhone.replace(/\D/g, "")] : (page?.phone ? [String(page.phone).replace(/\D/g, "")] : extractPhones(`${rawTitle} ${desc}`));
  const contactPhone = extractedPhone || (phones[0] ? `+${phones[0]}` : null);
  const contentHash = String(q.content_hash || feed.content_hash || "");

  const fields: Record<string, any> = {};
  if (rehosted.stored.length) { fields.imageUrl = rehosted.stored[0]; fields.images = rehosted.stored; }
  if (propertyType) fields.propertyType = propertyType;
  if (area) fields.area = area;
  if (district) fields.district = district;
  if (purpose) fields.purpose = purpose;
  if (page?.postedAt) fields.postedAt = page.postedAt;
  if (currencyValue) fields.currency = currencyValue;
  fields.currencySource = detectedPrice.currencySource || "غير محدد";
  fields.priceSource = detectedPrice.priceSource === "text" ? "نص الإعلان" : detectedPrice.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
  if (detectedPrice.priceConflict) fields.priceConflict = detectedPrice.priceConflict;
  if (contactPhone) { fields.phone = contactPhone; fields.phoneSource = extractedPhone ? "نص العنوان/الوصف" : "صفحة المصدر"; }
  if (page?.sourceCategory) fields.sourceCategory = page.sourceCategory;
  if (page?.sourceSubcategory) fields.sourceSubcategory = page.sourceSubcategory;
  if (/عند\s*التواصل/.test(desc)) fields.priceText = "عند التواصل";
  if (contentHash) fields.contentHash = contentHash;
  fields.queueItemId = q.id;
  if (rawTitle0 && AR.test(rawTitle0) && rawTitle0 !== rawTitle) fields.sourceTitle = rawTitle0.slice(0, 200);

  let category = String(source.category || "real_estate");
  const sourceCat = categoryFromSourceCategory(page?.sourceCategory || "");
  if (sourceCat) {
    category = sourceCat;
  } else if (source.mixed) {
    category = classifyMixed(fullText, sourceUrl).category;
  }
  if (category !== "real_estate") { delete fields.propertyType; delete fields.area; }

  const displayTitle = (rawTitle || "(بلا عنوان)").slice(0, 120);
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
    price: detectedPrice.price,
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
  const curGateKey = canonicalSourceKey(sourceUrl) || "";
  const gateTitle = normalizeDescForDedupe(rawTitle);
  const gateDesc = normalizeDescForDedupe(desc);
  // Only matching active candidates are fetched from the DB (same phone/title/desc),
  // so no full active-listings list is downloaded on every run.
  let activeCandidates: any[] = [];
  try {
    const { data: cand } = await sb.rpc("ingest_active_candidates", {
      p_title: gateTitle, p_desc: desc, p_phone: contactPhone || "", p_limit: 40,
    });
    activeCandidates = Array.isArray(cand) ? cand : [];
  } catch { /* candidate lookup is best effort; exact dedupe still applies */ }
  const duplicatePublished = activeCandidates.some((a: any) => {
    const aKey = canonicalSourceKey(String(a.source_url || "")) || "";
    if (aKey === curGateKey) return false;
    const aTitle = normalizeDescForDedupe(a.title);
    const aDesc = normalizeDescForDedupe(a.description);
    return Boolean(gateTitle && aTitle === gateTitle) ||
      (gateDesc.length >= 20 && aDesc === gateDesc) ||
      isNearDuplicatePublished(
        { ...draftRow, source_key: curGateKey, currency: currencyValue, contact_phone: contactPhone },
        { ...a, source_key: aKey },
      );
  });
  const gate = publishGate({ ...draftRow, fields }, { duplicatePublished });
  fields.gateVersion = "v6.41.0";
  fields.gateCheckedAt = nowIso;
  fields.gateChecks = gate.checks;
  fields.gateReasons = gate.reasons;
  if (rejectReasons.length) {
    fields.rejectionReasons = rejectReasons;
    fields.rejectedAt = nowIso;
  }

  const status = blockedWord ? "blocked" : rejectReasons.length > 0 ? "rejected" : gate.ok ? "active" : "pending_review";
  const note = blockedWord
    ? `محظور — كلمة محظورة: ${blockedWord}`
    : rejectReasons.length > 0
      ? `بوابة الجودة — مرفوض: ${rejectReasons.join("، ")}`
      : gate.ok
        ? "بوابة الجودة v6.41.0 — اجتاز الشروط (نشر تلقائي)"
        : `بوابة الجودة v6.41.0 — محجوز: ${gate.reasons.join("، ")}`;
  const days = CATEGORY_DAYS[category] || 21;
  const activeLike = status === "active";
  const row = {
    id: listingId,
    source_id: source.id,
    source_url: sourceUrl,
    source_name: sourceName,
    dedupe_key: dedupeKey,
    origin: "auto_ingest",
    status,
    category,
    title: displayTitle,
    description: desc || null,
    price: detectedPrice.price,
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
    published_at: activeLike ? nowIso : (reusableRejected?.published_at ? String(reusableRejected.published_at) : nowIso),
    created_at: nowIso,
    updated_at: nowIso,
  };

  const failedKeys = gate.checks.filter((c: any) => !c.ok).map((c: any) => String(c.key || "check"));
  let outcome: string;
  let reasonCode: string;
  if (status === "blocked") { outcome = "blocked"; reasonCode = "blocked_keyword"; }
  else if (status === "rejected") { outcome = "rejected"; reasonCode = "rejected_quality"; }
  else if (status === "pending_review") { outcome = "pending_review"; reasonCode = `pending_gate:${failedKeys.join("+") || "unknown"}`.slice(0, 180); }
  else { outcome = "published"; reasonCode = "gate_passed"; }

  if (reusableRejected) {
    const { id: _rid, created_at: _rcreated, dedupe_key: _rdk, ...patch } = row;
    const { error: uErr } = await sb.from("listings").update(patch).eq("id", reusableRejected.id);
    if (uErr) throw new Error(`revive_error: ${uErr.message}`);
  } else {
    const { error: insErr } = await sb.from("listings").insert(row);
    if (insErr && (String(insErr.message || "").toLowerCase().includes("duplicate") || insErr.code === "23505")) {
      await sb.rpc("ingest_finish_item", { p_id: q.id, p_outcome: "duplicate", p_reason_code: "unique_conflict" });
      return "duplicate";
    }
    if (insErr) throw new Error(`insert_error: ${insErr.message}`);
  }

  if (status === "active") {
    // Publish stage = system_jobs job (one ever per listing, unique dedupe key).
    try {
      await sb.rpc("enqueue_system_job", {
        p_job_type: "telegram_publish",
        p_payload: { listing_id: listingId },
        p_dedupe_key: `telegram:listing:${listingId}`,
      });
    } catch { /* automation-worker retries from the DB trigger side; job row is durable */ }
  }

  await sb.rpc("ingest_finish_item", { p_id: q.id, p_outcome: outcome, p_listing_id: listingId, p_reason_code: reasonCode });
  return outcome;
}

async function runProcess(sb: any, worker: string, opts: { maxItems: number; perSource: number; budgetMs: number }) {
  const startedAt = Date.now();
  const deadline = startedAt + opts.budgetMs;
  const counts: Record<string, number> = { published: 0, pending_review: 0, rejected: 0, blocked: 0, duplicate: 0, skipped: 0, failed: 0 };
  const failures: string[] = [];

  const ctx: ProcessCtx = {
    blocklist: [],
    sources: new Map(),
    worker,
  };
  try {
    const { data: blocks } = await sb.from("ingest_blocklist").select("keyword");
    ctx.blocklist = (blocks || []).map((r: any) => String(r.keyword));
  } catch { /* blocklist optional */ }
  let processed = 0;
  let claimed = 0;
  while (processed < opts.maxItems && Date.now() < deadline) {
    const want = Math.min(opts.maxItems - processed, 8);
    const { data: items, error: claimErr } = await sb.rpc("ingest_claim_items", {
      p_worker: worker, p_limit: want, p_per_source: opts.perSource, p_ttl_seconds: LOCK_TTL_SECONDS,
    });
    if (claimErr) { failures.push(`claim_items_error: ${claimErr.message}`.slice(0, 200)); break; }
    const list = (items || []) as any[];
    if (!list.length) break;

    for (const q of list) {
      if (Date.now() >= deadline) break;
      claimed++;
      try {
        const outcome = await processQueueItem(sb, q, ctx);
        counts[outcome] = (counts[outcome] || 0) + 1;
      } catch (e) {
        const msg = String((e as any)?.message || e).slice(0, 400);
        const errCode = msg.split(":")[0].replace(/[^a-z0-9_]/gi, "_").slice(0, 60) || "processing_error";
        await sb.rpc("ingest_fail_item", { p_id: q.id, p_error_code: errCode, p_error: msg });
        counts.failed++;
        failures.push(errCode);
      }
      processed++;
    }
  }

  const status = counts.failed > 0 ? (counts.failed === claimed ? "error" : "warning") : "ok";
  const summary = { claimed, processed, time_used_ms: Date.now() - startedAt, ...counts };
  try {
    await sb.rpc("record_automation_run", {
      p_run_type: "ingest_process", p_status: status, p_summary: summary,
      p_error: failures[0] || null, p_started_at: new Date(startedAt).toISOString(),
    });
  } catch { /* run log is best effort */ }

  // Never silent: valid output with zero visible publish, and full failure.
  let zeroAlert: any = null;
  try { zeroAlert = (await sb.rpc("check_zero_publish_alert", { p_window_minutes: 180 })).data; } catch { /* optional */ }
  try { await sb.rpc("check_publish_stall"); } catch { /* optional */ }
  if (counts.failed > 0) {
    try {
      await sb.rpc("notify_system_alert", {
        p_kind: "ingest_process_failed",
        p_title: counts.failed === claimed && claimed > 0 ? "تنبيه: فشل معالجة الاستيراد" : "تنبيه: فشل جزئي في معالجة الاستيراد",
        p_message: `فشل ${counts.failed} من ${claimed} عنصر في مرحلة المعالجة. الأسباب: ${failures.slice(0, 5).join(", ")}`,
        p_payload: { claimed, failed: counts.failed, codes: failures.slice(0, 10) },
        p_cooldown_minutes: 30,
      });
    } catch { /* alert best effort */ }
  }

  // Free-plan valve: alert at 70% of any limit (cooldown 12h).
  try { await sb.rpc("check_quota_alerts"); } catch { /* quota guard is best effort */ }

  return { ok: true, stage: "process", status, summary, zero_publish_alert: zeroAlert };
}

// ============================================================================
// HTTP entry
// ============================================================================
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } });
  if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) return json({ ok: false, error: "missing_env" }, 500);
    const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const ingestSecret = Deno.env.get("INGEST_SECRET") || "";
    const authorized = (await isServiceRoleKey(supabaseUrl, bearer, serviceKey)) ||
      Boolean(ingestSecret && req.headers.get("x-ingest-secret") === ingestSecret);
    if (!authorized) return json({ ok: false, error: "UNAUTHORIZED: service role key or x-ingest-secret required" }, 401);

    let body: Record<string, any> = {};
    try { body = await req.json(); } catch { /* empty body = fetch */ }
    const action = String(body.action || "fetch");
    const worker = String(body.worker || "ingest-pipeline").slice(0, 60);

    // Free-plan valve: near a limit the run slows down (smaller batches,
    // slower fetch) instead of stopping suddenly.
    let throttle = 0;
    try {
      const { data: quota } = await sb.rpc("ingest_quota_state");
      throttle = Number(quota?.throttle || 0);
    } catch { throttle = 0; }

    if (action === "fetch") {
      let maxSources = Math.min(Math.max(Number(body.max_sources) || FETCH_MAX_SOURCES_PER_RUN, 1), 8);
      let maxItems = Math.min(Math.max(Number(body.max_items) || FETCH_MAX_ITEMS_PER_SOURCE, 1), 100);
      if (throttle >= 2) {
        maxSources = 1;
        maxItems = Math.min(maxItems, throttle >= 3 ? 5 : 10);
      }
      const res = await runFetch(sb, worker, {
        maxSources, maxItems,
        sourceId: String(body.source_id || "").trim() || null,
        budgetMs: Math.min(Math.max(Number(body.time_budget_ms) || FETCH_TIME_BUDGET_MS, 5000), 50000),
      });
      return json({ ...res, throttle });
    }

    if (action === "process") {
      let limit = Math.min(Math.max(Number(body.limit) || PROCESS_MAX_ITEMS_PER_RUN, 1), 20);
      let perSource = Math.min(Math.max(Number(body.per_source) || PROCESS_PER_SOURCE, 1), 10);
      if (throttle >= 2) {
        limit = Math.min(limit, throttle >= 3 ? 2 : 4);
        perSource = 1;
      }
      const res = await runProcess(sb, worker, {
        maxItems: limit, perSource,
        budgetMs: Math.min(Math.max(Number(body.time_budget_ms) || PROCESS_TIME_BUDGET_MS, 5000), 95000),
      });
      return json({ ...res, throttle });
    }

    if (action === "stats") {
      const [{ data: q, error: qErr }, { data: h }, { data: quota }] = await Promise.all([
        sb.rpc("ingest_queue_stats"),
        sb.rpc("publish_health"),
        sb.rpc("ingest_quota_state"),
      ]);
      if (qErr) return json({ ok: false, error: qErr.message }, 500);
      return json({ ok: true, queue: q, publish_health: h, quota });
    }

    if (action === "maintenance") {
      // Daily guard: prune old automation rows and check the 70% quota alert.
      // Runs even when pg_cron is not enabled.
      let cleanup: any = null, quota: any = null, quotaAlert: any = null;
      try { cleanup = (await sb.rpc("cleanup_automation_logs")).data; } catch (e) { cleanup = { error: String((e as any)?.message || e).slice(0, 200) }; }
      try { quota = (await sb.rpc("ingest_quota_state")).data; } catch { /* optional */ }
      try { quotaAlert = (await sb.rpc("check_quota_alerts")).data; } catch { /* optional */ }
      return json({ ok: true, cleanup, quota, quota_alert: quotaAlert });
    }

    if (action === "alert_failure") {
      const workflow = String(body.workflow || "scheduled-workflow").slice(0, 80);
      const runId = String(body.run_id || "").slice(0, 40);
      const runUrl = String(body.run_url || "").slice(0, 300);
      const dedupeKey = String(body.dedupe_key || "").slice(0, 80);
      const { data, error } = await sb.rpc("notify_system_alert", {
        p_kind: String(body.kind || "scheduled_run_failed").slice(0, 80),
        p_title: `تنبيه: فشل تشغيلة مجدولة (${workflow})`,
        p_message: `فشلت تشغيلة GitHub المجدولة «${workflow}». رقم التشغيلة: ${runId}. راجع سجل التشغيل.`,
        p_payload: { workflow, run_id: runId, run_url: runUrl, dedupe_key: dedupeKey },
        p_cooldown_minutes: Math.min(Math.max(Number(body.cooldown_minutes) || 15, 1), 720),
      });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, alert: data });
    }

    return json({ ok: false, error: `unknown_action: ${action}` }, 400);
  } catch (e) {
    return json({ ok: false, error: "internal_error", detail: String((e as any)?.message || e).slice(0, 500) }, 500);
  }
});
