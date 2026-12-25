# مرجع مشروع ViP Yemen — لا يُعاد نقاش ما فيه إلا بقرار صريح من المالك

## الحالة المؤكدة
- الإصدار الحالي: `6.32.0` (package.json + native/app.json + apps/admin-app/app.json، versionCode 6320000).
- لا إعلان منشور: active = 0.
- pending_review: 37 (كان 31: 25 صنعاء أونلاين + 6 سكنك قبل دفعة حراجية؛ أضاف تشغيل v6.32.0 ستة صفوف pending_review).
- rejected: 188 (كان 192؛ أُحيي 4 صفوف مرفوضة إلى pending_review في تشغيل v6.32.0)، archived: 210، blocked: 6 (كان 5؛ أضاف تشغيل v6.32.0 صفاً محظوراً واحداً).
- auto_publish_paused = true، ingest_quarantine_mode = true.
- المصدر النشط الوحيد: حراجية https://hrajye.com/sitemap_opportunities.xml
- Workflow permissions في GitHub: Read and write + السماح بإنشاء طلبات الدمج (مفعّلة ومحفوظة).
- سياسة الخصوصية حية: https://vi-p-yemen.vercel.app/privacy

## قرارات نهائية لا تُناقش
1. لا حذف أي إعلان أبداً، الرفض والأرشفة فقط.
2. لا تشغيل scripts/hide-empty-listings-now.sql أبداً: يوقف كل المصادر بما فيها حراجية ويكتب paused_source_ids.
3. هجرة v6.31.5 نُفذت يدوياً ونجحت، لا تُعاد.
4. لا SQL جديد ولا هجرة قبل عرض نصها كاملاً وموافقة المالك.
5. لا كلمة سر أدمن للوكيل، الاختبار الحي بحساب تجريبي فقط إن أُنشئ.
6. كل ادعاء إنجاز بدليل: رابط تشغيل أو استعلام ونتيجته أو رابط حي.
7. price = null تعني currency فارغة حتماً.
8. محلل الأسعار: "مليون و400 الف" = 1400000، "ب270 ال دولار" = 270000، وسعر نص الإعلان يسبق JSON-LD مع تسجيل priceConflict عند الاختلاف.

## بنود مفتوحة معروفة
- نشر إصدار v6.32.0 إلى Releases وPages (يشمل APK/AAB للمستخدم والأدمن + مثبّت Windows) ومتابعة نجاح التشغيل.
- auto-update-deps: أُعيد تشغيله بعد الصلاحيات (النتيجة في تقرير التشغيل).
- sitemap.xml: وُسّع إلى 13 قسماً + كل الإعلانات المنشورة تلقائياً (حالياً 0 منشور).
- العروض الترويجية من المستخدمين (بنود 4-10): مسودة الهجرة الكاملة في `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` بانتظار موافقة المالك قبل أي SQL.
- iOS: محظور لغياب حساب Apple Developer وشهاداته.
- برنامج سطح المكتب: سير عمل `build-windows.yml` ومهمة Windows في `release.yml` جاهزان لبناء مثبّت NSIS.
- التحقق من دفعة حراجية الأولى في الحجر وعددها وجودتها (بدأ في v6.32.0: 6 صفوف pending_review من 41 رابطاً).

## قاعدة العمل
كل تقرير جديد يبدأ بتحديث قسمي "الحالة المؤكدة" و"بنود مفتوحة" في هذا الملف، ولا يكرر شرح ما هو ثابت أعلاه.

## تحديث v6.32.0 — عطل revive_error وإصلاح تقدّم sitemap
- العطل المؤكد من `ingest_logs` (آخر 3 تشغيلات): `fetched=40` و`inserted=0` كل مرة، والخطأ `revive_error: null value in column "published_at" of relation "listings" violates not-null constraint`.
- السبب: فرع إحياء الصف المرفوض كان يمرّر `published_at: null`، والعمود `NOT NULL` في جدول `listings`. وبقاء الخطأ في كل عنصر من الـ40 جعل الحلقة تعيد معالجة أول الروابط كل تشغيل.
- الإصلاح في `supabase/functions/auto-ingest/index.ts`:
  - `findExistingByUrl` يقرأ `published_at` للصف المرفوض.
  - عند الإحياء: `published_at` = القيمة الأصلية أو `now()` إن كانت فارغة/`null` (الدالة `resolvePublishedAt` في `supabase/functions/_shared/ingestCursor.ts`)، ولا يُرسل `null` أبداً.
  - الإدراج الجديد يضع `published_at = now()` دائماً (العمود `NOT NULL`).
  - تقدّم فعلي في sitemap: مؤشر `ingest_cursor` لكل مصدر يُحفظ في `app_config` (بلا هجرة SQL)، وكل تشغيل يبدأ بعد آخر رابط عالجه التشغيل السابق ويدور على القائمة.
  - العنصر المرفوض سابقاً الذي يبقى مرفوضاً لا يستهلك حد `MAX_PER_SOURCE` ولا يُحيا من جديد.
  - الروابط التي عُولجت سابقاً تُتخطى قبل احتساب حد الـ10، فتصل التشغيلات إلى بقية الروابط.
- الاختبار: `scripts/test-v6320-ingest.mjs` يثبت أن تشغيلين متتاليين يعالجان روابط مختلفة (10+10 بلا تكرار)، وأن 40 رابطاً تُغطى عبر التشغيلات، وأن الصف المُحيا لا يحمل `published_at` فارغاً.
- تشغيل الجلب مرة واحدة وتسجيل صف `ingest_logs` الجديد: `release/v6.32.0/INGEST_LOG_LAST.md` (يُنتَج عبر `.github/workflows/ingest-run-v6320.yml` بعد نجاح نشر الدالة).
- لا تغيير في الحجر: `auto_publish_paused = true` و`ingest_quarantine_mode = true`، ولا نشر ولا حذف ولا SQL جديد.
- نتيجة تشغيل الجلب مرة واحدة (سير العمل https://github.com/vipyemen1/ViPYemen/actions/runs/51839469562، HTTP 200، ok=true):
  - صف `ingest_logs` الجديد `b6e4ec2d-cc6a-43b5-b23f-6656688f0805` بتاريخ `2026-12-25T19:53:51.483+00:00`.
  - fetched=41، inserted=7 (revived=4)، pending=6، rejected=0، published=0، blocked=1، skipped_duplicate=15، error=null.
  - التقرير الكامل: `release/v6.32.0/INGEST_LOG_LAST.md` و`release/v6.32.0/INGEST_LOG_LAST.json` (الالتزام `df8f40e`).
