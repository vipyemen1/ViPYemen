# AUTO_INGEST (Supabase-only, free)

## ما تم بناؤه
- Migration: `supabase/migrations/20261208000000_v6300_auto_ingest.sql`
- Edge Function: `supabase/functions/auto-ingest/index.ts`
- جداول: `ingest_sources`, `listings`, `ingest_logs`, `ingest_blocklist`
- RLS: الجمهور يقرأ `listings` النشطة فقط (`status='active'` ولم تنتهِ). الكتابة عبر service role فقط (Edge Function). جداول السحب للأدمن فقط.

## سياسة الأمان/المصادر
- Allowlist فقط (Jobs/Real Estate/E-Marketing) عبر RSS/Sitemap/API رسمي. لا HTML scraping.
- ممنوع Facebook/Instagram/WhatsApp/Telegram/Google Play/App Store/Linktree/روابط fb.* نهائياً.
- أي كلمة محظورة => `status='blocked'` ولا تظهر للمستخدم.
- لا بيانات شخصية للمستخدمين من مصادر خارجية. لا SERVICE_ROLE_KEY في العميل.

## التشغيل (Cron كل 6 ساعات)
- شغّل migration v6300 في Supabase SQL Editor.
- انشر Edge Function `auto-ingest`.
- فعّل Cron (Supabase Dashboard > Integrations/Cron أو SQL pg_cron إذا متاح) لاستدعاء الدالة كل 6 ساعات:
  - مثال: `0 */6 * * *`
- يمكن التشغيل اليدوي من لوحة الأدمن (زر تشغيل) أو من Dashboard.

## دورة الحياة
- jobs: 30 يوم، real_estate: 45 يوم، e_marketing: 21 يوم.
- بعد الانتهاء: archived، ثم حذف تلقائي بعد 7 أيام (cleanup function).

## v6.31.4 — وضع الحجر (Quarantine) وبوابة الرفض
- النشر التلقائي المباشر معطّل في الكود (`DIRECT_PUBLISH_ENABLED = false`) وفي `app_config/automation_control` (`auto_publish_paused=true`, `ingest_quarantine_mode=true`).
- كل عنصر جديد من المصادر: إما `pending_review` (يظهر فقط في مراجعة الإدارة) أو `rejected` مع سبب واضح في `admin_note` و`fields.rejectionReasons`. لا شيء جديد يصل إلى `active` تلقائياً.
- لا يُخترع عنوان من رابط المصدر ولا وصف من العنوان. عند فشل استخراج عنوان عربي/وصف حقيقي يُرفض العنصر.
- شروط الرفض: عنوان فارغ/قصير/كود مثل SA BFA56A/غير عربي، وصف فارغ أو مطابق أو مكرر للعنوان، لا صورة صالحة (لغير الوظائف)، لا سعر ولا «عند التواصل» (لغير الوظائف)، مدينة عامة فقط لعقار، رابط مصدر مفقود.
- عدّادات `ingest_logs`: `inserted` = إجمالي الجديد، ومعه `published` و`pending` و`rejected` و`skipped_duplicate` و`blocked`.
- المعاينة: `scripts/preview-empty-listings-v6314.sql` — الإخفاء العاجل: `scripts/urgent-cleanup-empty-v6314.sql` — الهجرة: `supabase/migrations/20261224000000_v6314_ingest_quarantine.sql`.

## التحقق من الهاتف
1. افتح Supabase Table Editor > listings وتأكد من وجود سجلات status=active.
2. افتح تطبيق المستخدم > قسم الوظائف/العقار/التسويق الإلكتروني (يعرض فقط الفئة النشطة).
3. افتح تطبيق الأدمن > مصادر السحب الآلي: شاهد آخر تشغيل/عدد المدرج/المتخطى/المحظور.
4. جرّب إدخال إعلان مكرر (نفس source_url/dedupe) => skipped_duplicate.
5. جرّب عنوان يحتوي كلمة محظورة => status=blocked.
