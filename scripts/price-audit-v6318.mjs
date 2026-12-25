// v6.31.8 one-shot READ-ONLY audit before price reprocess:
// dumps pending_review rows and the v6.31.6 rejected batch with reasons.
// Uses only Supabase REST. Changes nothing in the database.
import { writeFileSync, mkdirSync } from "node:fs";

const URL_BASE = (process.env.SUPABASE_URL || "https://yubjinfqrrikxpcuwdum.supabase.co").replace(/\/$/, "");
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
if (!KEY) { console.error("missing SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function rest(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const cols = "id,title,description,status,category,price,currency,city,image_url,contact_phone,source_url,source_name,fields,admin_note,created_at,updated_at";
const pending = await rest(`listings?select=${cols}&status=eq.pending_review&order=created_at.asc&limit=300`);
const rejected = await rest(`listings?select=${cols}&status=eq.rejected&order=updated_at.desc&limit=1000`);
const v6316 = rejected.filter((r) => {
  const by = String(r.fields?.rejectedBy || "");
  return by.startsWith("v6.31.6") || by.startsWith("v6316") || /v6\.31\.6|v6316/.test(String(r.admin_note || ""));
});

const byReason = {};
const byMarker = {};
for (const r of v6316) {
  byMarker[String(r.fields?.rejectedBy || "(none)")] = (byMarker[String(r.fields?.rejectedBy || "(none)")] || 0) + 1;
  for (const reason of (r.fields?.rejectionReasons || ["(none)"])) byReason[reason] = (byReason[reason] || 0) + 1;
}

const payload = {
  at: new Date().toISOString(),
  pending_count: pending.length,
  v6316_rejected_count: v6316.length,
  byMarker,
  byReason,
  pending,
  v6316_rejected: v6316,
};
mkdirSync("release/v6.31.8", { recursive: true });
writeFileSync("release/v6.31.8/AUDIT_BEFORE.json", JSON.stringify(payload, null, 2), "utf8");

const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
let md = `# ViP Yemen v6.31.8 — تدقيق قبل إعادة معالجة الأسعار (قراءة فقط)\n\n`;
md += `- التاريخ: ${payload.at}\n`;
md += `- pending_review: ${pending.length}\n`;
md += `- مرفوض دفعة v6.31.6: ${v6316.length}\n\n`;
md += `## المرفوضون في دفعة v6.31.6\n\n| # | العنوان | المصدر | علامة الرفض | السبب | الوصف (طول) | السعر | العملة | صورة |\n|---|---|---|---|---|---|---|---|---|\n`;
v6316.forEach((r, i) => {
  md += `| ${i + 1} | ${esc(r.title)} | ${esc(r.source_url)} | ${esc(r.fields?.rejectedBy || "—")} | ${esc((r.fields?.rejectionReasons || [r.admin_note || ""]).join("، "))} | ${esc(String(r.description || "").trim().length)} | ${esc(r.price ?? "—")} | ${esc(r.currency || "—")} | ${r.image_url || (Array.isArray(r.fields?.images) && r.fields.images.length) ? "نعم" : "لا"} |\n`;
});
md += `\n## الحالية pending_review (${pending.length}) — السعر الحالي\n\n| # | العنوان | السعر | العملة | مصدر العملة | JSON-LD/سابق |\n|---|---|---|---|---|---|\n`;
pending.forEach((r, i) => {
  md += `| ${i + 1} | ${esc(r.title)} | ${esc(r.price ?? "—")} | ${esc(r.currency || "—")} | ${esc(r.fields?.currencySource || "—")} | ${esc(JSON.stringify(r.fields?.priceConflict || null))} |\n`;
});
writeFileSync("release/v6.31.8/AUDIT_BEFORE.md", md, "utf8");
console.log(`WROTE audit pending=${pending.length} v6316_rejected=${v6316.length} markers=${JSON.stringify(byMarker)}`);
