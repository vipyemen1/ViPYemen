#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultFile = resolve(__dirname, "..", "store-listing.json");
// لا تقبل أي مسار من الخارج (يمنع هروب مسار /../ من جذر المشروع).
// التطبيق/سير النشر يقرأ القائمة فقط من جذر المشروع.

// مسار آمن مطلَق داخل جذر المشروع فقط — لا يُسمح بانكماش مسار /../.
const projectRoot = resolve(__dirname, "..");
const fileResolved = resolve(
  projectRoot,
  process.argv[2] !== undefined ? process.argv[2] : defaultFile
);
// التحقق بالمسار النسبي لا بمجرد البادئة: "/root-evil" لا يبدأ بـ "/root/"
// لكن resolve() قد يقبل ".." وروابط رمزية؛ relative() يمنع الخروج عن الجذر.
const relToRoot = relative(projectRoot, fileResolved);
if (relToRoot.startsWith("..") || isAbsolute(relToRoot)) {
  console.error("✘ مسار القائمة خارج جذر المشروع ليس مسموحاً.");
  process.exit(1);
}

const listing = JSON.parse(readFileSync(fileResolved, "utf8"));

const chars = (s) => [...String(s ?? "")].length;
const bytes = (s) => Buffer.byteLength(String(s ?? ""), "utf8");

const checks = [
  ["googlePlay.title", chars(listing.googlePlay?.title), 30, "Google Play: عنوان التطبيق 30 حرفاً كحد أقصى"],
  ["googlePlay.shortDescription", chars(listing.googlePlay?.shortDescription), 80, "Google Play: الوصف القصير 80 حرفاً"],
  ["googlePlay.fullDescription", chars(listing.googlePlay?.fullDescription), 4000, "Google Play: الوصف الكامل 4000 حرف"],
  ["appStore.name", chars(listing.appStore?.name), 30, "App Store: الاسم 30 حرفاً"],
  ["appStore.subtitle", chars(listing.appStore?.subtitle), 30, "App Store: العنوان الفرعي 30 حرفاً"],
  ["appStore.description", chars(listing.appStore?.description), 4000, "App Store: الوصف 4000 حرف"],
  ["appStore.keywords (bytes)", bytes(listing.appStore?.keywords), 100, "App Store: الكلمات المفتاحية 100 بايت (بايت لا حرف)"],
];

let failed = 0;
for (const [label, value, limit, hint] of checks) {
  const ok = Number.isFinite(value) && value > 0 && value <= limit;
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${label}: ${value}/${limit} — ${hint}`);
}

const required = [
  ["app.packageId", listing.app?.packageId],
  ["app.versionName", listing.app?.versionName],
  ["app.versionCode", listing.app?.versionCode],
  ["googlePlay.privacyPolicyUrl", listing.googlePlay?.privacyPolicyUrl],
  ["appStore.privacyPolicyUrl", listing.appStore?.privacyPolicyUrl],
  ["appStore.supportUrl", listing.appStore?.supportUrl],
];
for (const [label, value] of required) {
  const ok = value !== undefined && value !== null && String(value).trim() !== "";
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${label}: ${ok ? String(value) : "مفقود"}`);
}

if (!/^https:\/\//.test(listing.googlePlay?.privacyPolicyUrl ?? "")) {
  failed++;
  console.log("✘ سياسة الخصوصية يجب أن تكون رابطاً https عاماً (شرط المتجرين)");
}

// اتساق رقم الإصدار: القائمة المنشورة يجب أن تحمل إصدار الحزمة الفعلي.
// تُشتق من وسم الإصدار في CI وإلا من package.json — بنفس معادلة build.gradle،
// وهو ما يمنع تكرار انحراف versionCode داخل ملفات الإصدار المنشورة.
const pkg = JSON.parse(readFileSync(resolve(__dirname, "..", "package.json"), "utf8"));
const rawRef = process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : pkg.version;
const expectedName = String(rawRef ?? "").replace(/^v/, "").split("-")[0];
const versionParts = expectedName.split(".");
const expectedCode =
  versionParts.length === 3 && versionParts.every((p) => /^\d+$/.test(p))
    ? Number(versionParts[0]) * 1000000 + Number(versionParts[1]) * 10000 + Number(versionParts[2])
    : null;
const nameMatches = listing.app?.versionName === expectedName;
const codeMatches = expectedCode !== null && listing.app?.versionCode === expectedCode;
console.log(
  `${nameMatches && codeMatches ? "✔" : "✘"} app.versionName / app.versionCode: ` +
    `${listing.app?.versionName} / ${listing.app?.versionCode} — المتوقع ${expectedName} / ${expectedCode ?? "—"}`,
);
if (!nameMatches || !codeMatches) {
  failed++;
  console.log("  ↳ رقم الإصدار منحرف عن الحزمة — نفّذ: npm run store:sync");
}

if (failed) {
  console.error(`\nفشل فحص قائمة المتجر: ${failed} مشكلة.`);
  process.exit(1);
}
console.log("\n✔ قائمة المتجر مطابقة لحدود Google Play وApp Store.");
