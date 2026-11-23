/**
 * روابط متاجر التطبيقات — مصدر واحد.
 *
 * زر «التطبيقات» في التذييل يفتح **أول رابط غير فارغ** في القائمة، بالترتيب.
 * لذلك عند نشر التطبيق على متجر جديد يكفي لصق رابطه هنا (أو في الرابط
 * الافتراضي للمتجر) ويعمل الزر تلقائياً ويوجّه العملاء إليه — دون أي تعديل آخر
 * في الواجهة، ودون أي رابط لمستودع المشروع.
 *
 * الترتيب الحالي: Google Play ← APKPure ← App Store.
 * (APKPure مضبوط مسبقاً؛ املأ رابط Play أو App Store عند توفره ليتقدّم تلقائياً.)
 */
import { RENDER_SITE_URL, SITE_URL } from "@/theme";

export type StoreId = string;

export type StorePlatform = "android" | "ios" | "both";

export type StoreLink = {
  id: StoreId;
  label: string;
  /** اتركه فارغاً حتى يتوفر رابط المتجر — يُتجاوز تلقائياً. */
  url: string;
  platform: StorePlatform;
  primary?: boolean;
};

export const STORE_LINKS: StoreLink[] = [
  {
    id: "googlePlay",
    label: "Google Play",
    url: "",
    platform: "android",
  },
  {
    id: "apkpure",
    label: "APKPure",
    url: "https://apkpure.com/vipyemen/com.vip.yemen/download",
    platform: "android",
    primary: true,
  },
  {
    id: "appStore",
    label: "App Store",
    url: "",
    platform: "ios",
  },
];

/** أول متجر مضبوط فعلياً — هو ما يفتحه زر «التطبيقات». */
export const PRIMARY_STORE: StoreLink =
  STORE_LINKS.find((store) => store.url.trim().length > 0) ?? STORE_LINKS[1];

export const PRIMARY_STORE_URL = PRIMARY_STORE.url;

/** أول متجر مضبوط في قائمة ما (المُعلَّم أساسي أولاً) — يُستخدم بعد القراءة الحيّة. */
export function primaryStoreUrl(stores: StoreLink[]): string {
  const filled = stores.filter((store) => store.url.trim().length > 0);
  const primary = filled.find((store) => store.primary);
  return primary?.url ?? filled[0]?.url ?? PRIMARY_STORE_URL;
}

/** رابط متجر محدد بالاسم (للاستخدام في شاشات أخرى عند الحاجة). */
export function storeUrl(id: StoreId): string {
  return STORE_LINKS.find((store) => store.id === id)?.url.trim() || "";
}

const STORES_ENDPOINT = "/api/public-settings";

function normalizeRemote(rows: unknown): StoreLink[] {
  if (!Array.isArray(rows)) return [];
  const out: StoreLink[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const name = String(item.name ?? "").trim();
    const url = String(item.url ?? "").trim();
    if (!name || !/^https:\/\/\S+\.\S+/.test(url)) continue;
    const platform = String(item.platform ?? "both");
    if (platform !== "android" && platform !== "ios" && platform !== "both") continue;
    out.push({
      id: (String(item.id ?? name).trim() || name) as StoreId,
      label: name,
      url,
      platform,
      primary: item.primary === true,
    });
  }
  return out;
}

/**
 * يقرأ قائمة المتاجر المحفوظة من لوحة التحكم (جدول settings في Supabase عبر
 * /api/public-settings) حتى يتغيّر زر «التطبيقات» في التطبيق بلا بناء جديد.
 * عند أي فشل أو تكوين ناقص تعود القائمة الثابتة أعلاه — لا تظهر أخطاء أبداً.
 */
export async function loadRemoteStores(timeoutMs = 6000): Promise<StoreLink[]> {
  const bases = [SITE_URL, RENDER_SITE_URL].filter(Boolean);
  for (const base of bases) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${base}${STORES_ENDPOINT}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const data = await response.json();
      const stores = normalizeRemote(data?.settings?.appStores);
      if (stores.length) return stores;
    } catch {
      /* جرّب القاعدة التالية */
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}
