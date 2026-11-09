/**
 * 🗂️ كتالوج مصادر «ViP Yemen» — كل المنصات والصفحات والمتاجر المعتمدة.
 *
 * كل مدخل يُصنَّف بواحد من ثلاثة أنماط تشغيل:
 *   • `auto`   — سحب آلي الآن (robots.txt يسمح + بيانات منظّمة/HTML سيرفري).
 *   • `api`    — جاهز للعمل تلقائياً بمجرد إضافة مفتاح API إلى أسرار المستودع
 *                وربط رابط الصفحة من لوحة التحكم (لا كود ولا نشر مطلوب).
 *   • `manual` — لا واجهة قراءة مشروعة/متاحة (تطبيق متجر، محتوى JS، موقع
 *                متوقف، أو صفحة تحظر الاستخراج) → يُغطّى بمسار «أضف عرضك»
 *                اليدوي، ويبقى مُسجّلاً بشفافية في اللوحة مع سبب الاستثناء.
 *
 * ⛔ لا يُضاف محتوى فيسبوك/إنستغرام/واتساب إلا عبر API رسمي + مفتاح صريح،
 * حمايةً لحسابات المنصة من الحظر (القسم ٥.٥ + القسم ١١).
 *
 * 🔐 أسماء المصادر وروابطها تبقى في الطبقة الداخلية فقط (لوحة التحكم/أرشيف
 * تيليجرام) ولا تظهر في أي واجهة عامة.
 */

export type SourceMode = "auto" | "api" | "manual";

export type CatalogEntry = {
  /** مفتاح ثابت للتعريف داخل الكتالوج (لا يتغيّر). */
  key: string;
  name: string;
  kind: "platform" | "page" | "store" | "company" | "whatsapp" | "facebook" | "telegram" | "other";
  category: "jobs" | "real_estate" | "emarket";
  url: string;
  mode: SourceMode;
  /** معرّف الـ Adapter (للنمط auto). */
  adapter?: string;
  /** اسم متغيّر البيئة المطلوب (للنمط api) — يُقرأ من أسرار المستودع. */
  secretEnvVar?: string;
  /** سبب الاستثناء أو انتظار المفتاح — يظهر في اللوحة فقط. */
  reason?: string;
  notes?: string;
};

/** متغيّر البيئة الذي يحمل خريطة توكنات صفحات فيسبوك (JSON: page → token). */
export const FACEBOOK_TOKENS_ENV = "FACEBOOK_PAGE_TOKENS";
/** توكن احتياطي واحد لكل الصفحات (عند إدارة صفحة واحدة أو توكن System User). */
export const FACEBOOK_FALLBACK_ENV = "FACEBOOK_GRAPH_TOKEN";

const FB_API_REASON =
  "⚠️ لا سحب آلي للمحتوى: فيسبوك يحظر الاستخراج بلا Graph API رسمي. أضف مفتاح الصفحة إلى أسرار المستودع وسيعمل تلقائياً.";

function fb(
  key: string,
  name: string,
  url: string,
  category: "emarket" | "real_estate"
): CatalogEntry {
  return {
    key,
    name,
    kind: "facebook",
    category,
    url,
    mode: "api",
    adapter: "facebook_page",
    secretEnvVar: FACEBOOK_TOKENS_ENV,
    reason: FB_API_REASON,
    notes: "يتطلّب Graph API رسمي + موافقة صاحب الصفحة (منع الحظر).",
  };
}

/**
 * الكتالوج الكامل (٣١ مصدراً) — مطابق لقائمة الإدارة المعتمدة ٥.١/٥.٢/٥.٣.
 * لا تُحذف أي جهة من هنا؛ تغيير الحالة يتم من لوحة التحكم بلا فقدان السجل.
 */
export const CATALOG: CatalogEntry[] = [
  // ── ٥.١ قسم التوظيف ────────────────────────────────────────────────
  {
    key: "yemenhr",
    name: "Yemen HR — منصة التوظيف",
    kind: "platform",
    category: "jobs",
    url: "https://yemenhr.com/",
    mode: "auto",
    adapter: "yemenhr",
    notes: "HTML مُخدَّم من السيرفر + robots يسمح.",
  },
  {
    key: "alyemen",
    name: "باب اليمن — وظائف ومنح",
    kind: "platform",
    category: "jobs",
    url: "https://al-yemen.com/",
    mode: "auto",
    adapter: "alyemen",
    notes: "JSON-LD JobPosting + robots يسمح.",
  },
  {
    key: "yemenhrportal",
    name: "YemenHRPortal",
    kind: "platform",
    category: "jobs",
    url: "https://yemenhrportal.com/",
    mode: "manual",
    reason: "آخر محتوى منشور 2022 — المصدر متوقف.",
  },
  {
    key: "cpfyemen",
    name: "منصة فرص — Chances",
    kind: "platform",
    category: "jobs",
    url: "https://www.cpfyemen.com/",
    mode: "manual",
    reason: "المحتوى يُبنى في المتصفح (Angular) — لا بيانات منظّمة متاحة.",
  },
  {
    key: "nitaqat",
    name: "نطاقات — Nitaqat",
    kind: "platform",
    category: "jobs",
    url: "https://linktr.ee/nitaqatplatform",
    mode: "manual",
    reason: "صفحة تجميع روابط (Linktree) تُحيل لمنصات أخرى — لا إعلانات قابلة للسحب.",
  },

  // ── ٥.٢ قسم التسويق الإلكتروني ─────────────────────────────────────
  {
    key: "hrajye",
    name: "حراج اليمن",
    kind: "platform",
    category: "emarket",
    url: "https://hrajye.com/",
    mode: "manual",
    reason: "المحتوى يُبنى في المتصفح عبر /api/ المحجوب في robots.txt.",
  },
  {
    key: "alharajyemen",
    name: "الحراج اليمني",
    kind: "platform",
    category: "emarket",
    url: "https://alharajyemen.com/",
    mode: "manual",
    reason: "robots يشترط إشارات محتوى تمنع الاستخراج الآلي.",
  },
  {
    key: "saber-app",
    name: "Saber (سابر)",
    kind: "store",
    category: "emarket",
    url: "https://play.google.com/store/apps/details?id=com.elevenstars.saber",
    mode: "manual",
    reason: "تطبيق متجر — لا صفحة إعلانات قابلة للقراءة.",
  },
  {
    key: "kulshe-app",
    name: "سوق الكل اليمن",
    kind: "store",
    category: "emarket",
    url: "https://play.google.com/store/apps/details?id=com.web_annonces.all_souq.com.Yemen.kulshe.Classifieds",
    mode: "manual",
    reason: "تطبيق متجر — لا صفحة إعلانات قابلة للقراءة.",
  },
  {
    key: "opensooq",
    name: "السوق المفتوح اليمن",
    kind: "platform",
    category: "emarket",
    url: "https://ye.opensooq.com/",
    mode: "manual",
    reason: "robots.txt يحجب المسارات المطلوبة ويشترط اتفاقية استخدام.",
  },
  fb("fb-souqaplus", "سوق بلاس", "https://www.facebook.com/souqaplus", "emarket"),
  fb("fb-electronica", "عالم إلكترونيكا", "https://www.facebook.com/profile.php?id=61557940943621", "emarket"),
  fb("fb-siliconvalley", "فالي للكمبيوترات", "https://www.facebook.com/SiliconValley.ye", "emarket"),
  fb("fb-sadeem", "سديم للإلكترونيات", "https://www.facebook.com/profile.php?id=61573063487208", "emarket"),
  fb("fb-perfume", "حديقة العطور", "https://www.facebook.com/perfumegardeen", "emarket"),
  fb("fb-ndeelk", "متجر ننديلك", "https://www.facebook.com/NDEELK", "emarket"),
  fb("fb-alazab", "العزب للتجارة", "https://www.facebook.com/alazab.trading", "emarket"),
  fb(
    "fb-shihab",
    "متجر الشهاب",
    "https://www.facebook.com/61580645295497/posts/122149111497021509/",
    "emarket"
  ),

  // ── ٥.٣ قسم التسويق العقاري ────────────────────────────────────────
  {
    key: "sakank",
    name: "سكنك — عقارات",
    kind: "platform",
    category: "real_estate",
    url: "https://sakank.com/",
    mode: "auto",
    adapter: "sakank",
    notes: "sitemap + JSON-LD RealEstateListing.",
  },
  {
    key: "alaqarya",
    name: "العقارية.كوم — عروض",
    kind: "platform",
    category: "real_estate",
    url: "https://ye.alaqarya.com/ar/offers",
    mode: "auto",
    adapter: "alaqarya",
    notes: "صفحات عروض مُخدَّمة من السيرفر + robots يسمح.",
  },
  {
    key: "aqaralyemen",
    name: "عقار اليمن",
    kind: "platform",
    category: "real_estate",
    url: "https://aqaralyemen.com/",
    mode: "manual",
    reason: "لا بيانات منظّمة (JSON-LD) ولا بنية قائمة موثوقة في صفحات الإعلانات.",
  },
  {
    key: "sanaaonline",
    name: "صنعاء اونلاين",
    kind: "platform",
    category: "real_estate",
    url: "https://www.sanaaonline.net/",
    mode: "manual",
    reason: "لا بيانات منظّمة للعقارات في الصفحات العامة.",
  },
  {
    key: "dalalkom-app",
    name: "دلالكم",
    kind: "store",
    category: "real_estate",
    url: "https://play.google.com/store/apps/details?id=com.deepdev.dalalkom",
    mode: "manual",
    reason: "تطبيق متجر — لا صفحة إعلانات قابلة للقراءة.",
  },
  {
    key: "mazyemen",
    name: "ماز العقارية",
    kind: "platform",
    category: "real_estate",
    url: "https://mazyemen.com/",
    mode: "manual",
    reason: "موقع تعريفي بلا قائمة إعلانات قابلة للسحب.",
  },
  {
    key: "yemnzil-app",
    name: "Yemnzil",
    kind: "store",
    category: "real_estate",
    url: "https://apps.apple.com/us/app/yemnzil/id6749266973",
    mode: "manual",
    reason: "تطبيق متجر — لا صفحة إعلانات قابلة للقراءة.",
  },
  fb(
    "fb-re1",
    "صفحة عقارية (١)",
    "https://www.facebook.com/profile.php?id=100063899295850",
    "real_estate"
  ),
  fb(
    "fb-alkayan",
    "مجموعة الكيان العقارية",
    "https://www.facebook.com/profile.php?id=100063919625949",
    "real_estate"
  ),
  fb("fb-united", "مؤسسة المتحدة العقارية", "https://www.facebook.com/UnitedAqaria", "real_estate"),
  fb("fb-mhmd", "صفحة عقارية (٢)", "https://www.facebook.com/mhmd.ltf.213905", "real_estate"),
  fb("fb-ibbs", "عقارات محافظة إب", "https://www.facebook.com/share/g/1EwMUiokNA/", "real_estate"),
];

/** عدد المصادر في الكتالوج (يُعرض في اللوحة للتحقق السريع). */
export const CATALOG_SIZE = CATALOG.length;

/** مطابقة مدخل الكتالوج بالمضيف والمسار (بلا حساسية للـ www/الشرطة الأخيرة). */
export function catalogKeyFor(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const path = u.pathname.replace(/\/+$/, "").toLowerCase();
  const entry = CATALOG.find((c) => {
    try {
      const cu = new URL(c.url);
      return (
        cu.hostname.replace(/^www\./, "").toLowerCase() === host &&
        cu.pathname.replace(/\/+$/, "").toLowerCase() === path
      );
    } catch {
      return false;
    }
  });
  return entry?.key;
}
