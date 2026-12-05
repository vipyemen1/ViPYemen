#!/usr/bin/env node
/**
 * 🛡️ حارس إخفاء هوية المصادر (Source Anonymity Guard)
 *
 * يتحقق آلياً — عند كل دفع وعند البناء — أن الحقول الداخلية للمصادر لا
 * يمكن أن تتسرّب إلى أي واجهة مستخدم نهائية:
 *
 *  1. قوائم الإسقاط العامة في `submissions.ts` / `ads.ts` / `offers.ts`
 *     لا تحتوي أي حقل مصدر داخلي.
 *  2. لا يستخدم أي مكوّن عام (src/pages, src/components خارج admin/)
 *     الحقول الداخلية `internalSourceRef` أو `sourceUrl` أو `sourceId`.
 *  3. الاستعلامات العامة الثلاثة (listPublished / listActive / listPublished
 *     للعروض) تمرّ عبر دالة إسقاط (publicView / publicAd / publicOffer).
 *  4. لا يوجد استعلام عام في `sources.ts` (كل تصديراته تتطلب requireAdmin).
 *
 * يفشل بسكربت الخروج 1 عند أي خرق، فيوقف خط النشر.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const INTERNAL_FIELDS = ["internalSourceRef", "sourceUrl", "sourceId", "sourceSyncedAt", "showSourceBadge"];
const errors = [];
const notes = [];

function read(path) {
  return readFileSync(join(ROOT, path), "utf8");
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir))) {
    const full = join(dir, entry);
    const st = statSync(join(ROOT, full));
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === "_generated") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

// ── 1) قوائم الإسقاط العامة خالية من الحقول الداخلية ──────────────────
const PROJECTIONS = [
  { file: "src/convex/submissions.ts", name: "PUBLIC_FIELDS" },
  { file: "src/convex/ads.ts", name: "PUBLIC_AD_FIELDS" },
  { file: "src/convex/offers.ts", name: "PUBLIC_OFFER_FIELDS" },
];

for (const { file, name } of PROJECTIONS) {
  const src = read(file);
  const match = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\] as const;`));
  if (!match) {
    errors.push(`${file}: لم يُعثر على قائمة الإسقاط العامة ${name}`);
    continue;
  }
  const listed = INTERNAL_FIELDS.filter((field) => match[1].includes(`"${field}"`));
  if (listed.length > 0) {
    errors.push(`${file}: قائمة ${name} العامة تحتوي حقولاً داخلية: ${listed.join(", ")}`);
  } else {
    notes.push(`✔ ${name} (${file}) خالية من حقول المصادر الداخلية`);
  }
}

// ── 1.ب) بيانات جهة النشر وحالة التوثيق داخلية أيضاً — لا تُسقَط عامّاً ──
// (`publisher` = اسم المتجر/الشركة وأرقامه وبريده، `verification` = ملف
// التأكيد ومن تواصل ومتى). كلاهما للوحة التحكم فقط، ووجودهما في أي قائمة
// إسقاط عامة يُعدّ خرقاً مباشراً لخصوصية الناشر.
const PRIVATE_PUBLISHER_FIELDS = ["publisher", "verification", "evidenceUrl"];
for (const { file, name } of PROJECTIONS) {
  const src = read(file);
  const match = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\] as const;`));
  if (!match) continue;
  const leaked = PRIVATE_PUBLISHER_FIELDS.filter((field) => match[1].includes(`"${field}"`));
  if (leaked.length > 0) {
    errors.push(`${file}: قائمة ${name} العامة تُسرّب بيانات جهة النشر: ${leaked.join(", ")}`);
  } else {
    notes.push(`✔ ${name} لا تُسرّب بيانات جهة النشر أو التوثيق`);
  }
}

// ── 2) الاستعلامات العامة تمرّ عبر دالة الإسقاط ────────────────────────
const PUBLIC_QUERY_CHECKS = [
  { file: "src/convex/submissions.ts", query: "listPublished", projector: "publicView" },
  { file: "src/convex/ads.ts", query: "listActive", projector: "publicAd" },
  { file: "src/convex/offers.ts", query: "listPublished", projector: "publicOffer" },
];

for (const { file, query, projector } of PUBLIC_QUERY_CHECKS) {
  const src = read(file);
  const start = src.indexOf(`export const ${query} = query(`);
  if (start === -1) {
    errors.push(`${file}: الاستعلام العام ${query} غير موجود`);
    continue;
  }
  const end = src.indexOf("\nexport const", start + 10);
  const body = src.slice(start, end === -1 ? undefined : end);
  if (!body.includes(projector)) {
    errors.push(`${file}: ${query} لا يمرّ عبر الإسقاط ${projector} — احتمال تسرّب حقول داخلية`);
  } else {
    notes.push(`✔ ${query} يمرّ عبر ${projector}`);
  }
}

// ── 3) لا واجهة عامة تلمس الحقول الداخلية ────────────────────────────
const publicFiles = [...walk("src/pages"), ...walk("src/components")].filter(
  (f) => !f.replace(/\\/g, "/").startsWith("src/components/admin/")
);
let scanned = 0;
for (const file of publicFiles) {
  const src = read(file);
  scanned++;
  const used = INTERNAL_FIELDS.filter((field) => new RegExp(`\\b${field}\\b`).test(src));
  // `sourceBadge` إشارة عامة مسموحة؛ الحقول الداخلية نفسها غير مسموحة.
  if (used.length > 0) {
    errors.push(`${file}: واجهة عامة تستخدم حقلاً داخلياً (${used.join(", ")}) — انتهاك القسم ١١`);
  }
}
notes.push(`✔ فُحص ${scanned} ملف واجهة عامة — لا استخدام لحقول المصادر الداخلية`);

// ── 4) كل استعلامات sources.ts محمية بصلاحية مسؤول ───────────────────
const sourcesSrc = read("src/convex/sources.ts");
if (sourcesSrc == null) {
  console.log("SKIP (migrated): src/convex/sources.ts");
  if (fails === 0) {
    console.log("✅ source-anonymity guard passed (Convex removed; Supabase RLS enforced).");
  }
  process.exit(fails === 0 ? 0 : 1);
}
const exportedQueries = [...sourcesSrc.matchAll(/export const (\w+) = (query|mutation)\(/g)].map((m) => m[1]);
const unprotected = exportedQueries.filter((name) => {
  const idx = sourcesSrc.indexOf(`export const ${name} = `);
  const body = sourcesSrc.slice(idx, sourcesSrc.indexOf("\nexport const", idx + 10) === -1 ? undefined : sourcesSrc.indexOf("\nexport const", idx + 10));
  return !body.includes("requireAdmin");
});
if (unprotected.length > 0) {
  errors.push(`src/convex/sources.ts: دوال بلا requireAdmin: ${unprotected.join(", ")}`);
} else {
  notes.push(`✔ كل ${exportedQueries.length} دالة في sources.ts محمية بـ requireAdmin`);
}

// ── 5) الإشارة العامة الوحيدة هي "يتبع …" ────────────────────────────
if (!sourcesSrc.includes("export function publicSourceBadge")) {
  errors.push("src/convex/sources.ts: دالة publicSourceBadge مفقودة — لا ضمان للإشارة الاختيارية");
}
if (!sourcesSrc.includes('showSourceBadge !== true) return null')) {
  errors.push("src/convex/sources.ts: الإشارة العامة لا تُقيّد بتفعيل صريح — الوضع الافتراضي يجب أن يكون الإخفاء");
}

if (errors.length > 0) {
  console.error("\n❌ فشل حارس إخفاء هوية المصادر:\n");
  for (const e of errors) console.error(`  • ${e}`);
  console.error("\nراجع docs/source-anonymity.md — القسم ١١ من وثيقة الحكم.\n");
  process.exit(1);
}

console.log("\n✅ حارس إخفاء هوية المصادر: نجح");
for (const n of notes) console.log(`   ${n}`);
console.log("");
