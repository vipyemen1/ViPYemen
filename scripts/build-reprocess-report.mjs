// Build the v6.31.6 pending-review table from one or more reprocess_pending
// action JSON files (merged by listing id).
// Usage: node scripts/build-reprocess-report.mjs <input1.json> [input2.json ...] <output.md>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const output = args.pop();
const inputs = args;
if (!output || !inputs.length) {
  console.error("usage: build-reprocess-report.mjs <input.json...> <output.md>");
  process.exit(1);
}
const reps = inputs.map((f) => {
  const data = JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
  return data.reprocess || data.backfill || {};
});
const sumKeys = ["checked", "updated", "enriched_currency", "enriched_phone", "fixed_city", "fixed_description", "enriched_images"];
const rep = {};
for (const k of sumKeys) rep[k] = reps.reduce((a, r) => a + Number(r[k] || 0), 0);
const itemsById = new Map();
const reasonMap = {};
for (const r of reps) {
  for (const x of (Array.isArray(r.items) ? r.items : [])) itemsById.set(String(x.id), x);
  for (const [k, v] of Object.entries(r.reasons || {})) reasonMap[k] = (reasonMap[k] || 0) + Number(v || 0);
}
rep.reasons = reasonMap;
rep.items = [...itemsById.values()];
rep.errors = reps.flatMap((r) => (Array.isArray(r.errors) ? r.errors : []));
rep.calls = reps.length;

const items = rep.items;
const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const yes = (v) => (v ? "نعم" : "لا");
const pending = items.filter((x) => x.status === "pending_review");
const rejected = items.filter((x) => x.status !== "pending_review");
const reasonCounts = Object.entries(rep.reasons || {}).sort((a, b) => b[1] - a[1]);

let md = `# ViP Yemen v6.31.6 — جدول المراجعة بعد إعادة المعالجة\n\n`;
md += `- التاريخ: ${new Date().toISOString()}\n`;
md += `- فُحص: ${rep.checked ?? 0} · حُدّث: ${rep.updated ?? 0} · بانتظار المراجعة: ${pending.length} · مرفوض: ${rejected.length}\n`;
md += `- العملة المضافة: ${rep.enriched_currency ?? 0} · الهاتف المضاف: ${rep.enriched_phone ?? 0} · المدينة المصححة: ${rep.fixed_city ?? 0} · الوصف المطول: ${rep.fixed_description ?? 0}\n`;
md += `- الحالة: لا نشر تلقائي، المصادر موقوفة، الحجر مفعّل.\n\n`;

md += `## جدول الإعلانات الجاهزة للمراجعة (${pending.length})\n\n`;
md += `| # | العنوان | السعر | العملة | مصدر العملة | الهاتف | المدينة | الحي | صورة |\n`;
md += `|---|---|---|---|---|---|---|---|---|\n`;
pending.forEach((x, i) => {
  const price = x.price ? Number(x.price).toLocaleString("en-US") : (x.price_text || "غير مذكور");
  md += `| ${i + 1} | ${esc(x.title)} | ${esc(price)} | ${esc(x.currency || "—")} | ${esc(x.currency_source || "—")} | ${esc(x.phone || "—")} | ${esc(x.city || "—")} | ${esc(x.district || "—")} | ${yes(x.has_image)} |\n`;
});

md += `\n## أسباب الرفض (بالتكرار)\n\n`;
if (reasonCounts.length) {
  md += `| السبب | العدد |\n|---|---|\n`;
  reasonCounts.forEach(([k, v]) => { md += `| ${esc(k)} | ${v} |\n`; });
} else md += `لا يوجد.\n`;

md += `\n## الصفوف المرفوضة في هذه المعالجة (${rejected.length})\n\n`;
md += `| # | العنوان | المصدر | السبب |\n|---|---|---|---|\n`;
rejected.forEach((x, i) => {
  md += `| ${i + 1} | ${esc(x.title)} | ${esc(x.source_url)} | ${esc((x.reasons || []).join("، "))} |\n`;
});

const errors = Array.isArray(rep.errors) ? rep.errors : [];
if (errors.length) {
  md += `\n## أخطاء\n\n`;
  errors.slice(0, 30).forEach((e) => { md += `- ${esc(e)}\n`; });
}

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, md, "utf8");
console.log(`WROTE ${output} pending=${pending.length} rejected=${rejected.length} calls=${rep.calls}`);
