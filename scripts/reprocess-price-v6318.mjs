// v6.31.8 one-shot: reprocess prices of the 25 pending_review rows with the new
// Arabic price parser, and re-evaluate the non-hrajye v6.31.6 rejected rows by
// concrete gate reasons (reinstating any valid ad to pending_review).
// It NEVER publishes, NEVER sets active, never touches sources/quarantine, and
// never deletes rows. Uses Supabase REST with the service role key from env.
import { existsSync, mkdirSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

if (!existsSync("/tmp/v6318_extract.mjs")) {
  execFileSync("./node_modules/.bin/esbuild", ["supabase/functions/_shared/extract.ts", "--bundle", "--format=esm", "--outfile=/tmp/v6318_extract.mjs"], { stdio: "inherit" });
}
if (!existsSync("/tmp/v6318_quality.mjs")) {
  execFileSync("./node_modules/.bin/esbuild", ["supabase/functions/_shared/quality.ts", "--bundle", "--format=esm", "--outfile=/tmp/v6318_quality.mjs"], { stdio: "inherit" });
}
const X = await import(pathToFileURL("/tmp/v6318_extract.mjs").href + "?t=" + Date.now());
const Q = await import(pathToFileURL("/tmp/v6318_quality.mjs").href + "?t=" + Date.now());

const URL_BASE = (process.env.SUPABASE_URL || "https://yubjinfqrrikxpcuwdum.supabase.co").replace(/\/$/, "");
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
if (!KEY) { console.error("missing SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function rest(path, opts = {}) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const patchRow = (id, patch) => rest(`listings?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
const SITE_PHONES = new Set(["967785666601", "785666601", "967778566660", "778566660", "967770066355", "770066355", "967711780999", "711780999", "967773597404", "773597404"]);
const sameSource = (url) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const nowIso = () => new Date().toISOString();

const cols = "id,title,description,status,category,price,currency,city,image_url,contact_phone,source_url,source_name,fields,admin_note,created_at,updated_at";
const pending = await rest(`listings?select=${cols}&status=eq.pending_review&order=created_at.asc&limit=300`);
const rejected = await rest(`listings?select=${cols}&status=eq.rejected&order=updated_at.desc&limit=1000`);
const candidates = rejected.filter((r) => String(r.fields?.rejectedBy || "") === "v6316_reject" && sameSource(r.source_url) !== "hrajye.com");

async function extractPage(url) {
  try {
    const html = await X.fetchPageHtml(url, 20000);
    return html ? X.extractFromHtml(html, url) : null;
  } catch { return null; }
}

function newPrice(row, page) {
  const adText = `${row.title || ""} ${row.description || ""} ${page?.adText || ""}`;
  const ld = page && page.ldPrice ? { price: page.ldPrice, currency: page.ldCurrency || "" } : undefined;
  const info = X.detectPriceInfo(adText, String(row.source_url || ""), ld);
  const existing = row.fields && typeof row.fields === "object" ? row.fields : {};
  let price = info.price;
  let currency = info.currency;
  let currencySource = info.currencySource;
  let priceSource = info.priceSource;
  let priceConflict = info.priceConflict;
  // No price in ad text and no JSON-LD: do not keep a fake template price.
  if (price === null) {
    // keep currency rule label for visibility, price stays null
    if (!currency) {
      const fallback = X.sourceCurrencyDefault(String(row.source_url || ""));
      const storedCur = X.normalizeCurrency(row.currency);
      if (storedCur) { currency = storedCur; currencySource = "العملة المحفوظة في الصف"; }
      else if (fallback) { currency = fallback.currency; currencySource = fallback.label; }
    }
    priceSource = "none";
    priceConflict = null;
  }
  return { price, currency, currencySource, priceSource, priceConflict, existing };
}

function cleanSitePhone(row, fields) {
  const digits = String(fields.phone || row.contact_phone || "").replace(/\D/g, "");
  // Only treat phone as a site-template phone when it is on the blocklist.
  if (digits && SITE_PHONES.has(digits)) { delete fields.phone; delete fields.phoneSource; return true; }
  return false;
}

// ── 1) Reprocess the 25 pending_review rows (prices only) ──────────────────
const priceRows = [];
for (const r of pending) {
  const page = await extractPage(String(r.source_url || ""));
  const p = newPrice(r, page);
  const fields = { ...p.existing };
  const clearedPhone = cleanSitePhone(r, fields);
  if (p.currency) fields.currency = p.currency;
  fields.currencySource = p.currencySource || "غير محدد";
  fields.priceSource = p.priceSource === "text" ? "نص الإعلان" : p.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
  if (p.priceConflict) fields.priceConflict = p.priceConflict; else delete fields.priceConflict;
  delete fields.priceNote;
  if (p.price === null) fields.priceNote = "السعر غير مذكور في نص الإعلان";
  fields.priceReprocessVersion = "v6.31.8";
  fields.priceReprocessedAt = nowIso();
  const patch = {
    price: p.price,
    currency: p.currency || r.currency || null,
    fields,
    updated_at: nowIso(),
  };
  if (clearedPhone) { patch.contact_phone = null; patch.contact_whatsapp = null; }
  await patchRow(r.id, patch);
  priceRows.push({
    id: r.id, title: r.title, source_url: r.source_url,
    price_before: r.price, currency_before: r.currency,
    price_after: p.price, currency_after: p.currency || r.currency || null,
    source_after: fields.priceSource, currency_source: fields.currencySource,
    conflict: p.priceConflict || null,
    page_fetched: Boolean(page),
  });
  console.log(`PENDING ${r.id} | ${r.price ?? "null"} -> ${p.price ?? "null"} ${p.currency || ""} | ${String(r.title || "").slice(0, 50)}`);
}

// ── 2) Re-evaluate the non-hrajye v6.31.6 rejected rows by reason ───────────
const liveDesc = new Map();
for (const r of pending) {
  const k = Q.normalizeDescForDedupe(r.description);
  if (k && k.length >= 20) liveDesc.set(k, (liveDesc.get(k) || 0) + 1);
}
const reviewed = [];
for (const r of candidates) {
  const page = await extractPage(String(r.source_url || ""));
  const p = newPrice(r, page);
  const fields = { ...p.existing };
  const clearedPhone = cleanSitePhone(r, fields);
  const title = X.cleanTitle(r.title || page?.title || "").slice(0, 120);
  const desc = X.stripTitleFromDescription(String(r.description || page?.description || ""), title).slice(0, 4000);
  const nonListing = X.isNonListingUrl(String(r.source_url || ""), null);
  const city = X.resolveCity(`${title} ${desc}`, page?.city || "") || r.city || "";
  const district = X.detectDistrict(`${title} ${desc}`) || page?.district || fields.district || "";
  const category = String(r.category || "real_estate");
  const images = Array.isArray(fields.images) ? fields.images : [];
  const imageUrl = r.image_url || fields.imageUrl || images[0] || null;
  const norm = Q.normalizeDescForDedupe(desc);
  const dupCount = (liveDesc.get(norm) || 0) > 0;
  if (p.currency) fields.currency = p.currency;
  fields.currencySource = p.currencySource || "غير محدد";
  fields.priceSource = p.priceSource === "text" ? "نص الإعلان" : p.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
  if (p.priceConflict) fields.priceConflict = p.priceConflict; else delete fields.priceConflict;
  delete fields.priceNote;
  if (p.price === null) fields.priceNote = "السعر غير مذكور في نص الإعلان";
  if (district) fields.district = district;
  const draft = {
    title, description: desc, category, price: p.price, currency: p.currency || r.currency || null,
    city, image_url: imageUrl, fields, contact_phone: clearedPhone ? null : (r.contact_phone || null),
    source_url: String(r.source_url || ""), duplicateDescription: dupCount,
  };
  const reasons = [];
  if (nonListing) reasons.push(`صفحة نظام/غير إعلان (${nonListing})`);
  for (const rr of Q.ingestRejectionReasons(draft)) {
    // Reprocess rule: an existing real ad may stay without a stated price; the reviewer sees it.
    if (rr === "لا يوجد سعر ولا وصف حقيقي") continue;
    if (!reasons.includes(rr)) reasons.push(rr);
  }
  const valid = reasons.length === 0;
  fields.priceReprocessVersion = "v6.31.8";
  fields.priceReprocessedAt = nowIso();
  const patch = {
    title, description: desc || null, price: p.price, currency: p.currency || r.currency || null,
    city: city || null, image_url: imageUrl, fields, updated_at: nowIso(),
  };
  if (clearedPhone) { patch.contact_phone = null; patch.contact_whatsapp = null; }
  if (valid) {
    delete fields.rejectionReasons; delete fields.rejectedAt; delete fields.rejectedBy;
    fields.reinstatedAt = nowIso();
    fields.reinstatedBy = "v6.31.8_price_recheck";
    fields.reinstatedNote = "كان صالحاً — الرفض السابق كان بلا سبب كافٍ";
    patch.status = "pending_review";
    patch.admin_note = "أُعيد للمراجعة في v6.31.8 — كان صالحاً (رفض سابق بلا سبب كافٍ) — لا نشر تلقائي";
    if (norm && norm.length >= 20) liveDesc.set(norm, (liveDesc.get(norm) || 0) + 1);
  } else {
    fields.rejectionReasons = reasons;
    fields.rejectedAt = nowIso();
    fields.rejectedBy = "v6.31.8_recheck";
    patch.status = "rejected";
    patch.admin_note = `بوابة الجودة v6.31.8 — مرفوض: ${reasons.join("، ")}`;
  }
  await patchRow(r.id, patch);
  reviewed.push({
    id: r.id, title, source_url: r.source_url,
    old_reason: (r.fields?.rejectionReasons || [r.admin_note || ""]).join("، "),
    decision: valid ? "reinstated_pending_review" : "rejected",
    reasons,
    price_before: r.price, price_after: p.price, currency: p.currency || r.currency || null,
    price_source: fields.priceSource,
  });
  console.log(`REJECTED-CHECK ${r.id} | ${valid ? "REINSTATED" : "REJECTED"} | ${reasons.join("; ") || "passes gate"} | ${String(title).slice(0, 50)}`);
}

const pendingAfter = await rest(`listings?select=id&status=eq.pending_review&limit=1000`);
const rejectedAfter = await rest(`listings?select=id&status=eq.rejected&limit=5000`);

const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const fmt = (n) => (n === null || n === undefined || n === "" ? "غير مذكور" : Number(n).toLocaleString("en-US"));
let md = `# ViP Yemen v6.31.8 — إعادة معالجة الأسعار قبل/بعد\n\n`;
md += `- التاريخ: ${nowIso()}\n`;
md += `- pending_review بعد المعالجة: ${pendingAfter.length}\n`;
md += `- rejected بعد المعالجة: ${rejectedAfter.length}\n`;
md += `- لا نشر، لا تفعيل لمصدر، لا إلغاء للحجر، لا حذف.\n\n`;
md += `## جدول الأسعار قبل/بعد (${priceRows.length})\n\n`;
md += `| # | العنوان | السعر قبل | العملة قبل | السعر بعد | العملة بعد | مصدر السعر بعد | تعارض |\n|---|---|---|---|---|---|---|---|\n`;
priceRows.forEach((x, i) => {
  const conflict = x.conflict ? `نص ${fmt(x.conflict.textPrice)} / JSON-LD ${fmt(x.conflict.ldPrice)}` : "—";
  md += `| ${i + 1} | ${esc(x.title)} | ${esc(fmt(x.price_before))} | ${esc(x.currency_before || "—")} | ${esc(fmt(x.price_after))} | ${esc(x.currency_after || "—")} | ${esc(x.source_after)} | ${esc(conflict)} |\n`;
});
md += `\n## مراجعة المرفوضين (${reviewed.length})\n\n`;
md += `| # | العنوان | سبب الرفض السابق | القرار | الأسباب بعد الفحص | السعر بعد |\n|---|---|---|---|---|---|\n`;
reviewed.forEach((x, i) => {
  md += `| ${i + 1} | ${esc(x.title)} | ${esc(x.old_reason)} | ${esc(x.decision === "reinstated_pending_review" ? "أُعيد إلى pending_review" : "بقي مرفوضاً")} | ${esc(x.reasons.join("، ") || "—")} | ${esc(fmt(x.price_after))} ${esc(x.currency || "")} |\n`;
});
mkdirSync("release/v6.31.8", { recursive: true });
writeFileSync("release/v6.31.8/PRICE_REPROCESS.md", md, "utf8");
writeFileSync("release/v6.31.8/PRICE_REPROCESS.json", JSON.stringify({
  at: nowIso(), pending_before: pending.length, pending_after: pendingAfter.length,
  rejected_before: rejected.length, rejected_after: rejectedAfter.length,
  price_rows: priceRows, reviewed,
}, null, 2), "utf8");
console.log(`WROTE PRICE_REPROCESS pending ${pending.length} -> ${pendingAfter.length}, reviewed=${reviewed.length}, reinstated=${reviewed.filter((x) => x.decision === "reinstated_pending_review").length}`);
