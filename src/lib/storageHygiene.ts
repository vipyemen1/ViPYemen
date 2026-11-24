/**
 * نظافة التخزين المحلي — تحمي حدود الخطط المجانية وتمنع تضخّم الكاش.
 *
 * المشكلة: كل استعلام ناجح يُخزَّن في localStorage (نسخة أخيرة معروفة)، وقد
 * تتراكم مئات المفاتيح القديمة/المكررة فتُبطئ الإقلاع وتستهلك حصة المتصفح،
 * وأحياناً تُبقي بيانات محذوفة على الشاشة. هذه الوحدة:
 *   - تحذف لقطات تجاوز عمرها 14 يوماً.
 *   - تحذف المفاتيح ذات الشكل القديم (vip_snap: بلا رقم النسخة).
 *   - تفرض سقفاً كلياً (~2MB) بحذف الأقدم أولاً.
 *   - تزيل الازدواج: مفتاحان بنفس القيمة — يُبقى الأحدث فقط.
 *   - تمسح حزم Service Worker القديمة المخزَّنة في Cache Storage.
 * تعمل في الخلفية بعد الجاهزية (requestIdleCallback) ولا تعطّل أي شيء.
 */
const SNAPSHOT_PREFIX = "vip_snap_v1:";
const LEGACY_PREFIXES = ["vip_snap:", "vip:cache:", "vip_snapshot_"];
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const BUDGET_BYTES = 2 * 1024 * 1024;
const KEEP_SW_CACHES = 1;

type Entry = { key: string; at: number; size: number; raw: string };

function collect(): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(SNAPSHOT_PREFIX)) continue;
    const raw = localStorage.getItem(key) ?? "";
    let at = 0;
    try {
      const parsed = JSON.parse(raw) as { t?: number };
      at = typeof parsed?.t === "number" ? parsed.t : 0;
    } catch {
      at = 0;
    }
    out.push({ key, at, size: raw.length, raw });
  }
  return out.sort((a, b) => b.at - a.at);
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* التخزين معطّل في هذا المتصفح */
  }
}

async function trimCacheStorage() {
  if (typeof caches === "undefined") return;
  try {
    const names = await caches.keys();
    const stale = names.filter((name) => /workbox|precache/i.test(name)).slice(KEEP_SW_CACHES);
    await Promise.all(stale.map((name) => caches.delete(name)));
  } catch {
    /* غير مدعوم */
  }
}

export function runStorageHygiene(): { removed: number; freedBytes: number } {
  const now = Date.now();
  let removed = 0;
  let freed = 0;

  for (const prefix of LEGACY_PREFIXES) {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) doomed.push(key);
    }
    for (const key of doomed) {
      freed += (localStorage.getItem(key) ?? "").length;
      remove(key);
      removed += 1;
    }
  }

  const entries = collect();

  const seen = new Map<string, string>();
  for (const entry of entries) {
    // لقطة غير قابلة للقراءة أو قديمة → تُحذف
    if (!entry.at || now - entry.at > MAX_AGE_MS) {
      remove(entry.key);
      freed += entry.size;
      removed += 1;
      continue;
    }
    const existing = seen.get(entry.raw);
    if (existing) {
      // نفس المحتوى حرفياً: يُبقى الأحدث فقط (entries مرتّبة تنازلياً)
      remove(entry.key);
      freed += entry.size;
      removed += 1;
      continue;
    }
    seen.set(entry.raw, entry.key);
  }

  let total = 0;
  for (const entry of collect()) total += entry.size;
  for (const entry of collect().reverse()) {
    if (total <= BUDGET_BYTES) break;
    remove(entry.key);
    total -= entry.size;
    freed += entry.size;
    removed += 1;
  }

  if (removed > 0) {
    console.info(`[storage] حُرِّر ${(freed / 1024).toFixed(0)} KB من ${removed} مفتاحاً`);
  }
  void trimCacheStorage();
  return { removed, freedBytes: freed };
}

/** يشغّل التنظيف مرة واحدة بعد جاهزية الواجهة، بلا تأخير للإقلاع. */
export function scheduleStorageHygiene() {
  const run = () => {
    try {
      runStorageHygiene();
    } catch {
      /* لا شيء يتعطل بسبب التنظيف */
    }
  };
  if (typeof window === "undefined") return;
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
    .requestIdleCallback;
  if (idle) idle(run, { timeout: 4000 });
  else window.setTimeout(run, 2500);
}
