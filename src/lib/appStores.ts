/**
 * 🏬 متاجر التطبيقات — مصدر واحد للحقيقة.
 *
 * تُدار من لوحة التحكم → قسم المطور → «متاجر التطبيقات» وتُحفظ في
 * settings.appStores فوراً، فتستخدمها كل الواجهات العامة تلقائياً:
 * أي متجر تضيفه ويُحفظ رابطه يصبح قابلاً للتوجيه بلا أي تعديل في الكود.
 *
 * القواعد:
 *   • كل رابط يجب أن يكون https من متجر حقيقي (لا مستودعات كود، لا مسارات نسبية).
 *   • المتجر الأساسي (primary) هو أول من يفتحه زر «التطبيقات»، وإلا فأول
 *     متجر مطابق للمنصة.
 *   • عند غياب القائمة نرجع إلى APKPure (النسخة العامة المستقرة).
 */

export type StorePlatform = "android" | "ios" | "both";

export type AppStoreLink = {
  id: string;
  name: string;
  platform: StorePlatform;
  url: string;
  primary?: boolean;
};

export const DEFAULT_APP_STORES: AppStoreLink[] = [
  {
    id: "apkpure",
    name: "APKPure",
    platform: "android",
    url: "https://apkpure.com/vipyemen/com.vip.yemen/download",
    primary: true,
  },
];

const PLATFORMS: StorePlatform[] = ["android", "ios", "both"];

/** رابط تنزيل صالح: https مطلق فقط، وأي شيء آخر يُهمل بدل أن يكسر الواجهة. */
export function isValidStoreUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

export function storeKey(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
      .replace(/^-+|-+$/g, "") || `store-${Date.now().toString(36)}`
  );
}

/** يطبّع أي قيمة محفوظة (JSON أو نص) إلى قائمة نظيفة صالحة. */
export function normalizeAppStores(value: unknown): AppStoreLink[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    try {
      raw = JSON.parse(text);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AppStoreLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const name = String(row.name ?? "").trim();
    const url = String(row.url ?? "").trim();
    if (!name || !isValidStoreUrl(url)) continue;
    const id = String(row.id ?? "").trim() || storeKey(name);
    if (seen.has(id)) continue;
    seen.add(id);
    const platform = PLATFORMS.includes(row.platform as StorePlatform)
      ? (row.platform as StorePlatform)
      : "both";
    out.push({ id, name, platform, url, primary: row.primary === true });
  }
  // أساسي واحد فقط: أول متجر مُعلَّم، وإلا أول متجر.
  const primaryIndex = Math.max(
    0,
    out.findIndex((store) => store.primary)
  );
  return out.map((store, index) => ({ ...store, primary: index === primaryIndex }));
}

/** أول متجر يفتحه زر «التطبيقات» لمنصة معيّنة. */
export function resolveStore(
  stores: AppStoreLink[],
  platform: "android" | "ios"
): AppStoreLink | null {
  if (!stores.length) return null;
  const primary = stores.find((store) => store.primary);
  if (primary && (primary.platform === platform || primary.platform === "both")) {
    return primary;
  }
  return stores.find((store) => store.platform === platform) ?? primary ?? stores[0];
}

/** المتاجر التي يجب أن تظهر لأصحاب منصة معيّنة (بدون المستودع أو الروابط الفارغة). */
export function storesFor(stores: AppStoreLink[], platform: "android" | "ios"): AppStoreLink[] {
  return stores.filter((store) => store.platform === platform || store.platform === "both");
}
