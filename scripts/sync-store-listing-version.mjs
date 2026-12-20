#!/usr/bin/env node
/**
 * مزامنة إصدار قائمة المتجر مع إصدار الإصدار الفعلي.
 *
 * لماذا؟ رقم الإصدار في Android (versionCode) يُشتق في CI من الوسم نفسه
 * ( MAJOR*1000000 + MINOR*10000 + PATCH )، بينما كان ملف store-listing.json
 * يُرفق كما هو من المستودع — فكل تعديل يُنسى فيه التزامن ينشر قائمة تحمل رقماً
 * قديماً داخل الإصدار. وهذا السكربت يجعل الملف مشتقاً لا يدوياً:
 *   1) القيم المسدودة صراحةً:  node scripts/sync-store-listing-version.mjs 6.14.3 6140003
 *   2) وسم الإصدار في CI:      GITHUB_REF_TYPE=tag GITHUB_REF_NAME=v6.14.3
 *   3) وإلا:                    إصدار package.json
 *
 * يُستدعى في CI قبل `store:check` وقبل تغليف ملفات الإصدار، ويُشتق بنفس معادلة
 * build.gradle و release.yml — فلا يمكن أن ينحرف رقم القائمة عن رقم الحزمة أبداً.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const listingFile = resolve(root, "store-listing.json");

// MAJOR*1e6 + MINOR*1e4 + PATCH — نفس معادلة android/app/build.gradle و CI.
function deriveVersion(raw) {
  const core = String(raw).replace(/^v/, "").split("-")[0];
  if (!/^\d+\.\d+\.\d+$/.test(core)) {
    console.error(`✘ إصدار غير مدعوم '${raw}' — الشكل المطلوب MAJOR.MINOR.PATCH (مثل 6.14.3).`);
    process.exit(1);
  }
  const [major, minor, patch] = core.split(".").map(Number);
  return { name: core, code: major * 1000000 + minor * 10000 + patch };
}

const packageJson = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

let source;
let name;
let code;

if (process.argv[2]) {
  source = "المعاملات";
  name = deriveVersion(process.argv[2]).name;
  code = process.argv[3] !== undefined ? Number(process.argv[3]) : deriveVersion(process.argv[2]).code;
} else if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME) {
  source = `وسم الإصدار ${process.env.GITHUB_REF_NAME}`;
  ({ name, code } = deriveVersion(process.env.GITHUB_REF_NAME));
} else {
  source = "package.json";
  ({ name, code } = deriveVersion(packageJson.version));
}
// Keep the store versionCode equal to the native app versionCode when it is
// defined for the same version (release.yml derives the APK code the same way).
if (!process.argv[2]) {
  try {
    const nativeApp = JSON.parse(readFileSync(resolve(root, "native/app.json"), "utf8")).expo;
    if (nativeApp?.version === name && Number.isInteger(nativeApp?.android?.versionCode)) {
      code = nativeApp.android.versionCode;
      source += " + native/app.json";
    }
  } catch { /* keep the derived code */ }
}

if (!Number.isInteger(code) || code <= 0) {
  console.error(`✘ رقم إصدار غير صالح '${process.argv[3] ?? code}'.`);
  process.exit(1);
}

const listing = JSON.parse(readFileSync(listingFile, "utf8"));
const before = { name: listing.app?.versionName, code: listing.app?.versionCode };

if (!listing.app) listing.app = {};
listing.app.versionName = name;
listing.app.versionCode = code;

const next = `${JSON.stringify(listing, null, 2)}\n`;
const current = readFileSync(listingFile, "utf8");

if (next === current) {
  console.log(`✔ قائمة المتجر متطابقة مع ${source}: ${name} (versionCode ${code})`);
} else {
  writeFileSync(listingFile, next);
  console.log(
    `✔ حُدِّثت قائمة المتجر من ${source}: ` +
      `${before.name ?? "—"} (versionCode ${before.code ?? "—"}) ← ${name} (versionCode ${code})`,
  );
}
