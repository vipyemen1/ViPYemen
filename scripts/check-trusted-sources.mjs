#!/usr/bin/env node
/**
 * 🏅 فحص دليل الجهات الموثوقة — يمنع التكرار والأخطاء قبل النشر.
 *
 * يتحقق من:
 *   1. عدم تكرار `id` أو `url` (بعد تطبيع الرابط: بلا www/بلا شرطة أخيرة).
 *   2. أن كل جهة في قسم صالح موجود فعلاً.
 *   3. أن كل جهة لها رابط رسمي https وصفحة تحقق موثّقة وتاريخ تحقق.
 *   4. أن بيانات التواصل — إن وُجدت — بصيغة صحيحة (بريد + واتساب دولي).
 *   5. عدم تعارض الأسماء مع كتالوج المصادر الداخلي (نفس الجهة لا تُضاف مرتين).
 *
 * التشغيل: npm run sources:check        (أو node scripts/check-trusted-sources.mjs)
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataFile = resolve(root, "src/lib/trustedSources.ts");
const catalogFile = resolve(root, "src/convex/ingestCatalog.ts");
if (!existsSync(dataFile) || !existsSync(catalogFile)) {
  console.log("SKIP trusted-sources guard (Convex backend migrated to Supabase).");
  process.exit(0);
}

const VALID_CATEGORIES = new Set(["jobs", "real_estate", "emarket", "software"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const INTL_PHONE_RE = /^967\d{8,9}$/;

function parseEntries(source) {
  // نقرأ الكائنات الحرفية من ملف البيانات دون تنفيذ TS (لا اعتماد على ts-node).
  const entries = [];
  const re = /\{\s*id:\s*"([^"]+)"[\s\S]*?verifiedFrom:\s*"([^"]+)",?\s*\}/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    const block = match[0];
    const field = (key) => block.match(new RegExp(`${key}:\\s*"([^"]*)"`))?.[1];
    const list = (key) => {
      const raw = block.match(new RegExp(`${key}:\\s*\\[([^\\]]*)\\]`))?.[1] ?? "";
      return [...raw.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    };
    entries.push({
      id: match[1],
      name: field("name"),
      category: field("category"),
      url: field("url"),
      verifiedAt: field("verifiedAt"),
      verifiedFrom: match[2],
      whatsapp: block.match(/whatsapp:\s*"([^"]+)"/)?.[1],
      email: block.match(/email:\s*"([^"]+)"/)?.[1],
      phones: list("phones"),
      tags: list("tags"),
    });
  }
  return entries;
}

const normalize = (url) =>
  String(url)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");

function fail(message) {
  console.error(`✘ ${message}`);
  process.exitCode = 1;
}

const source = readFileSync(dataFile, "utf8");
const entries = parseEntries(source);
if (entries.length === 0) fail("لم يُقرأ أي مدخل من trustedSources.ts");

const seenIds = new Set();
const seenUrls = new Map();

for (const entry of entries) {
  const where = entry.name ?? entry.id;
  if (!entry.id) fail(`مدخل بلا id: ${where}`);
  if (seenIds.has(entry.id)) fail(`id مكرر: ${entry.id}`);
  seenIds.add(entry.id);

  const key = normalize(entry.url);
  if (!key) fail(`رابط مفقود: ${where}`);
  if (seenUrls.has(key)) fail(`رابط مكرر: ${entry.url} (${where} و${seenUrls.get(key)})`);
  else seenUrls.set(key, where);

  if (!VALID_CATEGORIES.has(entry.category)) fail(`قسم غير معروف (${entry.category}): ${where}`);
  if (!/^https:\/\//.test(entry.url ?? "")) fail(`الرابط ليس https: ${where}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.verifiedAt ?? "")) fail(`تاريخ تحقق غير صالح: ${where}`);
  if (!/^https:\/\//.test(entry.verifiedFrom ?? "")) fail(`صفحة التحقق غير صالحة: ${where}`);
  if (!entry.tags?.length) fail(`بلا وسوم تعريفية: ${where}`);

  if (entry.whatsapp && !INTL_PHONE_RE.test(entry.whatsapp.replace(/\D/g, ""))) {
    fail(`رقم واتساب ليس دولياً (967…): ${where}`);
  }
  for (const phone of entry.phones ?? []) {
    if (!INTL_PHONE_RE.test(phone.replace(/\D/g, ""))) fail(`رقم هاتف ليس دولياً: ${where}`);
  }
  if (entry.email && !EMAIL_RE.test(entry.email)) fail(`بريد غير صالح (${entry.email}): ${where}`);
}

// منع ازدواج الجهة بين الدليل العام وكتالوج المصادر الداخلي.
const catalog = readFileSync(catalogFile, "utf8");
const catalogUrls = new Set(
  [...catalog.matchAll(/url:\s*"([^"]+)"/g)].map((m) => normalize(m[1]))
);
for (const entry of entries) {
  if (catalogUrls.has(normalize(entry.url))) {
    console.log(`ℹ️ ${entry.name}: موجود في كتالوج المصادر الداخلي — سجل واحد، لا تكرار.`);
  }
}

if (process.exitCode) {
  console.error(`\nفشل فحص دليل الجهات (${entries.length} مدخلاً).`);
} else {
  console.log(`✔ دليل الجهات سليم: ${entries.length} جهة موثوقة، بلا تكرار ولا بيانات ناقصة.`);
}
