#!/usr/bin/env node
/**
 * 🧹 تقليم الإصدارات القديمة والفاشلة (GitHub Releases)
 *
 * المشكلة التي يحلها: كل وسم إصدار يترك حزمة APK/AAB/IPA + ZIP للمصدر
 * مرفوعة على GitHub، فبعد عشرات الإصدارات صار المستودع مثقلاً بحزم ميتة
 * (ومسودات فاشلة لا تُحذف تلقائياً عند سقوط مهمة من مهام خط الإصدار).
 *
 * السياسة (آمنة ومقصودة):
 *   1. تُحذف **كل المسودات (Drafts)** — لا أحد يراها، وهي أثر بناء فاشل.
 *   2. تُحذف الإصدارات المنشورة الأقدم من آخر `KEEP_LATEST` إصدار
 *      (الافتراضي 8) مع الإبقاء على الوسوم نفسها — التاريخ لا يُعاد كتابته.
 *   3. **لا يُحذف أبداً** الإصدار المطابق لنسخة package.json الحالية.
 *
 * التشغيل: `node scripts/prune-releases.mjs` (أو `--dry-run` للمعاينة).
 * يحتاج `gh` مع مصادقة (يتولّد تلقائياً داخل GitHub Actions).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DRY = process.argv.includes("--dry-run");
const KEEP_LATEST = Number(process.env.KEEP_LATEST ?? 8);
/** مسودات أصغر من ذلك قد تكون قيد البناء الآن — لا تُمس. */
const DRAFT_MIN_AGE_MS = 60 * 60 * 1000;

const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const currentTag = `v${pkg.version}`;

/**
 * بيئة تنفيذ ثابتة: PATH مقيّد بمجلدات النظام القياسية فقط حتى لا يمكن
 * لمسار قابل للكتابة (مثل node_modules/.bin) أن يحل محل أداة gh.
 */
const SAFE_PATH = "/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin:/sbin";
function gh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PATH: SAFE_PATH },
  });
}

let releases = [];
try {
  releases = JSON.parse(
    gh(["release", "list", "--limit", "300", "--json", "tagName,isDraft,publishedAt,createdAt"])
  );
} catch (err) {
  console.error(`[prune] تعذّر قراءة الإصدارات: ${err instanceof Error ? err.message : err}`);
  process.exit(0); // لا نُسقط أي بناء بسبب التقليم
}

const now = Date.now();
const keepTag = new Set([currentTag]);
const deleted = [];
const kept = [];

const published = releases
  .filter((r) => !r.isDraft)
  .sort((a, b) => new Date(b.publishedAt ?? b.createdAt ?? 0).getTime() - new Date(a.publishedAt ?? a.createdAt ?? 0).getTime());

for (const r of published.slice(0, KEEP_LATEST)) keepTag.add(r.tagName);

for (const r of releases) {
  const age = now - new Date(r.publishedAt ?? r.createdAt ?? 0).getTime();
  const isStaleDraft = r.isDraft && age > DRAFT_MIN_AGE_MS;
  const isOldRelease = !r.isDraft && !keepTag.has(r.tagName);
  if (!isStaleDraft && !isOldRelease) {
    kept.push(r.tagName);
    continue;
  }
  if (DRY) {
    console.log(`[prune] (معاينة) سيُحذف ${r.isDraft ? "مسودة" : "إصدار قديم"}: ${r.tagName}`);
    deleted.push(r.tagName);
    continue;
  }
  try {
    gh(["release", "delete", r.tagName, "--yes"]);
    deleted.push(r.tagName);
    console.log(`[prune] 🗑️  ${r.isDraft ? "مسودة" : "إصدار قديم"}: ${r.tagName}`);
  } catch (err) {
    console.warn(`[prune] ⚠️ تعذّر حذف ${r.tagName}: ${err instanceof Error ? err.message : err}`);
  }
}

// أرصفة البناء (artifacts) المعلّقة تستهلك حصة التخزين أيضاً.
try {
  const repo = gh(["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"]).trim();
  const cutoff = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const list = JSON.parse(
    gh(["api", `repos/${repo}/actions/artifacts?per_page=100`, "--jq", `{total_count, artifacts: [.artifacts[] | select(.created_at < "${cutoff}") | {id, name}]}`])
  );
  for (const a of list.artifacts ?? []) {
    if (DRY) {
      console.log(`[prune] (معاينة) أثر قديم: ${a.name} (#${a.id})`);
      continue;
    }
    try {
      gh(["api", "-X", "DELETE", `repos/${repo}/actions/artifacts/${a.id}`]);
      console.log(`[prune] 🗑️  أثر قديم: ${a.name}`);
    } catch {
      /* الأثر قد يكون محذوفاً مسبقاً — لا نُسقط المهمة */
    }
  }
} catch (err) {
  console.warn(`[prune] ⚠️ تخطّي تقليم الآثار: ${err instanceof Error ? err.message : err}`);
}

console.log(
  `[prune] انتهى — حُذف ${deleted.length}، أُبقي ${kept.length} (بينها الإصدار الحالي ${currentTag}).`
);
