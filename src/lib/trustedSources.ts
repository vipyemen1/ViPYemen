/**
 * 🏅 دليل الجهات والمتاجر الموثوقة — ViP Yemen
 *
 * كل جهة هنا **رسمية وتم التحقق منها فعلياً** من صفحتها العامة، وتُعرض في
 * القسم التابع لها فقط. البيانات (هاتف/واتساب/بريد/عنوان) مأخوذة من الصفحة
 * الرسمية نفسها — لا تُضاف أرقام مُخمّنة ولا جهات مجهولة.
 *
 * ⛔ قاعدة منع التكرار:
 *   • لا يتكرر `id` ولا `url` (يفحصه `scripts/check-trusted-sources.mjs`).
 *   • لا تُضاف جهة موجودة مسبقاً في كتالوج المصادر الداخلي
 *     (`src/backend/ingestCatalog.ts`) كسجل جديد — نفس الجهة تبقى سجلاً واحداً.
 *   • التحديث يستلزم تعديل `verifiedAt` و`verifiedFrom` معاً.
 */

export type DirectoryCategory = "jobs" | "real_estate" | "emarket" | "software";

export type TrustedSourceKind =
  | "official_portal"
  | "marketplace"
  | "real_estate"
  | "store"
  | "grants";

export interface TrustedSourceContact {
  /** أرقام واتساب بصيغة دولية رقمية بلا + أو مسافات (967…) */
  whatsapp?: string;
  /** أرقام هاتف بصيغة دولية رقمية */
  phones?: string[];
  email?: string;
  address?: string;
}

export interface TrustedSource {
  id: string;
  name: string;
  /** القسم الذي تُعرض فيه الجهة على المنصة */
  category: DirectoryCategory;
  kind: TrustedSourceKind;
  url: string;
  /** سطر تعريفي قصير يظهر في البطاقة */
  tagline: string;
  /** نبذة أوضح عن الجهة وماذا تقدّم */
  about: string;
  tags: string[];
  contact?: TrustedSourceContact;
  /** تاريخ التحقق (ISO date) — يُحدَّث عند كل تحقق جديد */
  verifiedAt: string;
  /** الصفحة الرسمية التي ظهرت فيها بيانات التواصل (دليل التحقق) */
  verifiedFrom: string;
}

/**
 * الجهات المطلوبة (٦) — كل واحدة في قسمها:
 *   التوظيف: الأمم المتحدة + منح جامعة المنار
 *   العقارات: عقار اليمن
 *   التسويق الإلكتروني: الحراج اليمني + السوق المفتوح + الغرباني باك
 */
export const TRUSTED_SOURCES: TrustedSource[] = [
  {
    id: "un-careers",
    name: "بوابة التوظيف الرسمية للأمم المتحدة",
    category: "jobs",
    kind: "official_portal",
    url: "https://careers.un.org",
    tagline: "الوظائف الرسمية في الأمم المتحدة ووكالاتها",
    about:
      "البوابة الرسمية لمنظمة الأمم المتحدة لنشر الوظائف والبعثات والتدريب في المقرات والوكالات حول العالم، وتشمل فرصاً في اليمن والمنطقة.",
    tags: ["وظائف دولية", "منظمة الأمم المتحدة"],
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://careers.un.org",
  },
  {
    id: "alman-grants",
    name: "منح جامعة المنار",
    category: "jobs",
    kind: "grants",
    url: "https://almangrants.com/",
    tagline: "منح دراسية وجامعية موثوقة",
    about:
      "منصة متخصصة في جمع وإتاحة المنح الدراسية الجامعية والفرص التعليمية، مع تفاصيل التقديم والمواعيد لكل منحة.",
    tags: ["منح دراسية", "تعليم جامعي"],
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://almangrants.com/",
  },
  {
    id: "aqar-al-yemen",
    name: "عقار اليمن",
    category: "real_estate",
    kind: "real_estate",
    url: "https://aqaralyemen.com/",
    tagline: "عقارات للبيع والإيجار في اليمن",
    about:
      "منصة عقارية يمنية تعرض شققاً وأراضي وبيوتاً ومحلات للبيع والإيجار موزّعة على المحافظات، مع تواصل مباشر مع المعلن.",
    tags: ["عقارات", "بيع وإيجار"],
    contact: {
      whatsapp: "967785664460",
      phones: ["967785664460"],
      email: "aqaralyemen1@gmail.com",
    },
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://aqaralyemen.com/",
  },
  {
    id: "alharaj-yemen",
    name: "الحراج اليمني",
    category: "emarket",
    kind: "marketplace",
    url: "https://alharajyemen.com/",
    tagline: "سوق إعلانات مبوبة يمني",
    about:
      "منصة إعلانات يمنية لعرض وشراء السلع والسيارات والأجهزة والخدمات، بنشر مباشر وتواصل بين البائع والمشتري.",
    tags: ["إعلانات مبوبة", "بيع وشراء"],
    contact: { email: "info@alharajyemen.com" },
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://alharajyemen.com/",
  },
  {
    id: "opensooq-yemen",
    name: "السوق المفتوح — فرع اليمن",
    category: "emarket",
    kind: "marketplace",
    url: "https://ye.opensooq.com/",
    tagline: "أكبر سوق إلكتروني مفتوح في اليمن",
    about:
      "نسخة اليمن من السوق المفتوح: إعلانات سيارات وعقارات وأجهزة ووظائف وخدمات، مع بحث متقدم بحسب المحافظة والفئة.",
    tags: ["سوق إلكتروني", "سيارات وعقارات"],
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://ye.opensooq.com/",
  },
  {
    id: "grbani-pack",
    name: "متجر الغرباني باك",
    category: "emarket",
    kind: "store",
    url: "https://grbanipack.com/",
    tagline: "متجر إلكتروني لمواد ومستلزمات التغليف",
    about:
      "متجر يمني متخصص في مستلزمات التغليف والعلب والأكياس ومواد التعبئة للمتاجر والمشاريع الصغيرة، مع طلب عبر واتساب.",
    tags: ["تغليف", "متجر إلكتروني"],
    contact: { whatsapp: "967772911180", phones: ["967772911180"] },
    verifiedAt: "2026-11-10",
    verifiedFrom: "https://grbanipack.com/",
  },
];

/** الجهات الخاصة بقسم معيّن (ترتيب ثابت: الرسمي أولاً ثم المتاجر). */
export function sourcesByCategory(category: string): TrustedSource[] {
  const order: Record<TrustedSourceKind, number> = {
    official_portal: 0,
    grants: 1,
    real_estate: 2,
    marketplace: 3,
    store: 4,
  };
  return TRUSTED_SOURCES.filter((s) => s.category === category).sort(
    (a, b) => order[a.kind] - order[b.kind]
  );
}

/** رابط واتساب جاهز من رقم دولي رقمي. */
export function sourceWhatsAppLink(digits: string): string {
  return `https://wa.me/${digits.replace(/\D/g, "")}`;
}
