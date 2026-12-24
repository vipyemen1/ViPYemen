// Build a full audit table of current pending_review rows from Supabase REST JSON.
// Usage: node scripts/build-pending-audit.mjs <input.json> <output.md>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
const [input, output] = process.argv.slice(2);
if (!input || !output) { console.error("usage: build-pending-audit.mjs <in.json> <out.md>"); process.exit(1); }
const rows = JSON.parse(readFileSync(input, "utf8").replace(/^\uFEFF/, ""));
if (!Array.isArray(rows)) { console.error("unexpected response", JSON.stringify(rows).slice(0, 300)); process.exit(1); }
const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const yes = (v) => (v ? "نعم" : "لا");
let md = `# ViP Yemen v6.31.6 — تدقيق pending_review الحالي\n\n`;
md += `- التاريخ: ${new Date().toISOString()}\n- العدد: ${rows.length}\n\n`;
md += `| # | id | العنوان | الفئة | المصدر | source_name | السعر | العملة | الهاتف | المدينة | الحي | صورة | طول الوصف | الوصف |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
rows.forEach((r, i) => {
  const f = r.fields || {};
  const desc = String(r.description || "");
  md += `| ${i + 1} | ${esc(r.id)} | ${esc(r.title)} | ${esc(r.category)} | ${esc(r.source_url)} | ${esc(r.source_name)} | ${esc(r.price ?? "—")} | ${esc(f.currency || r.currency || "—")} | ${esc(f.phone || r.contact_phone || "—")} | ${esc(r.city || "—")} | ${esc(f.district || "—")} | ${yes(r.image_url || f.imageUrl || (Array.isArray(f.images) && f.images.length))} | ${desc.length} | ${esc(desc.slice(0, 160))} |\n`;
});
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, md, "utf8");
console.log(`WROTE ${output} rows=${rows.length}`);
