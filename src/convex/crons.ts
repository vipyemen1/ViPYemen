import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { api } from "./_generated/api";

const crons = cronJobs();

// ── Automation tick (every 10 min — 💰 quota-safe: كل استدعاء cron من حصة المليون/شهر) ─────────────────────────────────────
crons.interval(
  "automation-tick",
  { seconds: 600 },
  internal.automation.tick
);

// ── 🌐 محرك النسخ الآلي من المصادر الخارجية (كل 30 دقيقة — 💰 quota-safe) ─────────────
// كل دورة: حتى ٣ مصادر × حتى ٨ عناصر، والشبكة تحدث داخل الـ action نفسه
// (لا استدعاءات إضافية لكل طلب) ⇒ ٤٨ دورة/يوم ≈ ١٫٤ ألف استدعاء شهرياً
// (٠٫١٤% من حصة المليون). المصادر المستثناة (فيسبوك/واتساب/المتاجر/المواقع
// التي تمنع السحب) لا تُلمس إطلاقاً. كل مصدر لا يُعاد سحبه إلا بعد انقضاء
// `syncFrequencyMinutes` (١٨٠ افتراضياً) ⇒ فعلياً سحبان/يوم لكل مصدر.
crons.interval(
  "external-ingest",
  { minutes: 30 },
  internal.ingest.runAll
);

// ── 🩺 فحص صحة قنوات المنصة (كل 6 ساعات) ─────────────────────────────
// يتحقق فعلياً من تلجرام وواتساب وصفحة/مجموعة فيسبوك، ويسجّل الحالة
// في لوحة الكنترول، ويُشعر الإدارة عند أي انقطاع أو تعاف.
crons.interval(
  "channel-health",
  { hours: 6 },
  internal.channels.checkChannels
);

// ── File forwarding queue processor (every 5 min — 💰 quota-safe) ─────────────────────
// 🔒 حاجز الخصوصية: هذا السير لم يعد يوجّه أي ملف إلى أي قناة — يُفرّغ
// الطابور القديم فقط بحالة `skipped` ويُبقي مرفقات العملاء في تخزين
// المنصة الخاص (انظر fileQueueInternal.processQueue).
crons.interval(
  "file-forward-queue",
  { seconds: 300 },
  internal.fileQueueInternal.processQueue
);

// ── ⏳ انتهاء مدة ظهور المنشورات على وواجهات المنصة (كل 10 دقائق — 💰 quota-safe) ─────
// دورة مستقلة خفيفة كي لا يثقل فحصُ الأفلام عناوينَ لا غيرها.
crons.interval(
  "platform-expiry",
  { seconds: 600 },
  internal.platformExpiry.sweepExpired,
  { limit: 200 }
);

// ── 📮 دورة حملات البريد الإلكتروني (كل 10 دقائق — 💰 quota-safe) ─────────────────────
// تُشغّل الحملات المستحقة، تُعيد متابعة الحملة التي توقّفت بسبب انقطاع
// مؤقت، وتُنظّف سجل الإرسال القديم — بلا أي تدخل يدوي.
crons.interval(
  "email-campaigns",
  { seconds: 600 },
  internal.campaigns.emailTick
);

// ── 🤖 رد بوت تيليجرام بالاستعلام (كل 30 ثانية — احتياطي عن الويب هوك)
// 💰 الاستعلام كل 5 ثوانٍ كان يستهلك وحده ~518 ألف استدعاء شهرياً (52% من
// حصة المليون!) — 30 ثانية = ~86 ألف (-83%) مع ردود بوت فورية عملياً. ────────────────────────
// احتياطي عن الـ webhook: يعمل فقط إن كان مُفعّلاً من اللوحة، ويقف تلقائياً
// ما دام الـ webhook مُفعّلاً لأن تيليجرام لا يسمح بالجمع بينهما (409).
// بلا مستخدمين لا يفعل الفحص أي نداء خارجي (بلا توكن = لا استعلام).
crons.interval(
  "telegram-polling",
  { seconds: 30 },
  internal.telegramBot.pollUpdates,
  {}
);

// ── 🗄️ نسخ احتياطي كامل: كل ساعة + يومي + أسبوعي ─────────────────────────
// كل نسخة تُجمَّع من الجداول (بلا الجداول المؤقتة الحساسة)، تُضغط، تُشفَّر
// AES-256-GCM إن وُجد المفتاح، وتُرفع إلى تخزين Convex الخاص — بلا أي إرسال
// إلى تيليجرام أو قناة عامة (حاجز الخصوصية — أمان P0).
// السياسة: 24 نسخة ساعية (يوم كامل) + 14 يومية + 8 أسبوعية، والأقدم يُحذف
// من التخزين تلقائياً عند تجاوز السقف.
crons.interval(
  "db-backup-hourly",
  { hours: 1 },
  internal.backup.runBackup,
  { kind: "hourly" }
);

crons.daily(
  "db-backup-daily",
  { hourUTC: 3, minuteUTC: 0 },
  internal.backup.runBackup,
  { kind: "daily" }
);

crons.weekly(
  "db-backup-weekly",
  { dayOfWeek: "sunday", hourUTC: 3, minuteUTC: 30 },
  internal.backup.runBackup,
  { kind: "weekly" }
);

// ── 📊 لقطة الاستخدام اليومية (04:00 UTC — بعد النسخة الاحتياطية بساعة) ──
// عدّادات الجداول + الملفات المرفقة، مع الاحتفاظ بآخر 14 يوماً فقط:
// الإدارة ترى النمو في لوحة التحكم وتتصرّف قبل بلوغ حدود الخطة المجانية
// (0.5GB قاعدة · 1GB ملفات · مليون استدعاء — انظر usageMetrics.ts).
crons.daily(
  "platform-usage-snapshot",
  { hourUTC: 4, minuteUTC: 0 },
  internal.usageMetrics.collect,
  {}
);

// ── 🏭 مزامنة السجلات التجميعية → مستودع Supabase (كل 5 دقائق — 💰 quota-safe) ───
// 288 تشغيل/يوم فقط من حصة المليون استدعاء — أرخص من دورة تيليجرام (2880/يوم)
// التي تُعدّ في هذا الملف «تافهة». كل 5 دقائق = أرشيف شبه لحظي.
//   • Convex يبقى مصدر الحقيقة الوحيد — لا مسار كتابة واحد يتغيّر.
//   • Supabase يحمل السجلات التي تنمو بلا سقف (emailLog · archiveLog ·
//     channelPauseLog · loginAttempts · platformUsage) فتخرج من حصة
//     التخزين 0.5GB المجانية إلى قاعدة بيانات أخرى، مع بقاء الأرشيف كاملاً.
//   • بلا مفتاح Supabase لا يفعل الأكشن شيئاً ويحفظ «غير مضبوط» — لا خطأ.
//   • 288 تشغيل/يوم فقط (5 دقائق) من حصة المليون استدعاء ≈ 8,640/شهر
//     (0.86% من الحصة) — استهلاك تافه محسوب ومدقّق.
crons.interval(
  "supabase-mirror",
  { minutes: 5 },
  internal.supabaseSink.drain,
  {}
);

// ── 🗂️ تحديث نسخة القراءة العامة في Supabase (كل 5 دقائق) ─────────────
// الواجهة تقرأ هذه النسخة عبر /api/public-cache على Vercel، مع رجوع تلقائي
// إلى Convex عند تعذّرها. لا يُكتب هنا سوى الحقول العامة بنفس قائمة
// PUBLIC_FIELDS — لا هواتف وظائف ولا ملاحظات إدارة ولا مصادر داخلية.
crons.interval(
  "supabase-public-cache",
  { minutes: 5 },
  internal.supabasePrimary.syncPublic,
  {}
);

// ── 🧹 حذف الملفات اليتيمة/غير المرتبطة كل 30 دقيقة ────────────────
// الملف المرفوع ولم يُربط بإعلان خلال 30 دقيقة يُحذف تلقائياً من التخزين،
// مع تحديث عدّادات لوحة التخزين. 48 تشغيلاً/يوم فقط — استهلاك تافه.
crons.interval(
  "file-orphans",
  { minutes: 30 },
  internal.storage.cleanupOrphans,
  {}
);

// ── 🧹 الاحتفاظ التلقائي بالملفات (يومياً 05:30 UTC — 💰 quota-safe) ────────────
// يحرّر مساحة حصة الـ 1GB تلقائياً دون تدخل: ملفات الطلبات المؤرشفة الأقدم
// من المدة المعتمدة في لوحة التحكم (إعداد `fileRetention` — 90 يوماً افتراضياً،
// وقابل للإيقاف الفوري من بطاقة الاستخدام)، وبيانات الطابور المنتهي القديمة.
// السجلات والبيانات لا تُمس إطلاقاً، والحذف محصور بـ 120 ملفاً في التشغيل.
crons.daily(
  "file-retention",
  { hourUTC: 5, minuteUTC: 30 },
  internal.usageMetrics.autoPurge,
  {}
);

// ── 🧹 حاكم التخزين: إزالة السجلات التالفة والمكررة غير المرتبطة (يومياً 05:10 UTC) ──
// لا يلمس أي مرفق مرتبط؛ يعمل بسقف 500 سجل ليبقى استهلاكه تافهاً. يحرر
// مساحة حصة Convex من الملفات اليتيمة/التالفة التي لا تظهر في أي واجهة.
crons.daily(
  "storage-governor",
  { hourUTC: 5, minuteUTC: 10 },
  internal.storage.dedupeAndRepair,
  { limit: 500 }
);

// ── 🧹 تقليم أرشيف Supabase (يومياً 04:40 UTC — مستقل عن حصة Convex) ──────────
// `event_warehouse` طبقة قابلة لإعادة البناء؛ نحتفظ بـ 180 يوماً افتراضياً
// فقط، فلا تنمو قاعدة Supabase المجانية بلا سقف.
crons.daily(
  "supabase-warehouse-prune",
  { hourUTC: 4, minuteUTC: 40 },
  internal.supabaseSink.pruneWarehouse,
  {}
);

// ── 🛡️ درع هوية بوت تيليجرام (كل 3 ساعات) ───────────────────────────────────
// يقارن وصف البوت الحي في تيليجرام بالنص المعتمد المحفوظ، ويُعيد أي انحراف
// خارجي (تعديل غير مصرّح به للوصف/الاسم) فوراً ويُسجّل الحالة للوحة التحكم.
crons.interval(
  "bot-profile-guard",
  { hours: 3 },
  internal.channelKeys.guardBotProfile,
  {}
);

// ── 🛡️ درع أوامر البوت (كل 3 ساعات) ─────────────────────────────────────────
// يقارن قائمة الأوامر الحيّة في تيليجرام بالقائمة المعتمدة في الكود، فيعيد
// أي انحراف خارجي (تغيير الأوامر أو وصفها) فوراً ويُسجّل الحالة.
crons.interval(
  "bot-commands-guard",
  { hours: 3 },
  internal.telegramBot.enforceCommands,
  {}
);

// ── ✅ محرك توثيق جهة النشر (يومياً 03:20 UTC) ───────────────────────────────
// يضمن ألا يبقى على واجهات المنصة إعلان لم تُؤكَّد جهته وتوفّر منتجه: يمنح
// الإعلانات القديمة مهلة ترحيل، ويُخفي ما لم يُوثَّق، ويطلب إعادة تأكيد
// الإعلانات المؤكَّدة بعد دورتها. كل إغلاق يبقى مسجّلاً في لوحة التحكم.
crons.daily(
  "publisher-verification-due",
  { hourUTC: 3, minuteUTC: 20 },
  internal.verification.enforceDue,
  {}
);

// ── 🧹 حذف الإعلانات المنتهية (يومياً 04:55 UTC) ─────────────────────────────
// بعد مهلة سماح 7 أيام من انتهاء الظهور، تُحذف صفوف الإعلانات الميتة ويُحدَّث
// مخزن القراءة العامة — بلا حاجة لإذن أو تدخل يدوي.
crons.daily(
  "ads-purge-expired",
  { hourUTC: 4, minuteUTC: 55 },
  internal.ads.purgeExpired,
  {}
);

export default crons;