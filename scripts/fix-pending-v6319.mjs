// v6.31.9 one-shot: fix pending_review rows with the new price/title rules and
// write a before/after table.
// Rules: NEVER publish, NEVER change status, NEVER delete, NEVER touch sources,
// app_config or pause flags. Uses Supabase REST with the service role key.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

if (!existsSync("/tmp/v6319_extract.mjs")) {
  execFileSync("./node_modules/.bin/esbuild", ["supabase/functions/_shared/extract.ts", "--bundle", "--format=esm", "--outfile=/tmp/v6319_extract.mjs"], { stdio: "inherit" });
}
const X = await import(pathToFileURL("/tmp/v6319_extract.mjs").href + "?t=" + Date.now());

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
const nowIso = () => new Date().toISOString();
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

const cols = "id,title,description,status,category,price,currency,city,contact_phone,source_url,source_name,fields,created_at";
const rows = await rest(`listings?select=${cols}&status=eq.pending_review&order=created_at.asc&limit=500`);
console.log(`pending_review rows: ${rows.length}`);

const out = [];
for (const r of rows) {
  const h = host(String(r.source_url || ""));
  const titleBefore = String(r.title || "");
  const titleAfter = h === "sakank.com" ? X.cleanTitle(X.stripDuplicateTitlePrefix(titleBefore)).slice(0, 120) : titleBefore;
  let price = typeof r.price === "number" ? r.price : (r.price ? Number(r.price) : null);
  let currency = price === null ? null : (r.currency || null);
  const existing = r.fields && typeof r.fields === "object" ? { ...r.fields } : {};
  let priceSourceBefore = existing.priceSource || "غير محدد";
  let priceSourceAfter = priceSourceBefore;
  let currencySourceAfter = existing.currencySource || "غير محدد";
  let priceNote = existing.priceNote || null;

  // Only fill a price when the row currently has none; never overwrite an existing price here.
  if (price === null) {
    const info = X.detectPriceInfo(`${titleBefore} ${r.description || ""}`, String(r.source_url || ""));
    if (info.price !== null) {
      price = info.price;
      currency = info.currency || null;
      priceSourceAfter = info.priceSource === "text" ? "نص الإعلان" : info.priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "غير محدد";
      currencySourceAfter = info.currencySource || "غير محدد";
      priceNote = null;
    } else {
      // price null => currency null
      currency = null;
      priceSourceAfter = "غير محدد";
      currencySourceAfter = "غير محدد — لا سعر في نص الإعلان";
      priceNote = "السعر غير مذكور في نص الإعلان";
    }
  }

  const fields = { ...existing };
  if (currency) fields.currency = currency; else { delete fields.currency; delete fields.currencySource; }
  if (currency) fields.currencySource = currencySourceAfter;
  fields.priceSource = priceSourceAfter;
  if (priceNote) fields.priceNote = priceNote; else delete fields.priceNote;
  fields.v6319FixedAt = nowIso();

  const patch = { title: titleAfter, price, currency, fields, updated_at: nowIso() };
  await patchRow(r.id, patch);

  out.push({
    id: r.id,
    source: h,
    title_before: titleBefore,
    title_after: titleAfter,
    price_before: r.price ?? null,
    currency_before: r.currency ?? null,
    price_after: price,
    currency_after: currency,
    price_source_before: priceSourceBefore,
    price_source_after: priceSourceAfter,
    currency_source_after: currency ? currencySourceAfter : "—",
  });
  console.log(`ROW ${r.id} | ${r.price ?? "null"} ${r.currency || ""} -> ${price ?? "null"} ${currency || ""} | ${titleAfter.slice(0, 50)}`);
}

// Verify the pause flags were not changed (read only).
let flags = null;
try {
  const cfg = await rest("app_config?select=key,value&key=in.(auto_publish_paused,ingest_quarantine_mode)");
  flags = Object.fromEntries((cfg || []).map((x) => [x.key, x.value]));
} catch { flags = null; }

mkdirSync("release/v6.31.9", { recursive: true });
const json = { generated_at: nowIso(), pending_count: out.length, rows: out, flags_after: flags };
writeFileSync("release/v6.31.9/PENDING31_BEFORE_AFTER.json", JSON.stringify(json, null, 2));

const md = [];
md.push("# ViP Yemen v6.31.9 — جدول قبل/بعد لصفوف pending_review");
md.push("");
md.push(`- التاريخ: ${json.generated_at}`);
md.push(`- العدد: ${out.length}`);
md.push("- لا نشر، لا تغيير حالة، لا حذف، لا تعديل على المصادر أو الحجر أو النشر التلقائي.");
md.push(`- أعلام التوقف بعد التشغيل: ${flags ? JSON.stringify(flags) : "غير مقروءة"}`);
md.push("");
md.push("| # | id | المصدر | العنوان قبل | العنوان بعد | السعر قبل | العملة قبل | السعر بعد | العملة بعد | مصدر السعر بعد |");
md.push("|---|---|---|---|---|---|---|---|---|---|");
out.forEach((r, i) => {
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 120);
  md.push(`| ${i + 1} | ${r.id} | ${r.source} | ${esc(r.title_before)} | ${esc(r.title_after)} | ${r.price_before ?? "غير مذكور"} | ${r.currency_before ?? "—"} | ${r.price_after ?? "غير مذكور"} | ${r.currency_after ?? "—"} | ${esc(r.price_source_after)} |`);
});
md.push("");
md.push("## ملاحظات");
md.push("- `price = null` يعني `currency = null`.");
md.push("- عنوان سكنك: أُزيلت البادئة المكررة (نوع + بيع/إيجار + مدينة - العنوان الكامل) وبقي العنوان الكامل.");
md.push("- «ب270 ال دولار» أصبح 270,000 USD.");
writeFileSync("release/v6.31.9/PENDING31_BEFORE_AFTER.md", md.join("\n") + "\n");
console.log("report written");
