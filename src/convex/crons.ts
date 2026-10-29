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

// ── 🗄️ نسخة احتياطية كاملة لقاعدة البيانات → تخزين المنصة الخاص (يومياً 03:00 UTC) ─
// تجمّع كل الجداول (بلا الجداول المؤقتة الحساسة) في ملف JSON مضغوط، وترفعه
// إلى تخزين المنصة الخاص داخل Convex — ⛔ لم يعد يُرسل أي شيء إلى تيليجرام
// أو أي قناة (حاجز الخصوصية — أمان P0). الحالة تُحفظ في الإعدادات
// `dbBackupStatus` وقائمة النسخ في `dbBackupList` (تنزيل إداري فقط).
crons.daily(
  "db-backup-telegram",
  { hourUTC: 3, minuteUTC: 0 },
  internal.backup.runBackup,
  {}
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

// ── 🛡️ درع هوية بوت تيليجرام (كل 3 ساعات) ───────────────────────────────────
// يقارن وصف البوت الحي في تيليجرام بالنص المعتمد المحفوظ، ويُعيد أي انحراف
// خارجي (تعديل غير مصرّح به للوصف/الاسم) فوراً ويُسجّل الحالة للوحة التحكم.
crons.interval(
  "bot-profile-guard",
  { hours: 3 },
  internal.channelKeys.guardBotProfile,
  {}
);

export default crons;