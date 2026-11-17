export type FieldType = "text" | "textarea" | "select";

export type FieldDef = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
};

export type NativeType = {
  value: string;
  label: string;
  titleLabel: string;
  titlePlaceholder: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  fields: FieldDef[];
  showPhoneOnCard: boolean;
  marketCompliance?: boolean;
};

export type NativeCategory = {
  key: "jobs" | "real_estate" | "emarket" | "software";
  label: string;
  short: string;
  hero: string;
  description: string;
  icon: "briefcase" | "home" | "shopping-bag" | "code";
  types: NativeType[];
};

const JOB_PROFESSIONS = [
  "مهندس",
  "محاسب",
  "معلم",
  "ممرض / طبيب",
  "مبرمج / مطور",
  "مصمم جرافيك / مونتاج",
  "مسوق إلكتروني",
  "سكرتير / إداري",
  "عامل",
  "سائق",
  "أخرى",
];

const PROPERTY_TYPES = ["أرض", "منزل", "عمارة", "فيلا", "شقة", "محل تجاري", "مزرعة", "أخرى"];
const PRODUCT_TYPES = ["جهاز إلكتروني", "جوال / تابلت", "حاسوب / لابتوب", "سيارة", "آلة / معدات", "سلعة", "أخرى"];

export const CATEGORIES: NativeCategory[] = [
  {
    key: "jobs",
    label: "التوظيف",
    short: "توظيف",
    hero: "فرص عمل موثوقة وكوادر مؤهلة",
    description: "باحثون عن عمل وأصحاب منشآت — كل إعلان يمر بالتحقق قبل الظهور.",
    icon: "briefcase",
    types: [
      {
        value: "seeker",
        label: "أبحث عن عمل",
        titleLabel: "المسمى الوظيفي المطلوب",
        titlePlaceholder: "مثال: مهندس مدني / محاسب / مصمم جرافيك",
        descriptionLabel: "ملخص عنك وخبراتك",
        descriptionPlaceholder: "اكتب نبذة عن خبراتك ومهاراتك وسبب بحثك عن العمل",
        showPhoneOnCard: false,
        fields: [
          { name: "profession", label: "المهنة / التخصص", type: "select", required: true, options: JOB_PROFESSIONS },
          { name: "experience", label: "سنوات الخبرة", type: "text", required: true, placeholder: "مثال: 3 سنوات" },
          { name: "workType", label: "نوع الدوام المطلوب", type: "select", required: true, options: ["دوام كامل", "دوام جزئي", "عن بُعد", "مؤقت / موسمي"] },
          { name: "contactMethod", label: "طريقة التواصل المفضلة", type: "select", required: true, options: ["هاتف", "واتساب", "بريد إلكتروني"] },
          { name: "expectedSalary", label: "الراتب المتوقع", type: "text", required: true, placeholder: "مثال: 150,000 ريال" },
          { name: "availability", label: "حالة التوفر", type: "select", required: true, options: ["متاح فوراً", "يعمل حالياً", "غير متاح"] },
          { name: "qualifications", label: "المؤهلات والشهادات", type: "textarea", placeholder: "المؤهلات والدورات" },
          { name: "skills", label: "المهارات", type: "text", placeholder: "مفصولة بفواصل" },
          { name: "cvUrl", label: "رابط السيرة الذاتية", type: "text", placeholder: "https://…" },
          { name: "portfolioUrl", label: "رابط معرض الأعمال", type: "text", placeholder: "https://…" },
        ],
      },
      {
        value: "employer",
        label: "أعلن عن وظيفة",
        titleLabel: "المسمى الوظيفي المطلوب",
        titlePlaceholder: "مثال: مدير مبيعات",
        descriptionLabel: "وصف الوظيفة والمهام",
        descriptionPlaceholder: "اكتب وصف المهام والمسؤوليات والشروط",
        showPhoneOnCard: false,
        fields: [
          { name: "company", label: "اسم المنشأة / الشركة", type: "text", required: true, placeholder: "اسم المنشأة" },
          { name: "profession", label: "المهنة المطلوبة", type: "select", required: true, options: JOB_PROFESSIONS },
          { name: "workType", label: "نوع العمل", type: "select", required: true, options: ["دوام كامل", "دوام جزئي", "عن بُعد", "مؤقت / موسمي"] },
          { name: "experience", label: "الخبرة المطلوبة", type: "text", required: true, placeholder: "مثال: سنتان" },
          { name: "contactMethod", label: "طريقة التواصل", type: "select", required: true, options: ["هاتف", "واتساب", "بريد إلكتروني"] },
          { name: "requirements", label: "الشروط والمتطلبات", type: "textarea", required: true, placeholder: "المؤهلات والخبرة والمهارات" },
          { name: "salary", label: "الراتب", type: "text", required: true, placeholder: "مثال: 200,000 ريال" },
          { name: "about", label: "نبذة عن الشركة", type: "textarea", placeholder: "مجال الشركة ونشاطها" },
          { name: "website", label: "الموقع الإلكتروني", type: "text", placeholder: "https://…" },
          { name: "employees", label: "عدد الموظفين", type: "select", options: ["1–10", "11–50", "51–200", "201–500", "أكثر من 500"] },
        ],
      },
    ],
  },
  {
    key: "real_estate",
    label: "التسويق العقاري",
    short: "عقارات",
    hero: "عقارات موثوقة وبائعون ومشترون حقيقيون",
    description: "أراضٍ ومنازل وشقق ومحلات — بيع وإيجار مع مراجعة إدارية.",
    icon: "home",
    types: [
      {
        value: "owner",
        label: "أعرض عقاراً",
        titleLabel: "عنوان العقار",
        titlePlaceholder: "مثال: أرض في حدة — مساحة 200 متر",
        descriptionLabel: "تفاصيل العقار",
        descriptionPlaceholder: "الموقع والواجهة والخدمات وسبب البيع",
        showPhoneOnCard: true,
        fields: [
          { name: "propertyType", label: "نوع العقار", type: "select", required: true, options: PROPERTY_TYPES },
          { name: "area", label: "المساحة (متر مربع)", type: "text", placeholder: "مثال: 250" },
          { name: "district", label: "الحي / المديرية", type: "text", required: true, placeholder: "مثال: حدة — صنعاء" },
          { name: "purpose", label: "الغرض", type: "select", options: ["بيع", "إيجار", "تقسيط", "بيع أو إيجار"] },
          { name: "rooms", label: "عدد الغرف", type: "text", placeholder: "مثال: 4" },
          { name: "floors", label: "عدد الطوابق", type: "text", placeholder: "مثال: 2" },
          { name: "documents", label: "المستندات المتوفرة", type: "textarea", placeholder: "صك ملكية، عقد مسجل، فاتورة كهرباء…" },
        ],
      },
      {
        value: "buyer",
        label: "أبحث عن عقار",
        titleLabel: "نوع العقار المطلوب",
        titlePlaceholder: "مثال: فيلا في حدة بمساحة 300 متر",
        descriptionLabel: "طلبك بالتفصيل",
        descriptionPlaceholder: "الموقع المفضل والمساحة والمواصفات والميزانية",
        showPhoneOnCard: false,
        fields: [
          { name: "propertyType", label: "نوع العقار المطلوب", type: "select", required: true, options: PROPERTY_TYPES },
          { name: "district", label: "الحي / المديرية المفضلة", type: "text", required: true, placeholder: "مثال: حدة أو الحصبة — صنعاء" },
          { name: "purpose", label: "الغرض", type: "select", options: ["شراء", "إيجار", "شراء أو إيجار"] },
        ],
      },
    ],
  },
  {
    key: "emarket",
    label: "التسويق الإلكتروني",
    short: "سوق",
    hero: "اعرض منتجك أو ابحث عن طلبك",
    description: "أجهزة وسيارات وسلع ومعدات — أسعار صريحة وتواصل مباشر.",
    icon: "shopping-bag",
    types: [
      {
        value: "seller",
        label: "أعرض منتجاً للبيع",
        titleLabel: "اسم المنتج / السلعة",
        titlePlaceholder: "مثال: جوال آيفون 13 — 128GB",
        descriptionLabel: "المواصفات والتفاصيل",
        descriptionPlaceholder: "الحالة والمواصفات والملحقات وسبب البيع",
        showPhoneOnCard: true,
        marketCompliance: true,
        fields: [
          { name: "productType", label: "نوع المنتج", type: "select", required: true, options: PRODUCT_TYPES },
          { name: "brand", label: "الماركة / الموديل", type: "text", placeholder: "مثال: سامسونج Galaxy S23" },
          { name: "condition", label: "الحالة", type: "select", required: true, options: ["جديد", "مستعمل — بحالة ممتازة", "مستعمل — جيد", "مستعمل — مقبول"] },
          { name: "warranty", label: "الضمان", type: "select", required: true, options: ["ضمان رسمي", "ضمان المتجر", "بدون ضمان"] },
          { name: "delivery", label: "التوصيل / التسليم", type: "select", required: true, options: ["تسليم يد بيد", "توصيل داخل المدينة", "شحن إلى المحافظات", "استلام من الموقع"] },
          { name: "returnPolicy", label: "سياسة الإرجاع", type: "select", required: true, options: ["إرجاع خلال 3 أيام", "إرجاع خلال 7 أيام", "لا يوجد إرجاع"] },
          { name: "sellerType", label: "صفة البائع", type: "select", required: true, options: ["فرد", "متجر", "شركة"] },
        ],
      },
      {
        value: "buyer",
        label: "أبحث عن منتج",
        titleLabel: "المنتج المطلوب",
        titlePlaceholder: "مثال: لابتوب للمونتاج بميزانية 400,000",
        descriptionLabel: "طلبك بالتفصيل",
        descriptionPlaceholder: "المواصفات والميزانية ومكان التسليم",
        showPhoneOnCard: false,
        fields: [
          { name: "productType", label: "نوع المنتج المطلوب", type: "select", required: true, options: PRODUCT_TYPES },
          { name: "brand", label: "الماركة / الموديل المفضل", type: "text", placeholder: "اختياري" },
        ],
      },
    ],
  },
  {
    key: "software",
    label: "البرمجيات وتطوير التطبيقات",
    short: "برمجيات",
    hero: "مواقع وتطبيقات وأنظمة برمجية بمعايير عالمية",
    description: "اطلب مشروعك: مواقع، تطبيقات Android وiOS، لوحات تحكم وأنظمة متكاملة.",
    icon: "code",
    types: [
      {
        value: "client",
        label: "أطلب خدمة برمجية",
        titleLabel: "نوع المشروع",
        titlePlaceholder: "مثال: متجر إلكتروني متكامل",
        descriptionLabel: "وصف المشروع والمتطلبات",
        descriptionPlaceholder: "الأقسام والمستخدمون والميزات المطلوبة والفترة الزمنية",
        showPhoneOnCard: false,
        fields: [
          { name: "projectType", label: "نوع الخدمة", type: "select", required: true, options: ["موقع ويب", "تطبيق أندرويد", "تطبيق iOS", "تطبيق Android + iOS", "لوحة تحكم", "نظام متكامل", "تصميم واجهات UI/UX", "تسويق إلكتروني و SEO", "صيانة وتطوير", "أخرى"] },
          { name: "budget", label: "الميزانية التقديرية", type: "text", placeholder: "مثال: 500,000 ريال" },
          { name: "deadline", label: "الفترة الزمنية المتوقعة", type: "text", placeholder: "مثال: شهران" },
          { name: "references", label: "مراجع / نماذج مشابهة", type: "textarea", placeholder: "روابط لمواقع أو تطبيقات" },
        ],
      },
    ],
  },
];

export function getCategory(key?: string): NativeCategory {
  return CATEGORIES.find((c) => c.key === key) || CATEGORIES[0];
}

export function getType(category: NativeCategory, value?: string): NativeType {
  return category.types.find((t) => t.value === value) || category.types[0];
}

export function categoryLabel(key?: string): string {
  return CATEGORIES.find((c) => c.key === key)?.label || "المنصة";
}
