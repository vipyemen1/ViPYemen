#!/usr/bin/env node
/**
 * 🧭 صفحات المسارات الثابتة (Static route pages) — توافق كل الاستضافات
 *
 * GitHub Pages وRender (وكثير من مضيفات الملفات الثابتة) لا تدعم إعادة
 * كتابة المسارات إلى `index.html`، فتفتح `/jobs` أو `/real-estate` مباشرة
 * على **404** رغم أن التطبيق نفسه يعمل. الحل القياسي: لكل مسار عام ملف
 * `index.html` حقيقي داخل مجلد باسمه، فيصبح `/jobs/` صفحة 200 على أي مضيف
 * بدون أي قاعدة سيرفر.
 *
 * يعمل بعد `vite build` مباشرة، ويحترم `--base` (GitHub Pages) لأن النسخ
 * مصدره `dist/index.html` نفسه بعد أن أعاد Vite كتابة روابط الأصول.
 *
 * ⚠️ لا يُولّد مجلدات لصفحات HTML المستقلة (privacy-policy / data-deletion)
 * بوصفها صفحات SPA، بل ينسخ **الملف الحقيقي** داخلها حتى يقرأه مراجعو
 * Google Play وApp Store ومتصفحات بلا JavaScript.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const indexPath = resolve(dist, "index.html");

if (!existsSync(indexPath)) {
  console.log("[routes] dist/index.html غير موجود — تخطٍّ (لا بناء بعد).");
  process.exit(0);
}

/** المسارات العامة للتطبيق (SPA) — بلا صفحات HTML مستقلة. */
const ROUTES = [
  "jobs",
  "real-estate",
  "emarket",
  "software",
  "offers",
  "channels",
  "assistant",
  "auth",
  "admin",
  "payment",
  "contract",
  "terms",
  "unsubscribe",
];

const shell = readFileSync(indexPath);
let created = 0;

for (const route of ROUTES) {
  const dir = resolve(dist, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "index.html"), shell);
  created++;
}

// SPA fallback لأي مسار غير معروف (GitHub Pages يخدم 404.html تلقائياً).
writeFileSync(resolve(dist, "404.html"), shell);

// صفحات المتاجر المستقلة: تُخدَم كملف حقيقي داخل مجلد باسمها أيضاً،
// فيعمل `/privacy-policy/` و`/data-deletion/` على كل مضيف بلا قواعد.
for (const page of ["privacy-policy", "data-deletion"]) {
  const src = resolve(dist, `${page}.html`);
  if (!existsSync(src)) continue;
  const dir = resolve(dist, page);
  mkdirSync(dir, { recursive: true });
  copyFileSync(src, resolve(dir, "index.html"));
  created++;
}

console.log(`[routes] تم توليد ${created} مساراً ثابتاً + 404.html داخل dist/`);
