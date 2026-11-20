import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const CATEGORIES = [
  "jobs",
  "real_estate",
  "emarket",
  "software",
] as const;

export const STATUSES = [
  "pending",
  "published",
  "rejected",
  "sold",
  "archived",
] as const;

export default defineSchema({
  users: defineTable({
    email: v.string(),
    name: v.string(),
    passwordSalt: v.string(),
    passwordHash: v.string(),
    role: v.string(),
    mustChangePassword: v.boolean(),
    lastLoginAt: v.optional(v.number()),
    /** 🔐 TOTP — السر يبقى خادمياً، ولا يُرسل للعميل بعد التفعيل. */
    twoFactorSecret: v.optional(v.string()),
    twoFactorEnabled: v.optional(v.boolean()),
    /** رموز استرداد مجزّأة — تُستهلك مرة واحدة عند فقدان تطبيق المصادقة. */
    twoFactorRecoveryHashes: v.optional(v.array(v.string())),
    createdAt: v.number(),
  }).index("by_email", ["email"]),

  /** جلسة تحدي مؤقتة بعد كلمة المرور الصحيحة وقبل رمز 2FA. */
  twoFactorChallenges: defineTable({
    tokenHash: v.string(),
    userId: v.id("users"),
    email: v.string(),
    expiresAt: v.number(),
    used: v.boolean(),
    attempts: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_token", ["tokenHash"]),

  loginAttempts: defineTable({
    email: v.string(),
    count: v.number(),
    lockedUntil: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_email", ["email"]),

  sessions: defineTable({
    tokenHash: v.string(),
    userId: v.id("users"),
    expiresAt: v.number(),
    createdAt: v.number(),
  }).index("by_token", ["tokenHash"]),

  passwordResets: defineTable({
    email: v.string(),
    codeHash: v.string(),
    expiresAt: v.number(),
    used: v.boolean(),
  }).index("by_email", ["email"]),

  phoneOtps: defineTable({
    phone: v.string(),
    codeHash: v.string(),
    expiresAt: v.number(),
    used: v.boolean(),
    createdAt: v.number(),
  }).index("by_phone", ["phone"]),

  /**
   * 🗂️ فهرس الملفات الفريد — SHA-256 يمنع تخزين نفس الملف مرتين.
   * refs = عدد الإعلانات المرتبطة؛ 0 يعني مرشحاً للحذف بعد مهلة الأيتام.
   */
  fileAssets: defineTable({
    sha256: v.string(),
    storageId: v.string(),
    name: v.string(),
    mime: v.string(),
    size: v.number(),
    kind: v.string(),
    refs: v.number(),
    createdAt: v.number(),
    lastUsedAt: v.number(),
  })
    .index("by_hash", ["sha256"])
    .index("by_storage", ["storageId"])
    .index("by_used", ["lastUsedAt"]),

  /** أجزاء الرفع المجزّأ المؤقتة — تُحذف بعد التجميع أو بعد 30 دقيقة. */
  uploadChunks: defineTable({
    storageId: v.string(),
    sessionKey: v.string(),
    size: v.number(),
    createdAt: v.number(),
  }).index("by_created", ["createdAt"]),

  submissions: defineTable({
    category: v.string(),
    type: v.string(),
    status: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    fullName: v.string(),
    phone: v.string(),
    /** بريد المستفيد — يُراجَع ويُحدَّث من لوحة التحكم قبل إعادة النشر */
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    price: v.optional(v.number()),
    currency: v.optional(v.string()),
    fields: v.any(),
    attachments: v.optional(
      v.array(
        v.object({
          name: v.string(),
          storageId: v.string(),
          kind: v.string(),
          sha256: v.optional(v.string()),
          size: v.optional(v.number()),
          mime: v.optional(v.string()),
        })
      )
    ),
    adminNote: v.optional(v.string()),
    history: v.optional(v.array(v.any())),
    /**
     * 🔐 النسخة الأصلية كما أرسلها العميل — تُحفظ مرة واحدة عند أول مراجعة
     * وتبقى سرية لدى الإدارة فقط (لا تظهر في أي استعلام عام ولا تُنشر).
     */
    original: v.optional(v.any()),
    /** ختم المراجعة: متى راجعت الإدارة هذا الطلب ومن، وعدد مرات المراجعة */
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    reviewCount: v.optional(v.number()),
    phoneVerified: v.boolean(),
    /** ✅ بريد مؤكد عبر رابط أُرسل إلى صاحبه (اختياري). */
    emailVerified: v.optional(v.boolean()),
    // ────────────────────────────────────────────────────────────────
    // 📇 بيانات جهة النشر الأصلية — داخلية بالكامل (لا تخرج لأي واجهة عامة)
    // تُستخرج تلقائياً من الإعلان الأصلي عند النسخ الآلي، أو من استمارة
    // العميل عند النشر، وتُعرض للإدارة في مركز الإعلانات والعروض لتوثيق
    // الإعلان والتواصل الفعلي مع صاحبه.
    // ────────────────────────────────────────────────────────────────
    publisher: v.optional(
      v.object({
        /** اسم الجهة/المتجر/الشركة كما ورد في الإعلان الأصلي */
        name: v.optional(v.string()),
        address: v.optional(v.string()),
        /** كل أرقام التواصل المكتشفة (هاتف/واتساب) بصيغة دولية رقمية */
        phones: v.optional(v.array(v.string())),
        whatsapp: v.optional(v.string()),
        email: v.optional(v.string()),
        /** source_ad | client_form | admin_edit | platform */
        capturedFrom: v.optional(v.string()),
        capturedAt: v.optional(v.number()),
        /** رابط الإعلان الأصلي كدليل (داخلي) */
        evidenceUrl: v.optional(v.string()),
      })
    ),
    /**
     * ✅ توثيق حقيقي للإعلان: هل جهة النشر موجودة فعلاً؟ وهل المنتج/العرض
     * متوفر؟ لا يُعدّ الإعلان موثّقاً إلا بحالة `confirmed` مع اسم من أكّد
     * ووسيلة التأكيد. حالة `expired` تُخفيه آلياً من واجهات المنصة.
     */
    verification: v.optional(
      v.object({
        /** pending | contacted | confirmed | unavailable | expired | recheck */
        state: v.string(),
        attempts: v.optional(v.number()),
        lastContactAt: v.optional(v.number()),
        confirmedAt: v.optional(v.number()),
        confirmedBy: v.optional(v.string()),
        /** whatsapp | call | email | visit | source_reply */
        method: v.optional(v.string()),
        note: v.optional(v.string()),
        /** موعد إعادة التأكيد الدوري (ضمان عدم بقاء إعلان ميت) */
        nextCheckAt: v.optional(v.number()),
        /** نهاية مهلة التوثيق الأولى (للإعلانات القديمة عند تفعيل الآلية) */
        graceUntil: v.optional(v.number()),
        history: v.optional(v.array(v.any())),
      })
    ),
    soldAt: v.optional(v.number()),
    /** مصدر الإغلاق: source (المصدر الناشر) | platform (عبر ViP Yemen) */
    closedVia: v.optional(v.string()),
    publishedAt: v.optional(v.number()),
    publishedTo: v.optional(v.array(v.string())),
    lastChannelPush: v.optional(v.number()),
    /** كلمات الفهرس — يبنيها محرك الفهرسة في لوحة الكنترول */
    indexKeys: v.optional(v.array(v.string())),
    indexedAt: v.optional(v.number()),
    /** وقت الأرشفة التلقائية/اليدوية */
    archivedAt: v.optional(v.number()),
    /**
     * ⏳ مدة ظهور المنشور على واجهات المنصة فقط (بالأيام كما حددتها الإدارة).
     * صفر/غائبة = دائم بلا حذف. عند انتهاء المدة تُحذف واجهة المنصة آلياً
     * (via platforms) وتبقى النسخ المنشورة في القنوات والجروبات والصفحات.
     */
    platformVisibleDays: v.optional(v.number()),
    /** الوقت الذي ينتهي عنده الظهور على واجهات المنصة (يُحسب عند المراجعة) */
    platformExpiresAt: v.optional(v.number()),
    /** آخر تنشيط من العميل (عميل سابق أعاد تنشيط طلبه) */
    reactivatedAt: v.optional(v.number()),
    /** أفضل نتيجة مطابقة محسوبة من محرك التوافق (0..100) */
    bestMatchScore: v.optional(v.number()),
    // ────────────────────────────────────────────────────────────────
    // 🔐 الطبقة الداخلية (Internal Data Layer) — قاعدة إخفاء هوية المصادر
    // (القسم ١١ من وثيقة الحكم). هذه الحقول **لا تُرسَل أبداً** في أي واجهة
    // عامة: استعلامات `listPublished` تمرّ عبر قائمة `PUBLIC_FIELDS` البيضاء
    // التي لا تحتوي أي حقل منها. تظهر في لوحة التحكم والأرشيف فقط.
    // ────────────────────────────────────────────────────────────────
    /** الاسم الداخلي للمصدر المنسوخ منه (متجر/صفحة/شركة) — يظهر في اللوحة فقط */
    internalSourceRef: v.optional(v.string()),
    /** ربط بجدول المصادر الإدارية */
    sourceId: v.optional(v.id("sources")),
    /** الرابط الأصلي للإعلان لدى المصدر — داخلي فقط */
    sourceUrl: v.optional(v.string()),
    /** وقت آخر مزامنة مع المصدر */
    sourceSyncedAt: v.optional(v.number()),
    /** إظهار إشارة "يتبع …" في الواجهة العامة — الافتراضي مخفي */
    showSourceBadge: v.optional(v.boolean()),
    /**
     * 🔑 بصمة فريدة للمنشور المنسوخ آلياً من مصدر خارجي (`<adapter>:<externalId>`).
     * تُستخدم لمنع التكرار نهائياً عند كل مزامنة — داخلية بالكامل ولا تُرسَل
     * لأي واجهة عامة (ليست ضمن `PUBLIC_FIELDS`).
     */
    externalKey: v.optional(v.string()),
    /**
     * 🧬 بصمة المحتوى (عنوان + موقع مُطبَّعان) — تمنع تكرار **نفس الإعلان**
     * حين ينشره أكثر من مصدر (وكيل/مِرآة). داخلية ولا تُرسَل لأي واجهة عامة.
     */
    contentKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_category_status", ["category", "status"])
    .index("by_status", ["status"])
    .index("by_created", ["createdAt"])
    .index("by_source", ["sourceId"])
    .index("by_externalKey", ["externalKey"])
    .index("by_contentKey", ["contentKey"])
    .index("by_verification", ["verification.state"])
    .index("by_phone", ["phone"]),

  /**
   * 📩 طلبات العملاء على الإعلانات المنشورة («أنا أطلب هذا العرض/المنتج/العقار»).
   * كل طلب يحفظ **لقطة** من بيانات صاحب الإعلان وقت الطلب (الاسم، الهاتف،
   * البريد، العنوان، المنطقة) حتى لا يضيع التواصل إن عُدّل الإعلان أو حُذف،
   * ويُدار بالكامل من لوحة التحكم: حالة، ملاحظات، وربط الطالب بالمعلن.
   * لا يُرسَل أي سجل منها إلى أي واجهة عامة — قراءتها كلها عبر requireAdmin.
   */
  /**
   * 📣 سجل النشر اليدوي/API — دائم وخادمي، وليس localStorage.
   */
  publicationLogs: defineTable({
    submissionId: v.id("submissions"),
    platform: v.string(),
    text: v.string(),
    postUrl: v.optional(v.string()),
    mode: v.string(),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_submission", ["submissionId"])
    .index("by_created", ["createdAt"]),

  /**
   * ✉️ روابط تأكيد البريد الإلكتروني — تُرسل عبر مزوّد البريد المهيأ،
   * وتُستهلك مرة واحدة. لا تُخزَّن الرسالة نفسها، فقط تجزئة الرابط.
   */
  emailVerifications: defineTable({
    tokenHash: v.string(),
    email: v.string(),
    submissionId: v.id("submissions"),
    expiresAt: v.number(),
    used: v.boolean(),
    createdAt: v.number(),
  }).index("by_token", ["tokenHash"]),

  /**
   * 📬 رسائل «تواصل معنا» العامة — تُحفظ للإدارة وتُنشئ إشعاراً فورياً.
   * لا استعلام عام يعيدها؛ قراءتها من لوحة التحكم فقط.
   */
  contactMessages: defineTable({
    name: v.string(),
    phone: v.string(),
    message: v.string(),
    channel: v.optional(v.string()),
    status: v.string(),
    createdAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_phone_created", ["phone", "createdAt"])
    .index("by_status", ["status"]),

  /**
   * 👤 ملفات الباحثين عن عمل — تُنشأ من إعلان الباحث، وتُعرض علناً
   * بلا هاتف أو بريد. التواصل يبقى عبر طلب صريح.
   */
  jobSeekerProfiles: defineTable({
    submissionId: v.id("submissions"),
    fullName: v.string(),
    profession: v.optional(v.string()),
    city: v.optional(v.string()),
    experience: v.optional(v.string()),
    skills: v.optional(v.string()),
    certificates: v.optional(v.string()),
    portfolioUrl: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    cvUrl: v.optional(v.string()),
    availability: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_submission", ["submissionId"]),

  /** 🏢 ملفات الشركات/أصحاب العمل — بلا بيانات تواصل عامة. */
  employerProfiles: defineTable({
    submissionId: v.id("submissions"),
    companyName: v.string(),
    about: v.optional(v.string()),
    website: v.optional(v.string()),
    logoUrl: v.optional(v.string()),
    employees: v.optional(v.string()),
    city: v.optional(v.string()),
    verified: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_submission", ["submissionId"]),

  /**
   * 💼 طلبات التوظيف — سجل دائم لكل متقدم مربوط بإعلان الوظيفة وجهة النشر.
   * يُحفظ باسم الوظيفة وبيانات صاحب العمل كلقطة وقت التقديم، فلا يضيع
   * الترابط إذا عُدّل الإعلان أو أُرشف. لا يُقرأ علناً إطلاقاً.
   */
  jobApplications: defineTable({
    jobId: v.id("submissions"),
    jobTitle: v.string(),
    /** لقطة جهة النشر — لا تُنشر علناً هنا؛ تُعرض للإدارة وللربط */
    employerName: v.string(),
    employerPhone: v.string(),
    employerEmail: v.optional(v.string()),
    applicantName: v.string(),
    applicantPhone: v.string(),
    applicantEmail: v.optional(v.string()),
    city: v.optional(v.string()),
    profession: v.optional(v.string()),
    experience: v.optional(v.string()),
    coverNote: v.optional(v.string()),
    cvUrl: v.optional(v.string()),
    channel: v.optional(v.string()),
    /** موافقة صريحة على مشاركة البيانات مع جهة النشر */
    consent: v.boolean(),
    /** new | reviewed | shortlisted | rejected | hired | linked */
    status: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    history: v.optional(v.array(v.any())),
  })
    .index("by_job", ["jobId"])
    .index("by_created", ["createdAt"])
    .index("by_status", ["status"]),

  contactRequests: defineTable({
    /**
     * الإعلان المطلوب — اختياري لأن العروض الترويجية (جدول offers) لها
     * طلباتها أيضاً، فبدل إنشاء جدولين متوازيين صار السجل الواحد يخدم
     * النوعين: submissionId للإعلانات، أو offerId للعرض الترويجي.
     */
    submissionId: v.optional(v.id("submissions")),
    /** العرض الترويجي المطلوب (offers) — أحد الحقلين على الأقل موجود */
    offerId: v.optional(v.id("offers")),
    submissionTitle: v.string(),
    category: v.string(),
    type: v.string(),
    /** لقطة بيانات المعلن في لحظة الطلب */
    advertiserName: v.string(),
    advertiserPhone: v.string(),
    advertiserEmail: v.optional(v.string()),
    advertiserAddress: v.optional(v.string()),
    /** المحافظة/المدينة إن وُجدت في حقول الإعلان (district/city) */
    advertiserLocation: v.optional(v.string()),
    price: v.optional(v.number()),
    currency: v.optional(v.string()),
    /** بيانات طالب الخدمة/السلعة */
    requesterName: v.string(),
    requesterPhone: v.string(),
    requesterNote: v.optional(v.string()),
    /** من أين جاء الطلب: web / android / ios */
    channel: v.optional(v.string()),
    /** new | contacted | linked | closed | declined */
    status: v.string(),
    /** أثر الربط بين الطالب والمعلن (من نفّذه، بأي وسيلة، ومتى) */
    linkedAt: v.optional(v.number()),
    linkedBy: v.optional(v.string()),
    linkMethod: v.optional(v.string()),
    adminNote: v.optional(v.string()),
    handledBy: v.optional(v.string()),
    /** سجل المتابعة (ملاحظة + وقت + من) */
    notes: v.optional(v.array(v.any())),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_status", ["status"])
    .index("by_submission", ["submissionId"])
    .index("by_offer", ["offerId"])
    .index("by_requesterPhone", ["requesterPhone"]),

  ads: defineTable({
    title: v.string(),
    message: v.string(),
    status: v.string(),
    priority: v.number(),
    link: v.optional(v.string()),
    /** صورة الإعلان (منتج/عقار/خدمة) — تُعرض كاملة عند الضغط على الإعلان */
    imageUrl: v.optional(v.string()),
    startsAt: v.optional(v.number()),
    endsAt: v.optional(v.number()),
    /** ⏳ مدة ظهور الإعلان على واجهة المنصة فقط (أيام) — 0 = دائم */
    platformVisibleDays: v.optional(v.number()),
    /** وقت انتهاء الظهور على واجهة المنصة (يُحذف آلياً بعده) */
    platformExpiresAt: v.optional(v.number()),
    publishedTo: v.optional(v.array(v.string())),
    lastChannelPush: v.optional(v.number()),
    // 🔐 داخلي فقط — لا يخرج لأي واجهة عامة (انظر sources.ts / PUBLIC في ads.ts)
    internalSourceRef: v.optional(v.string()),
    sourceId: v.optional(v.id("sources")),
    sourceUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_status", ["status"]),

  offers: defineTable({
    title: v.string(),
    description: v.string(),
    imageUrl: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    originalPrice: v.optional(v.number()),
    offerPrice: v.optional(v.number()),
    discountPercent: v.optional(v.number()),
    isFeatured: v.boolean(),
    status: v.string(),
    /** 📇 بيانات جهة النشر الأصلية للعرض (داخلية — اللوحة فقط) */
    publisher: v.optional(
      v.object({
        name: v.optional(v.string()),
        address: v.optional(v.string()),
        phones: v.optional(v.array(v.string())),
        whatsapp: v.optional(v.string()),
        email: v.optional(v.string()),
        capturedFrom: v.optional(v.string()),
        capturedAt: v.optional(v.number()),
        evidenceUrl: v.optional(v.string()),
      })
    ),
    /** ✅ توثيق العرض لدى جهة النشر (نفس آلية الإعلانات) */
    verification: v.optional(
      v.object({
        state: v.string(),
        attempts: v.optional(v.number()),
        lastContactAt: v.optional(v.number()),
        confirmedAt: v.optional(v.number()),
        confirmedBy: v.optional(v.string()),
        method: v.optional(v.string()),
        note: v.optional(v.string()),
        nextCheckAt: v.optional(v.number()),
        graceUntil: v.optional(v.number()),
        history: v.optional(v.array(v.any())),
      })
    ),
    /** ⏳ مدة ظهور العرض على واجهة المنصة فقط (أيام) — 0 = دائم */
    platformVisibleDays: v.optional(v.number()),
    /** وقت انتهاء الظهور على واجهة المنصة (يُحذف آلياً بعده) */
    platformExpiresAt: v.optional(v.number()),
    publishedTo: v.optional(v.array(v.string())),
    lastChannelPush: v.optional(v.number()),
    // 🔐 داخلي فقط — لا يخرج لأي واجهة عامة (انظر sources.ts / PUBLIC في offers.ts)
    internalSourceRef: v.optional(v.string()),
    sourceId: v.optional(v.id("sources")),
    sourceUrl: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_verification", ["verification.state"]),

  /**
   * 🗂️ سجل المصادر الإدارية (Internal Sources Registry)
   *
   * يُستخدم لبناء الـ Adapters وربط كل إعلان/عرض بمصدره الداخلي. الاسم
   * والرابط والملاحظات هنا داخلية بالكامل — لا تُعرض للمستخدم النهائي
   * إطلاقاً (القسم ١١: Source Anonymity).
   */
  sources: defineTable({
    /** الاسم الداخلي الظاهر للإدارة والتليجرام الأرشيفي فقط */
    name: v.string(),
    /** نوع المصدر: platform | page | store | company | whatsapp | facebook | telegram | other */
    kind: v.string(),
    /** القسم المرتبط: jobs | real_estate | emarket | offers | all */
    category: v.optional(v.string()),
    /** الرابط الأصلي (اختياري — لبعض المصادر رابط تطبيق أو مجموعة) */
    url: v.optional(v.string()),
    /** ملاحظات إدارية داخلية */
    notes: v.optional(v.string()),
    /** نشط = تدخل المزامنة؛ معطل = تجاهل تام بلا أثر على بقية النظام */
    active: v.boolean(),
    /** تكرار المزامنة بالدقائق (الحد الأدنى ١٥) — 0/غائب = بلا مزامنة آلية */
    syncFrequencyMinutes: v.optional(v.number()),
    lastSyncAt: v.optional(v.number()),
    lastSyncStatus: v.optional(v.string()),
    /** مُعرّف الـ Adapter المرتبط بالمصدر (jobs/real_estate) — داخلي */
    adapter: v.optional(v.string()),
    /** نمط التشغيل: auto (يعمل الآن) | api (يعمل بمجرد إضافة المفتاح) | manual */
    mode: v.optional(v.string()),
    /** اسم متغيّر البيئة الذي يحمل مفتاح الـ API لهذا المصدر (داخلي) */
    secretEnvVar: v.optional(v.string()),
    /** سبب التوقف/الاستثناء الظاهر للإدارة (داخلي) */
    blockedReason: v.optional(v.string()),
    /** محادثة تيليجرام لإخطار المصدر عند البيع (اختياري — داخلي) */
    notifyChatId: v.optional(v.string()),
    /** حصيلة آخر مزامنة: كم عنصراً وُجد لدى المصدر وكم عنصراً جديداً أُضيف */
    lastFoundCount: v.optional(v.number()),
    lastAddedCount: v.optional(v.number()),
    createdBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_active", ["active"])
    .index("by_category", ["category"]),

  finance: defineTable({
    type: v.string(),
    amount: v.number(),
    description: v.string(),
    category: v.optional(v.string()),
    /** 🔗 القيد الناتج تلقائياً عن عملية في قسم «العمليات» */
    operationId: v.optional(v.id("operations")),
    reference: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_operation", ["operationId"]),

  /**
   * 🧾 العمليات — السجل الإداري الكامل لكل بيع/توظيف/صفقة.
   * الواجهة العامة تعرض الأرقام الإجمالية فقط، وكل التفاصيل هنا للإدارة.
   * كل عملية تُنشئ قيداً محاسبياً + فاتورة + إيصالاً بأرقام تسلسلية.
   */
  operations: defineTable({
    reference: v.string(),
    title: v.string(),
    /** jobs | real_estate | emarket | software | other */
    category: v.string(),
    /** platform | source | manual */
    source: v.string(),
    clientName: v.string(),
    phone: v.optional(v.string()),
    amount: v.number(),
    commission: v.number(),
    currency: v.string(),
    /** open | in_progress | completed | cancelled | archived */
    status: v.string(),
    paymentMethod: v.optional(v.string()),
    notes: v.optional(v.string()),
    submissionId: v.optional(v.string()),
    operationDate: v.number(),
    completedAt: v.optional(v.number()),
    invoiceNo: v.string(),
    receiptNo: v.string(),
    financeEntryId: v.optional(v.id("finance")),
    archivedAt: v.optional(v.number()),
    archivedBy: v.optional(v.string()),
    createdBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_status", ["status"])
    .index("by_category", ["category"])
    .index("by_reference", ["reference"]),

  notifications: defineTable({
    title: v.string(),
    message: v.string(),
    category: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_created", ["createdAt"]),

  releases: defineTable({
    version: v.string(),
    title: v.string(),
    description: v.string(),
    platform: v.string(),
    fileUrl: v.optional(v.string()),
    size: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_created", ["createdAt"]),

  settings: defineTable({
    key: v.string(),
    value: v.any(),
  }).index("by_key", ["key"]),

  /**
   * سجل العملاء — كل عميل يظهر في كشف متكامل للجودة:
   * أحدث نشاط، حالة المتابعة (تمت/لم تتم)، السبب، والملاحظات.
   */
  followups: defineTable({
    fullName: v.string(),
    phone: v.string(),
    address: v.optional(v.string()),
    category: v.optional(v.string()),
    source: v.string(), // submission | manual | whatsapp
    lastSubmissionTitle: v.optional(v.string()),
    submissionCount: v.number(),
    status: v.string(), // pending | contacted | resolved | unreachable
    reason: v.optional(v.string()),
    note: v.optional(v.string()),
    history: v.optional(v.array(v.any())),
    /** آخر إرسال من هذا العميل — أساس كشف «العميل السابق» */
    lastSubmissionAt: v.optional(v.number()),
    /** وقت إشعار العميل بأنه عميل سابق (تنشيط أو إضافة جديد) */
    returningNotifiedAt: v.optional(v.number()),
    /** عدد الملفات المؤرشفة في قناة التلجرام لصالح هذا العميل */
    archivedFiles: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    /** متوسط/أفضل تقييم نجوم لمقدم التوظيف */
    stars: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_phone", ["phone"])
    .index("by_status", ["status"])
    .index("by_updated", ["updatedAt"]),

  /**
   * 🚦 حدود المعدل — نافذة زمنية ثابتة لكل مفتاح (هاتف مجزّأ/إجراء).
   * تمنع إغراق الطلبات والتقييمات من رقم واحد، وتُنظّف تلقائياً بالكتابة فوقها.
   */
  rateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStart: v.number(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /**
   * ⭐ تقييمات النجوم — بلا أي نص حر إطلاقاً.
   * كل تقييم: 1..5 نجوم + خيار جاهز واحد فقط (excellent/veryGood/good/acceptable)،
   * ويُربط بمفتاح تقييم مجزّأ (هاتف أو معرّف متصفح) لمنع التكرار وتحديد المعدل.
   */
  ratings: defineTable({
    /** submission | offer */
    subjectType: v.string(),
    subjectId: v.string(),
    stars: v.number(),
    preset: v.string(),
    /** تجزئة الهاتف أو معرّف مجهول — لا يُخزَّن الهاتف نفسه هنا */
    raterKey: v.string(),
    createdAt: v.number(),
  })
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_rater", ["raterKey", "createdAt"]),

  /**
   * 🔐 الخزنة — الوثائق ومفاتيح التوقيع والأسرار (للإدارة فقط).
   * Secure vault for signing keys, credentials, and secrets.
   * All access is admin-gated through src/convex/secureDocs.ts.
   */
  secureDocs: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    category: v.string(), // signing | firebase | play | vercel | supabase | apple | general
    isSecret: v.boolean(),
    value: v.string(),
    updatedAt: v.number(),
    /**
     * 📦 الأرشيف العام — رفع يدوي من لوحة التحكم (secureDocs.uploadFile).
     * القيم النصية القديمة لا تحمل هذه الحقول ولا تتأثر: `kind` غائباً = مستند
     * نصّي تقليدي، و`file` = صف مرتبط بمحتوى في تخزين المنصة.
     */
    kind: v.optional(v.string()), // value (افتراضي) | file
    storageId: v.optional(v.string()),
    size: v.optional(v.number()),
    mime: v.optional(v.string()),
  }).index("by_name", ["name"]),

  /**
   * 💳 سندات الدفع — أرشيف كامل للإيصالات البنكية والمحافظ.
   * Payment receipts archive: bank transfer (Al-Kuraimi), Jawali & Jaib wallets.
   * Status: pending → confirmed → settled (or rejected). Admin-gated review.
   */
  payments: defineTable({
    method: v.string(), // kuraimi | jawali | jaib
    amount: v.number(),
    currency: v.string(),
    payerName: v.string(),
    payerPhone: v.string(),
    reference: v.string(), // receipt / transfer reference number
    purpose: v.optional(v.string()),
    notes: v.optional(v.string()),
    proofStorageId: v.optional(v.string()),
    status: v.string(), // pending | confirmed | settled | rejected
    adminNote: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    settledAt: v.optional(v.number()),
    financeId: v.optional(v.id("finance")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_payer_phone", ["payerPhone"])
    .index("by_created", ["createdAt"]),

  /**
   * 📁 ملفات الانتظار — طابور توجيه الملفات إلى Telegram + Facebook.
   * Status: pending → forwarding → forwarded → cleaned | failed
   * يضمن عدم تثقل التطبيق: الملفات تُوجَّه بشكل غير متزامن ثم تُحذف من التخزين المحلي.
   */
  fileQueue: defineTable({
    storageId: v.string(),
    fileName: v.string(),
    fileKind: v.string(), // image | document | video | audio | other
    fileSize: v.number(),
    mimeType: v.string(),
    // Which submission/ad/offer this belongs to
    entityType: v.string(), // submission | ad | offer
    entityId: v.string(),
    // Forwarding targets
    forwardedTo: v.optional(v.array(v.string())), // ["telegram", "facebook"]
    remoteUrls: v.optional(v.any()), // { telegram: "...", facebook: "..." }
    status: v.string(), // pending | forwarding | forwarded | cleaned | failed
    error: v.optional(v.string()),
    retryCount: v.number(),
    createdAt: v.number(),
    forwardedAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_entity", ["entityType", "entityId"])
    .index("by_created", ["createdAt"]),

  /**
   * 📮 صندوق القنوات الموثوق — كل رسالة تُسجَّل لقناة المنصة قبل الإرسال،
   * وأي فشل يُعاد تلقائياً (حتى 5 محاولات) فلا يضيع منشور بسبب انقطاع واجهة.
   * channel: telegram | whatsapp | facebook_page | facebook_group
   * status:  pending | sent | failed
   */
  channelOutbox: defineTable({
    channel: v.string(),
    title: v.string(),
    message: v.string(),
    category: v.optional(v.string()),
    kind: v.optional(v.string()),
    entityId: v.optional(v.string()),
    status: v.string(),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_created", ["createdAt"])
    .index("by_channel", ["channel"]),

  /**
   * 🩺 صحة قنوات المنصة الرسمية — فحص دوري مباشر لواجهات القنوات
   * (تلجرام · واتساب · صفحة فيسبوك · مجموعة فيسبوك) مع زمن الاستجابة
   * وسبب أي خلل، فيعرف المشرف من لوحة الكنترول أي قناة متوقفة فوراً.
   * status: ok | degraded | down
   */
  channelStatus: defineTable({
    channel: v.string(),
    status: v.string(),
    detail: v.string(),
    latencyMs: v.optional(v.number()),
    checkedAt: v.number(),
  }).index("by_channel", ["channel"]),

  /**
   * 🧠 محرك التوافق والمطابقة — أفضل التطابقات بين العروض والطلبات.
   * يبنيها النظام تلقائياً (وعند الطلب من لوحة الكنترول) فتُحفظ كأرشيف
   * قابل للتتبع: من أُبلغ، من تم التواصل معه، ومن اكتمل توافقه.
   * status: new | notified | contacted | matched | closed
   */
  matchSuggestions: defineTable({
    category: v.string(),
    requestId: v.string(),
    requestTitle: v.string(),
    requestName: v.string(),
    requestPhone: v.string(),
    offerId: v.string(),
    offerTitle: v.string(),
    offerName: v.string(),
    offerPhone: v.string(),
    score: v.number(),
    reasons: v.array(v.string()),
    status: v.string(),
    notifiedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_category", ["category"])
    .index("by_status", ["status"])
    .index("by_pair", ["requestId", "offerId"]),

  /**
   * 💬 محادثات المطابقة داخل المنصة — تُنشأ عند تأكيد الإدارة لمطابقة،
   * ويحصل كل طرف على رابط وصول خاص به (بلا حساب). الرسائل محفوظة خادمياً
   * ومشفّرة النقل عبر HTTPS، ولا تُعرض أرقام الطرفين داخل المحادثة.
   */
  conversations: defineTable({
    matchId: v.optional(v.id("matchSuggestions")),
    category: v.string(),
    requestId: v.string(),
    offerId: v.string(),
    requestName: v.string(),
    offerName: v.string(),
    requestPhone: v.string(),
    offerPhone: v.string(),
    status: v.string(), // open | closed
    lastMessageAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_match", ["matchId"])
    .index("by_created", ["createdAt"]),

  /** رموز وصول المحادثة — تُخزَّن مجزّأة ولا يمكن استرجاع الرابط بعد إنشائه. */
  chatAccess: defineTable({
    conversationId: v.id("conversations"),
    tokenHash: v.string(),
    role: v.string(), // request | offer
    displayName: v.string(),
    expiresAt: v.number(),
    lastReadAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["tokenHash"])
    .index("by_conversation", ["conversationId"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    role: v.string(), // request | offer | system
    body: v.string(),
    createdAt: v.number(),
  }).index("by_conversation", ["conversationId", "createdAt"]),

  /**
   * ⭐ أرشيف مقدمي التوظيف وتقييمهم بالنجوم (مؤهلات + خبرات + موثوقية).
   * يُحتسب آلياً من طلبات المنشأة، ويمكن للإدارة تعديله يدوياً.
   */
  employerRatings: defineTable({
    name: v.string(),
    phone: v.string(),
    stars: v.number(),
    score: v.number(),
    qualifications: v.number(),
    experience: v.number(),
    reliability: v.number(),
    jobsPosted: v.number(),
    jobsFilled: v.number(),
    verified: v.boolean(),
    manual: v.boolean(),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_phone", ["phone"])
    .index("by_stars", ["stars"])
    .index("by_updated", ["updatedAt"]),

  /**
   * 🗂️ سجل الأرشفة والفهرسة — كل عملية أرشفة أو بناء فهرس تُقيّد هنا
   * كي يُظهر لوحة الكنترول أثراً كاملاً وقابلاً للتتبع.
   */
  archiveLog: defineTable({
    kind: v.string(), // submission | ad | offer | client | index
    entityId: v.string(),
    title: v.string(),
    category: v.optional(v.string()),
    reason: v.string(),
    files: v.number(),
    channels: v.array(v.string()),
    createdAt: v.number(),
  })
    .index("by_created", ["createdAt"])
    .index("by_kind", ["kind"]),

  /**
   * 📮 مشتركو النشرة البريدية — قاعدة حملات البريد الأوتوماتيكية.
   * unsubToken: رمز إلغاء اشتراك فريد يُوضع في تذييل كل رسالة
   * (رابط إلغاء الاشتراك إلزامي في أي حملة بريد حقيقية).
   */
  emailSubscribers: defineTable({
    email: v.string(),
    name: v.optional(v.string()),
    source: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    status: v.union(v.literal("active"), v.literal("unsubscribed")),
    unsubToken: v.string(),
    createdAt: v.number(),
    lastSentAt: v.optional(v.number()),
    unsubscribedAt: v.optional(v.number()),
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"])
    .index("by_created", ["createdAt"]),

  /**
   * 📣 حملة بريد — من الإنشاء إلى الإرسال الكامل، على دفعات مع إعادة محاولة،
   * فلا تضيع رسالة ولا يُرسل المرسل مرتين في الحملة نفسها.
   */
  emailCampaigns: defineTable({
    subject: v.string(),
    preview: v.optional(v.string()),
    body: v.string(),
    fromName: v.optional(v.string()),
    replyTo: v.optional(v.string()),
    audience: v.optional(v.string()), // all | tag:<name>
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("sending"),
      v.literal("paused"),
      v.literal("sent"),
      v.literal("stopped")
    ),
    scheduledAt: v.optional(v.number()),
    startedAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    total: v.number(),
    sent: v.number(),
    failed: v.number(),
    cursor: v.number(),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_scheduled", ["scheduledAt"])
    .index("by_created", ["createdAt"]),

  /** 📴 سجل تغيّرات حالة القنوات (إيقاف/تشغيل) — أثر تدقيق واضح. */
  channelPauseLog: defineTable({
    channel: v.string(),
    paused: v.boolean(),
    reason: v.string(),
    at: v.number(),
  })
    .index("by_channel", ["channel"])
    .index("by_at", ["at"]),

  /** 📋 سجل الإرسال التفصيلي لكل حملة — يضمن عدم التكرار ويكشف الفشل. */
  emailLog: defineTable({
    campaignId: v.id("emailCampaigns"),
    email: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
    attempts: v.number(),
    createdAt: v.number(),
    sentAt: v.optional(v.number()),
  })
    .index("by_campaign", ["campaignId"])
    .index("by_status", ["status"])
    .index("by_email", ["email"])
    .index("by_created", ["createdAt"]),

  /**
   * 📜 التوثيق الإلكتروني الموثق بالبصمة — يُستكمل داخل قائمة إتمام التوافق
   *    قبل إتمام المطابقة وتسليم الطالب/العميل. يثبت الحقوق المالية:
   *    الاسم الكامل · الهاتف · التوقيع الإلكتروني · البصمة (WebAuthn) ·
   *    والمبلغ المتفق عليه كعمولة للمنصة، ويُصدر منه سند الدفع (PDF).
   *    status: draft (بانتظار توقيع المستفيد عن بُعد) | signed | paid | void
   */
  contracts: defineTable({
    matchId: v.optional(v.string()),
    /** الطلب/العرض المرتبط بالتوثيق — ترابط قسم تقديم الطلب مع التوثيق الإلكتروني */
    submissionId: v.optional(v.string()),
    title: v.string(),
    beneficiaryName: v.string(),
    phone: v.string(),
    amount: v.number(),
    commission: v.number(),
    currency: v.string(),
    signature: v.string(),
    signatureType: v.string(),
    fingerprint: v.optional(
      v.object({
        mode: v.string(),
        credentialId: v.optional(v.string()),
        verified: v.boolean(),
      })
    ),
    signToken: v.optional(v.string()),
    receiptNo: v.optional(v.string()),
    /** نوع الخدمة في نص الالتزام (قيمة من SERVICE_TYPES: توظيف/بيع عقار/…) */
    serviceType: v.optional(v.string()),
    /** نص الالتزام الكامل المُجمَّد لحظة التوقيع (إثبات لا يتغيّر بعدها) */
    commitmentText: v.optional(v.string()),
    /** مسار التسجيل الصوتي للالتزام في تخزين Convex (اختياري) */
    voiceStorageId: v.optional(v.string()),
    /** مدة التسجيل الصوتي بالميلي ثانية (للعرض في السند) */
    voiceDurationMs: v.optional(v.number()),
    status: v.string(),
    signedAt: v.optional(v.number()),
    paidAt: v.optional(v.number()),
    voidReason: v.optional(v.string()),
    /** 🗄️ أرشفة السند في النظام المالي/الإداري — لا تحذف الوثيقة ولا تغيّر حالتها. */
    archivedAt: v.optional(v.number()),
    archivedBy: v.optional(v.string()),
    /** 📧 حالة نسخة الأرشيف السحابي على بريد المنصة (queued | sent | failed) */
    archiveEmailStatus: v.optional(v.string()),
    archiveEmailAt: v.optional(v.number()),
    archiveEmailError: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_match", ["matchId"])
    .index("by_submission", ["submissionId"])
    .index("by_status", ["status"])
    .index("by_signToken", ["signToken"])
    .index("by_created", ["createdAt"]),

  /**
   * 📊 لقطات الاستخدام اليومية — حماية الخطة المجانية في Convex
   * (0.5GB قاعدة · 1GB ملفات · مليون استدعاء/شهر — docs.convex.dev/production/state/limits).
   * عدّاد كل جدول رئيسي + عدد الملفات المرفقة، يومياً، مع الاحتفاظ بآخر
   * 14 يوماً فقط: النمو المفاجئ يُرصد من لوحة التحكم قبل بلوغ أي حدّ.
   */
  platformUsage: defineTable({
    collectedAt: v.number(),
    /** عدّاد المستندات لكل جدول (سقف العدّ 1000 — يُعرض «1000+» عند بلوغه) */
    counts: v.record(v.string(), v.number()),
    /** مجموع الملفات المرفقة في الطلبات — مؤشر استهلاك تخزين الملفات (1GB) */
    attachmentRefs: v.number(),
    /** مجموع المستندات المعدودة في هذه اللقطة */
    totalDocs: v.number(),
    /** ملفات الطلبات المؤرشفة القابلة للتنظيف اليدوي من المخزن */
    reclaimableRefs: v.optional(v.number()),
  }),
});