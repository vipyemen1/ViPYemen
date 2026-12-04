#!/usr/bin/env node
/**
 * حارس حزمة الإصدار — يمنع رفع أي ملف غير ضروري أو مكرر أو خطير.
 *
 * الاستخدام:
 *   node scripts/release-guard.mjs assets.json        # من: gh release view --json assets
 *   node scripts/release-guard.mjs assets.json --soft # تحذير بدل فشل
 *
 * القواعد:
 *   1) كل ملف يجب أن يطابق قائمة مسموحة (APK/AAB/IPA/ZIP/MD/PNG/JSON/SHA256).
 *   2) ممنوع أسماء مخلفات: .DS_Store, node_modules, *.log, .env, *.bak, *.tmp.
 *   3) ممنوع التكرار: نفس البصمة الرقمية (digest) مرتين، أو نفس الاسم.
 *   4) سقف الحجم: APK/AAB ≤ 120MB، IPA ≤ 120MB، ZIP ≤ 60MB، مستند ≤ 5MB.
 *   5) سقف الحزمة كاملة: 300MB — يحمي حدود الخطط المجانية.
 */
import { readFileSync } from "node:fs";

const [, , file, ...flags] = process.argv;
const SOFT = flags.includes("--soft");
if (!file) {
  console.error("usage: release-guard.mjs <assets.json> [--soft]");
  process.exit(2);
}

const raw = JSON.parse(readFileSync(file, "utf8"));
const assets = Array.isArray(raw) ? raw : (raw.assets ?? []);

const ALLOWED_EXT = /\.(apk|aab|ipa|zip|md|png|jpe?g|json|sha256|txt)$/i;
const ALLOWED_NAMES = /^(LICENSE|NOTICE)$/i;
const FORBIDDEN = /(^|\/)(\.DS_Store|Thumbs\.db|node_modules|\.env(\..*)?|.*\.(log|bak|tmp|map))$/i;
const LIMITS = [
  { test: /\.(apk|aab)$/i, max: 120 * 1024 * 1024 },
  { test: /\.ipa$/i, max: 120 * 1024 * 1024 },
  { test: /\.zip$/i, max: 60 * 1024 * 1024 },
  { test: /\.(md|json|txt|sha256|png|jpe?g)$/i, max: 5 * 1024 * 1024 },
];
const TOTAL_MAX = 300 * 1024 * 1024;

const problems = [];
const seenNames = new Set();
const seenDigests = new Map();
let total = 0;

for (const asset of assets) {
  const name = String(asset.name ?? "");
  const size = Number(asset.size ?? 0);
  const digest = String(asset.digest ?? asset.sha256 ?? "");
  total += size;

  if (!name) problems.push("أصل بلا اسم");
  if (FORBIDDEN.test(name)) problems.push(`ملف مخلفات: ${name}`);
  else if (!ALLOWED_EXT.test(name) && !ALLOWED_NAMES.test(name)) problems.push(`امتداد غير مسموح: ${name}`);

  if (seenNames.has(name)) problems.push(`اسم مكرر: ${name}`);
  seenNames.add(name);

  if (digest) {
    if (seenDigests.has(digest)) problems.push(`محتوى مكرر: ${name} = ${seenDigests.get(digest)}`);
    else seenDigests.set(digest, name);
  }

  for (const rule of LIMITS) {
    if (rule.test.test(name) && size > rule.max) {
      problems.push(`حجم زائد: ${name} (${(size / 1024 / 1024).toFixed(1)}MB > ${rule.max / 1024 / 1024}MB)`);
    }
  }
}

if (total > TOTAL_MAX) {
  problems.push(`إجمالي الحزمة ${(total / 1024 / 1024).toFixed(1)}MB يتجاوز الحد ${TOTAL_MAX / 1024 / 1024}MB`);
}

console.log(`أصول: ${assets.length} · إجمالي: ${(total / 1024 / 1024).toFixed(1)}MB · بصمات: ${seenDigests.size}`);

if (problems.length === 0) {
  console.log("✔ الحزمة نظيفة: لا مخلفات، لا تكرار، لا حجم زائد");
  process.exit(0);
}

for (const problem of problems) console.log(`::${SOFT ? "warning" : "error"}::${problem}`);
process.exit(SOFT ? 0 : 1);
