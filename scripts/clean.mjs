#!/usr/bin/env node
/**
 * تنظيف محلي شامل — يحافظ على الخطط المجانية ويمنع تراكم المخلفات.
 *
 * الاستخدام:  node scripts/clean.mjs [--dry-run] [--all]
 *
 * ما يحذفه (آمن تماماً، كلها تُعاد ولادتها تلقائياً):
 *   - مجلدات الكاش: .turbo .cache .vite node_modules/.vite node_modules/.cache
 *   - مخلفات Expo/React Native: native/.expo native/android/.gradle native/ios/build
 *   - قوالب مؤقتة: tmp/ .tmp/ *.log *.tsbuildinfo
 *   - ملفات نظام/محرر: .DS_Store Thumbs.db
 * مع --all: يحذف أيضاً build/ وe.g.build/ وdist/ (ثم `npm run build` يعيد توليدها).
 *
 * ويبلّغ عن: حجم ما تم تحريره، والملفات المكررة داخل dist (بصمة SHA-256).
 * لا يمس: .git وnode_modules نفسها (عدا مجلدات الكاش داخلها) وأي ملف مصدري.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const ALL = args.has("--all");

const SAFE_DIRS = [
  ".turbo",
  ".cache",
  ".vite",
  "node_modules/.vite",
  "node_modules/.cache",
  "native/.expo",
  "native/.cache",
  "native/android/.gradle",
  "native/ios/build",
  "native/android/app/build",
  "tmp",
  ".tmp",
  "coverage",
];

const FULL_DIRS = ["build", "e.g.build", "dist"];

const SAFE_FILES = [".DS_Store", "Thumbs.db", "desktop.ini"];

let freed = 0;
let removed = 0;

function sizeOf(path) {
  try {
    const stat = statSync(path);
    if (!stat.isDirectory()) return stat.size;
    return readdirSync(path).reduce((sum, name) => sum + sizeOf(join(path, name)), 0);
  } catch {
    return 0;
  }
}

function drop(path) {
  if (!existsSync(path)) return false;
  const bytes = sizeOf(path);
  if (!DRY) rmSync(path, { recursive: true, force: true });
  freed += bytes;
  removed += 1;
  console.log(`${DRY ? "سيُحذف" : "حُذف"}: ${relative(ROOT, path)} (${(bytes / 1024).toFixed(0)} KB)`);
  return true;
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    let stat;
    try {
      stat = statSync(path);
    } catch {
      continue;
    }
    if (stat.isDirectory()) walk(path, out);
    else out.push({ path, size: stat.size });
  }
  return out;
}

function reportDuplicates(dir) {
  const files = walk(dir).filter((file) => file.size > 4096);
  const byHash = new Map();
  for (const file of files) {
    let hash;
    try {
      hash = createHash("sha256").update(readFileSync(file.path)).digest("hex");
    } catch {
      continue;
    }
    byHash.set(hash, [...(byHash.get(hash) ?? []), file]);
  }
  let wasted = 0;
  let groups = 0;
  for (const group of byHash.values()) {
    if (group.length < 2) continue;
    groups += 1;
    wasted += group.slice(1).reduce((sum, file) => sum + file.size, 0);
    console.log(`  تكرار (${group.length}): ${group.map((f) => relative(ROOT, f.path)).join(" | ")}`);
  }
  if (groups === 0) console.log("✔ لا ملفات مكررة في dist");
  else console.log(`⚠ ${groups} مجموعة مكررة — ${(wasted / 1024).toFixed(0)} KB مهدورة`);
  return wasted;
}

console.log(`تنظيف ${ROOT}${DRY ? " (معاينة فقط)" : ""}\n`);

for (const dir of SAFE_DIRS) drop(join(ROOT, dir));
for (const name of SAFE_FILES) {
  for (const file of walk(ROOT)) {
    if (file.path.endsWith(`/${name}`) && !file.path.includes("node_modules/")) drop(file.path);
  }
}
for (const file of walk(ROOT)) {
  if (file.path.includes("node_modules/")) continue;
  if (file.path.endsWith(".log") || file.path.endsWith(".tsbuildinfo")) drop(file.path);
}

if (ALL) for (const dir of FULL_DIRS) drop(join(ROOT, dir));

const distDir = join(ROOT, "dist");
if (existsSync(distDir)) reportDuplicates(distDir);

console.log(
  `\n${DRY ? "سيُحرَّر" : "حُرِّر"}: ${(freed / 1024 / 1024).toFixed(2)} MB في ${removed} عنصراً`
);
