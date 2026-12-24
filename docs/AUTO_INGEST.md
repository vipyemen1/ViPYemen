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

## v6.31.5 — إصلاح الاستخراج وتجربة مصدر واحد (حراجية)
- المصدر التجريبي الوحيد النشط: «حراجية» (`https://hrajye.com/sitemap_opportunities.xml`). بقية المصادر موقوفة، و«حراج اليمن» مدمج مع «حراجية» (نفس الموقع)، وكود الدالة يمنع جلب نفس النطاق مرتين.
- جلب صفحة الإعلان: صفحات hrajye مُرسَلة من الخادم (HTML، HTTP 200). `extractFromHtml` يقرأ `div.ad-desc` للوصف/السعر/المدينة/الحي/التصنيف، و`div.image-stack` للصور، و`tel:`/`wa.me` للهاتف. رابط `https://hrajye.com/<id>/` يعمل كرابط احتياطي إذا فشل رابط الخريطة (`%2F`).
- التصنيف يأتي أولاً من `fields.sourceCategory` (تصنيف المصدر)، ثم من تصنيف المصدر/الكلمات. لا تُخزَّن حقول العقار لغير العقار.
- التطبيع قبل التكرار: `/ar/` و`/en/` لنفس العقار مفتاح واحد؛ تُفضَّل العربية وتُرفض الإنجليزية «مكرر لغة». لحراجية يُطبَّع الرابط برقم الإعلان.
- الاستثناء من الجلب بسبب مسجَّل: `/blog/`، المقالات، الأخبار، التصنيفات، الوسوم، المدن، البحث، وملفات sitemap. تُسجَّل الأسباب في `ingest_logs.skip_reasons` و`reject_reasons`.
- المرفوض لنفس الرابط يُعاد تقييمه ويُحوَّل إلى `pending_review` عند نجاحه، بلا صف جديد. سكربت الإثبات الحقيقي: `scripts/verify-v6315-hrajye.mjs`.
- الهجرة: `supabase/migrations/20261224010000_v6315_hrajye_trial.sql`.

## v6.31.6 — حقول العملة والهاتف وتصحيح المدينة وبوابة الرفض
- **العملة:** `fields.currency` + `fields.currencySource`. تُستخرج من النص أولاً، ثم من قاعدة موثقة: `sanaaonline.net` = `USD`، `sakank.com` = `YER`. بلا قاعدة تبقى فارغة مع سبب «غير محدد» (لا تخمين صامت).
- **الهاتف:** `fields.phone` + `fields.phoneSource` برقم يمني `7xxxxxxxx` (يدعم الأرقام العربية و+967/00967/0) من العنوان والوصف وصفحة الإعلان؛ أرقام قالب الموقع مستثناة. الواجهة تعرض زر اتصال وواتساب عند وجوده.
- **المدينة:** إصلاح مطابقة «لحج» داخل «للحجز»، وخريطة الحي→المدينة (الأصبحي/بيت بوس/حدة/الخمسين/المهندسين... = صنعاء).
- **الوصف:** بلا اقتطاع 280؛ الحد 4000 حرف. لصفحات sanaaonline يُقرأ النص من `post-body` لا من meta description العام.
- **بوابة الرفض:** وصف < 40 حرفاً مرفوض؛ الوصف المكرر حرفياً عبر إعلانات مختلفة مرفوض؛ صفحات النظام (`/privacy`, `/register`, `/login`, `/signup`, `/account`, `/admin`...) مستثناة من الجلب.
- **إعادة المعالجة:** إجراء `reprocess_pending` يملأ الحقول ويصحح المدينة ويطوّل الوصف ويرفض غير الصالح مع تسجيل السبب. لا ينشر، ولا يفعّل مصدراً، ولا يلغي الحجر، ولا يحذف المرفوض القديم. التقرير: `release/v6.31.6/PENDING_TABLE.md` عبر مسار `reprocess-pending-v6316.yml`.
- **الهجرة:** `supabase/migrations/20261224020000_v6316_fields_currency_phone_city.sql`.

## التحقق من الهاتف
1. افتح Supabase Table Editor > listings وتأكد من وجود سجلات status=active.
2. افتح تطبيق المستخدم > قسم الوظائف/العقار/التسويق الإلكتروني (يعرض فقط الفئة النشطة).
3. افتح تطبيق الأدمن > مصادر السحب الآلي: شاهد آخر تشغيل/عدد المدرج/المتخطى/المحظور.
4. جرّب إدخال إعلان مكرر (نفس source_url/dedupe) => skipped_duplicate.
5. جرّب عنوان يحتوي كلمة محظورة => status=blocked.
