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
export type StoreId = "googlePlay" | "apkpure" | "appStore";

export type StoreLink = {
  id: StoreId;
  label: string;
  /** اتركه فارغاً حتى يتوفر رابط المتجر — يُتجاوز تلقائياً. */
  url: string;
};

export const STORE_LINKS: StoreLink[] = [
  {
    id: "googlePlay",
    label: "Google Play",
    url: "",
  },
  {
    id: "apkpure",
    label: "APKPure",
    url: "https://apkpure.com/vipyemen/com.vip.yemen/download",
  },
  {
    id: "appStore",
    label: "App Store",
    url: "",
  },
];

/** أول متجر مضبوط فعلياً — هو ما يفتحه زر «التطبيقات». */
export const PRIMARY_STORE: StoreLink =
  STORE_LINKS.find((store) => store.url.trim().length > 0) ?? STORE_LINKS[1];

export const PRIMARY_STORE_URL = PRIMARY_STORE.url;

/** رابط متجر محدد بالاسم (للاستخدام في شاشات أخرى عند الحاجة). */
export function storeUrl(id: StoreId): string {
  return STORE_LINKS.find((store) => store.id === id)?.url.trim() || "";
}
