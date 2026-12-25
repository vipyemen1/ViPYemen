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
- نشر إصدار v6.32.0 إلى Releases وPages: اكتمل (التفاصيل في قسم «إصدار v6.32.0» أدناه).
- auto-update-deps: أُعيد تشغيله بعد الصلاحيات ونجح (التشغيل `51841117309`، وفتح PR #64).
- sitemap.xml: وُسّع إلى 13 قسماً + كل الإعلانات المنشورة تلقائياً (حالياً 0 منشور).
- العروض الترويجية من المستخدمين (بنود 4-10): مسودة الهجرة الكاملة في `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` بانتظار موافقة المالك قبل أي SQL.
- iOS: محظور لغياب حساب Apple Developer وشهاداته.
- برنامج سطح المكتب: بُني مثبّت Windows v6.32.0 وأُضيف إلى الإصدار مع SHA-256.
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

## إصدار v6.32.0 — الحزمة المتكاملة (2026-12-25)
- **الإصدار:** `6.32.0`، versionCode `6320000`، من الالتزام `fd48a43`.
- **سير الإصدار:** https://github.com/vipyemen1/ViPYemen/actions/runs/51844081088 — نجح بالكامل (Web + Android مستخدم + Android أدمن + Windows + Publish).
- **صفحة الإصدار:** https://github.com/vipyemen1/ViPYemen/releases/tag/v6.32.0 (منشور 2026-12-25T20:52:13Z).
- **الملفات وSHA-256 (كلها HTTP 200 من Releases):**
  - `vip-yemen-native.apk` — `083fac74962693582a1432afff8773b612066fec4dacab3a2d6e8b98e3fea566`
  - `vip-yemen-native-android-6.32.0.aab` — `febcbe62eea6e109e5307465be3cf1277ff191d56d27cdd97ee41efd6d7e8d65`
  - `vip-yemen-admin-v6.32.0.apk` — `2baff2d42de949f5188195f239e3da6ef45ac91092525c6029ee0bd836ae06af`
  - `vip-yemen-admin-v6.32.0.aab` — `3352ad403cfe275f786e2cc9d5c38dede547ed46d724b448de03e4472bd759a5`
  - `vip-yemen-desktop-v6.32.0.exe` — `44799c8a56938c56fd367cf5c07ae573106c9b446d59c24db87f60be007818a0`
  - `SHA256SUMS.txt`: https://github.com/vipyemen1/ViPYemen/releases/download/v6.32.0/SHA256SUMS.txt
- **التوقيع (APK/AAB للمستخدم والأدمن متطابقة):** SHA-256 `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`، SHA-1 `C6F7D4A709771EDC9BB190A6CB6E5B2955BD113F`، الحزم `com.vip.yemen` و`com.vipyemen.admin`.
- **سطح المكتب Windows:** `apps/windows-app` (Electron 33 + electron-builder 25، مثبّت NSIS x64). سير البناء: https://github.com/vipyemen1/ViPYemen/actions/runs/51842695769 — نجح.
- **auto-update-deps:** https://github.com/vipyemen1/ViPYemen/actions/runs/51841117309 — نجح وفتح https://github.com/vipyemen1/ViPYemen/pull/64.
- **sitemap.xml:** `scripts/generate-sitemap.mjs` يكتب 13 قسماً + إعلانات active وقت البناء. الملف الحي: https://vi-p-yemen.vercel.app/sitemap.xml (HTTP 200، 13 رابطاً، 0 إعلان منشور).
- **الخصوصية:** https://vi-p-yemen.vercel.app/privacy (HTTP 200)، وPages https://vipyemen1.github.io/ViPYemen/releases/ (HTTP 200).
- **بنود العروض 4-10:** لم يُنفَّذ أي SQL. النص الكامل للموافقة: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql`.
- **iOS:** لم يُبنَ؛ لا حساب Apple Developer ولا شهادات (`APPLE_CERTIFICATE_B64`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_PROVISIONING_PROFILE_B64`, `APPLE_TEAM_ID`).
- **الحجر والنشر:** `auto_publish_paused=true` و`ingest_quarantine_mode=true` كما هما، ولا إعلان منشور (active=0) ولا حذف.
