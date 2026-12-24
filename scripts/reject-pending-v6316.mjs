// v6.31.6 one-shot: reject the remaining junk pending rows (recorded reasons)
// and write the final 25-row review table. Uses only the Supabase REST API with
// the service role key from env. Never publishes, never changes sources/quarantine.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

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

const rejectByUrl = new Map([
  ["https://sakank.com/ar/property/SA-BA56E8", "الوصف الأصلي قصير (SA BA56E8) — خارج الـ25 الحقيقية"],
  ["https://sakank.com/ar/property/SA-BE07EE", "الوصف الأصلي قصير/غير مؤهل (SA BE07EE) — خارج الـ25 الحقيقية"],
  ["https://www.sanaaonline.net/2026/12/772855446-692.html", "وصف أصلي قصير/غير مؤهل (692) — خارج الـ25 الحقيقية"],
  ["https://www.sanaaonline.net/2026/12/694.html", "وصف أصلي قصير/غير مؤهل (694) — خارج الـ25 الحقيقية"],
  ["https://www.sanaaonline.net/2026/12/24-691.html", "وصف أصلي قصير/غير مؤهل (691) — خارج الـ25 الحقيقية"],
  ["https://www.sanaaonline.net/2026/11/10-270-772855446.html", "وصف أصلي قصير/غير مؤهل (10-270) — خارج الـ25 الحقيقية"],
]);

const pending = await rest("listings?select=id,title,description,status,category,price,currency,city,contact_phone,source_url,source_name,fields&status=eq.pending_review&order=created_at.asc&limit=300");
console.log("pending before:", pending.length);
let rejectedNow = 0;
for (const r of pending) {
  const url = String(r.source_url || "");
  const reasons = [];
  if (/hrajye\.com/i.test(url)) reasons.push("خارج الـ25 الحقيقية (مصدر حراجية التجريبي)");
  if (rejectByUrl.has(url)) reasons.push(rejectByUrl.get(url));
  if (!reasons.length) continue;
  const fields = { ...(r.fields && typeof r.fields === "object" ? r.fields : {}) };
  fields.rejectionReasons = reasons;
  fields.rejectedAt = new Date().toISOString();
  fields.rejectedBy = "v6316_reject";
  const patch = {
    status: "rejected",
    admin_note: `بوابة الجودة v6.31.6 — مرفوض: ${reasons.join("، ")}`,
    fields,
    updated_at: new Date().toISOString(),
  };
  await rest(`listings?id=eq.${encodeURIComponent(r.id)}`, { method: "PATCH", body: JSON.stringify(patch) });
  rejectedNow++;
  console.log("REJECTED", r.id, r.title, "|", reasons.join("; "));
}

let stillPending = await rest("listings?select=id,title,description,status,category,price,currency,city,contact_phone,source_url,source_name,fields&status=eq.pending_review&order=created_at.asc&limit=300");
// Remove source-template phone numbers (e.g. sakank footer +967785666601) from pending rows.
const SITE_PHONES = new Set(["967785666601", "785666601", "967778566660", "778566660"]);
let phonesCleaned = 0;
for (const r of stillPending) {
  const f = { ...(r.fields && typeof r.fields === "object" ? r.fields : {}) };
  const digits = String(f.phone || r.contact_phone || "").replace(/\D/g, "");
  if (!digits || !SITE_PHONES.has(digits)) continue;
  delete f.phone; delete f.phoneSource;
  await rest(`listings?id=eq.${encodeURIComponent(r.id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      contact_phone: null, contact_whatsapp: null, fields: f,
      updated_at: new Date().toISOString(),
    }),
  });
  phonesCleaned++;
  console.log("CLEANED SITE PHONE", r.id, r.title, digits);
}
if (phonesCleaned) {
  stillPending = await rest("listings?select=id,title,description,status,category,price,currency,city,contact_phone,source_url,source_name,fields&status=eq.pending_review&order=created_at.asc&limit=300");
}
const allRejected = await rest("listings?select=id,title,source_url,source_name,fields,admin_note,status&status=eq.rejected&limit=1000");
const v6316Rejected = allRejected.filter((x) => String(x.fields?.rejectedBy || "").startsWith("v6316") || String(x.fields?.rejectedBy || "").startsWith("v6.31.6"));

const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const yes = (v) => (v ? "نعم" : "لا");
let md = `# ViP Yemen v6.31.6 — جدول الـ25 بعد الإصلاح\n\n`;
md += `- التاريخ: ${new Date().toISOString()}\n`;
md += `- بانتظار المراجعة: ${stillPending.length} · مرفوض في هذه الدفعة: ${v6316Rejected.length} (الجديد الآن: ${rejectedNow})\n`;
md += `- لا نشر تلقائي، المصادر موقوفة، الحجر مفعّل.\n\n`;
md += `## جدول المراجعة (${stillPending.length})\n\n`;
md += `| # | العنوان | السعر | العملة | مصدر العملة | الهاتف | المدينة | الحي | صورة |\n|---|---|---|---|---|---|---|---|---|\n`;
stillPending.forEach((r, i) => {
  const f = r.fields || {};
  const price = r.price ? Number(r.price).toLocaleString("en-US") : "غير مذكور";
  md += `| ${i + 1} | ${esc(r.title)} | ${esc(price)} | ${esc(f.currency || r.currency || "—")} | ${esc(f.currencySource || "—")} | ${esc(f.phone || r.contact_phone || "—")} | ${esc(r.city || "—")} | ${esc(f.district || "—")} | ${yes(r.image_url || f.imageUrl || (Array.isArray(f.images) && f.images.length))} |\n`;
});
const reasonCounts = {};
for (const r of v6316Rejected) for (const x of (r.fields?.rejectionReasons || ["غير محدد"])) reasonCounts[x] = (reasonCounts[x] || 0) + 1;
md += `\n## أسباب الرفض (${v6316Rejected.length} صفاً)\n\n| السبب | العدد |\n|---|---|\n`;
for (const [k, v] of Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])) md += `| ${esc(k)} | ${v} |\n`;
md += `\n## قائمة المرفوضين في هذه الدفعة\n\n| # | العنوان | المصدر | السبب |\n|---|---|---|---|\n`;
v6316Rejected.forEach((r, i) => {
  md += `| ${i + 1} | ${esc(r.title)} | ${esc(r.source_url)} | ${esc((r.fields?.rejectionReasons || [r.admin_note || ""]).join("، "))} |\n`;
});
const out = "release/v6.31.6/PENDING_TABLE_FINAL.md";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, md, "utf8");
console.log(`WROTE ${out} pending=${stillPending.length} rejectedTotal=${v6316Rejected.length}`);
if (stillPending.length !== 25) {
  console.error(`WARNING: pending count is ${stillPending.length}, expected 25`);
}
