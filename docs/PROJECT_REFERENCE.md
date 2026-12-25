# مرجع مشروع ViP Yemen — لا يُعاد نقاش ما فيه إلا بقرار صريح من المالك

## الحالة المؤكدة
- الإصدار الحالي: `6.32.0` (package.json + native/app.json + apps/admin-app/app.json، versionCode 6320000). أعمال v6.33.0 منشورة على الويب ضمن نفس الإصدار (لم يُرفع رقم الإصدار).
- active = 8 (أول 8 إعلانات حراجية اجتازت بوابة الجودة v6.33.0 ونُشرت تلقائياً في 2026-12-25T21:40:54Z).
- pending_review: 34 (25 صنعاء أونلاين + 6 سكنك + 3 حراجية محجوزة لسعر شاذ). audit 2026-12-25T21:59:45Z: `release/v6.33.0/AUDIT_PENDING.md`.
- rejected: 184، archived: 210، blocked: 6.
- auto_publish_paused = true، ingest_quarantine_mode = true (لم يُغيَّرا).
- بوابة الجودة v6.33.0 إلزامية للنشر التلقائي: صورة صالحة + وصف حقيقي ≥40 حرفاً + عنوان عربي وصفي + سعر ضمن نطاق القسم والعملة (أو price=null وcurrency=null مع وصف قوي لوظائف/خدمات) + لا تكرار مع منشور قائم. المجتاز يُنشر، وغيره يبقى pending_review مع سبب الحجز.
- sitemap.xml الحي: 21 رابطاً (13 قسماً + 8 إعلانات منشورة) — https://vi-p-yemen.vercel.app/sitemap.xml.
- المصدر النشط الوحيد للجلب: حراجية https://hrajye.com/sitemap_opportunities.xml (لم يتغير).
- v6.34.0 (فحص فقط): محلل توظيف جاهز ومختبر (29 PASS) لمصادر HR Yemen وباب اليمن ووظائف الأمم المتحدة، ولم يُفعَّل أي مصدر جديد ولم يُدمج المحلل في auto-ingest. تفاصيل المصادر والطريقة والشروط: `release/v6.34.0/SOURCES_POLICY.md`.
- v6.34.0 تنظيف: سكربت تقرير تجريبي قراءة فقط `scripts/cleanup-dryrun-v6340.mjs` + سير `cleanup-dryrun-v6340.yml`؛ لا حذف ولا أرشفة تنفيذية قبل اعتماد المالك.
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
- بوابة الجودة v6.33.0: نُفّذت وطُبّقت على 11 حراجية معلّقة فقط (8 نُشرت، 3 بقيت في الحجر). النشر التلقائي للجديد في sync ما زال مغلقاً حتى اعتماد المالك نتيجة حراجية (`gate_auto_publish` غير مفعّل)؛ باقي المصادر لم تُلمس.
- sitemap.xml: 13 قسماً + 8 إعلانات منشورة = 21 رابطاً حياً.
- صفحة إعلان منشور بعنوان ووصف وOpen Graph وJSON-LD: تم توليد 8 صفحات ثابتة تحت `public/offer|job/<id>/index.html` وحيّة على Vercel.
- العروض الترويجية من المستخدمين (بنود 4-10): الهجرة معدّلة (قيد price/currency، إشعار آمن لا يُفشل الحالة، فئات مطابقة لأقسام المنصة) في `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql`، بانتظار موافقة المالك قبل أي SQL.
- iOS: محظور لغياب حساب Apple Developer وشهاداته.
- برنامج سطح المكتب: بُني مثبّت Windows v6.32.0 وأُضيف إلى الإصدار مع SHA-256.
- قرار المالك على نتيجة حراجية (8 منشور / 3 محجوز) مطلوب قبل تطبيق البوابة على صنعاء أونلاين وسكنك أو تفعيل النشر التلقائي للجديد.
- v6.34.0: تفعيل مصادر التوظيف الثلاثة بانتظار موافقة المالك على الشروط والحد الأدنى المنشور (انظر SOURCES_POLICY). وظائف الأمم المتحدة محظورة تشغيلياً حتى اعتماد ReliefWeb appname (API أعاد 403)؛ RSS محجوب في robots.
- v6.34.0: قائمة المصادر العقارية للاعتماد فقط (العقارية، سكنك، OpenSooq، عقار اليمن، حراجية، أراضي اليمن، الحراج اليمني) — لا تفعيل قبل قرار المالك؛ لا مصدر يمنح ترخيص إعادة نشر صريحاً.
- v6.34.0: مهام التنظيف الدوري (أرشفة المنتهي، كاش، صور يتيمة، تقارير الخطط المجانية) لم تُنفَّذ بعد؛ تقرير dry-run أول مطلوب قبل أي حذف. الرقابة الصارمة على الإعلانات اليدوية تحتاج هجرة RLS وعرضها قبل الموافقة. جرد الأنظمة الكامل واختبار كل نظام لم يُنجزا في هذه الدفعة.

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

## تحديث v6.33.0 — نشر مرحلي ببوابة جودة (2026-12-25)

### 1) التحقق من أسعار 3 إعلانات حراجية معلّقة
- جُلبت صفحات المصدر مباشرة (HTTP 200) وقُرئ سطر السعر، ثم طُبّق المحلل `detectPriceInfo`. النتيجة: المخزن مطابق للمصدر في الثلاثة ولا تصحيح مطلوب.
- جدول الأدلة الكامل: `release/v6.33.0/PRICES_VERIFICATION.md`.
  - سياره للبيع بحالة ممتازة — 50000 YER = «50000 ر.ي (قديم).» (hrajye.com/89/).
  - تصنيع افران البيتزا الحديثة — 14000 YER = «14000 ر.ي (جديد).» (hrajye.com/116/).
  - حبه للبيع 87المديل — 15000 SAR = «15000 ر.س.» (hrajye.com/112/).
- اختبارات تثبت الثلاثة: `scripts/test-v6330-gate.mjs` (PASS).

### 2) بوابة الجودة الإلزامية
- الكود: `publishGate()` في `supabase/functions/_shared/quality.ts`، ومدمجة في `supabase/functions/auto-ingest/index.ts` (مسار sync + إجراء `gate_pending`).
- الشروط الخمسة كلها إلزامية: صورة صالحة؛ وصف حقيقي ≥40 حرفاً؛ عنوان عربي وصفي؛ سعر ضمن نطاق القسم والعملة أو `price=null` مع `currency=null` ووصف قوي لوظيفة/خدمة؛ لا تكرار مع منشور قائم.
- النطاقات: jobs/real_estate/software حسب القسم، وe_marketing مع فئات vehicle/furniture/electronics الأكثر تشدداً. الحد الأدنى للسيارة 500,000 YER أو 20,000 SAR، وللأثاث 100,000 YER.
- الاختبارات: `scripts/test-v6330-gate.mjs` — 18 PASS تشمل: مجتاز يُنشر (active)، سعر شاذ يُحجز (3 حالات)، بلا صورة يُحجز، وصف قصير يُحجز، price=null مع عملة يُحجز، مكرر يُحجز، وإعادة تشغيل الـ11 الحراجية = 8 نشر + 3 حجز.
- النشر التلقائي عبر البوابة في sync مغلق في هذه المرحلة (`gate_auto_publish` غير مفعّل و`gate_publish` غير مرسل) كي يبقى الحجر على بقية المصادر إلى أن يعتمد المالك نتيجة حراجية؛ إجراء `gate_pending` هو التشغيل الأول المضبوط.

### 3) أول تشغيل على الـ11 حراجية المعلّقة
- التشغيل الناجح: https://github.com/vipyemen1/ViPYemen/actions/runs/51852004748 (workflow «Apply Quality Gate to Hrajye Pending v6.33.0»).
- التقرير التفصيلي بجدول كل إعلان وكل شرط والقرار: `release/v6.33.0/GATE_HRJYE_REPORT.md` و`.json`.
- النتيجة: فُحص 11 — نُشر 8 (`active`) — بقي 3 في `pending_review` لأن السعر خارج النطاق (سيارة 50,000 YER، سيارة 15,000 SAR، فرن 14,000 YER).
- ملاحظة تشغيلية: التشغيل الأول (51851474115) نُشر فيه 8 ثم أعادها سير `reprocess_pending` القديم إلى pending_review بسبب تزامن؛ أُزيل trigger التزامن من `reprocess-pending-v6316.yml` (وأيضاً من `ingest-run-v6320.yml`) وأُعيد التشغيل بنجاح. لا حذف ولا تغيير على أي صف من صنعاء أونلاين أو سكنك.
- تدقيق ما بعد النشر (2026-12-25T21:59:45Z): active=8، pending_review=34 (25 صنعاء أونلاين + 6 سكنك + 3 حراجية)، rejected=184، archived=210، blocked=6 — `release/v6.33.0/AUDIT_PENDING.md`.
- `auto_publish_paused=true` و`ingest_quarantine_mode=true` كما هما.

### 4) التحقق الحي بعد النشر
- sitemap.xml الحي: https://vi-p-yemen.vercel.app/sitemap.xml — HTTP 200، 21 رابطاً = 13 قسماً + 8 إعلانات منشورة (روابطها كلها HTTP 200).
- صفحة إعلان حية (مثال): https://vi-p-yemen.vercel.app/offer/357f1699-f7b9-4033-98f5-667a0bff896e — HTTP 200، العنوان والوصف في `<title>` و`meta description` و`og:title/og:description/og:url/og:image`، وبيانات منظمة `application/ld+json` من نوع Product مع السعر 265 USD، وعنوان ظاهر `<h1>`.
- الصفحات الثابتة الثمانية مولّدة في `public/offer/.../index.html` و`public/job/.../index.html` عبر سير «SEO Listing Pages v6.33.0» (التشغيل 51853223251 الذي أنتج الالتزام `90db352`، ثم التشغيل 51853796137 بعدها)؛ سجل التوليد: `release/v6.33.0/LISTING_PAGES_LOG.txt` (listings=8، wrote 8).
- نشر Vercel للإنتاج (8472ae4): https://github.com/vipyemen1/ViPYemen/deployments — الحالة success. (فشل بناء Vercel سابقاً عند وضع مولّد الصفحات داخل أمر البناء؛ أُعيد الأمر إلى وضعه السابق وبقي التوليد عبر سير SEO.)
- الصفحة الرئيسية للتطبيق ما زالت SPA، والصفحات الثابتة تُحمّل نفس هيكل التطبيق مع وسوم SEO في الـ`<head>`.

### 5) تعديل مسودة هجرة العروض الترويجية (لم تُنفَّذ)
- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` — بانتظار موافقة المالك، ولم يُنفَّذ أي SQL.
- أُضيف قيد `user_promotions_price_currency_check check (price is not null or currency is null)`.
- دالة `notify_user_promotion_result`: تتخطى عند `user_id is null`، والإدخال محمي بـ `exception when others` مع `raise warning` فلا يُفشل تحديث الحالة أبداً، والأعمدة تطابق جدول `public.notifications` الفعلي (title, message, category, target_type, target_user_id, payload).
- فئات العروض: أقسام المنصة الفعلية هي jobs، real_estate، emarket (يُخزَّن e_marketing/emarket)، software، offers؛ وُسّع القيد ليقبل `jobs, real_estate, e_marketing, emarket, software, offers, general`.

## تحديث v6.34.0 — مصادر توظيف وعقارات وتنظيف تجريبي (2026-12-25، فحص فقط)

### 1) مصادر التوظيف — فحص قبل التفعيل
- HR Yemen: https://yemenhr.com/jobs — HTML مُخدَّم من السيرفر (لا API/RSS؛ sitemap أعاد HTTP 500). robots: `Allow: /` و`Crawl-delay: 3`. الشروط لا تمنح إعادة نشر كامل؛ المنشور: المسمى والجهة والمدينة والموعد ورابط التقديم + ملخص قصير.
- باب اليمن: https://al-yemen.com/jobs/ — الملف الرسمي المنظّم `https://al-yemen.com/jobs/llms-full.txt` (HTTP 200؛ 1,052,397 بايت؛ حقول: Company, Location, Type, Deadline, Summary, Apply, Page). robots يسمح وينشر الملفات للاستخدام الآلي. لا صفحة شروط (404)؛ الحد الأدنى المنشور فقط، ولا مساس بالمؤرشفة.
- وظائف الأمم المتحدة: ReliefWeb API `https://api.reliefweb.int/v2/jobs` أعادت 403 لأن appname غير معتمد؛ RSS محجوب في robots. UN Careers بلا API/RSS. محظور تشغيلياً حتى اعتماد ReliefWeb appname.
- المحلل: `supabase/functions/_shared/jobs.ts` يستخرج المسمى، الجهة، المدينة، نوع الدوام، آخر موعد، رابط التقديم، الوصف؛ يكشف المنتهي (expired) فيُحجز/يُؤرشف ولا يُنشر؛ مفتاح تكرار `مسمى مطبَّع|جهة مطبَّعة` بين المصادر الثلاثة؛ رسالة تليجرام موحدة.
- الاختبارات: `scripts/test-v6340-jobs.mjs` — 29 PASS على عينات حقيقية محفوظة في `release/v6.34.0/fixtures/`.
- **لم يُفعَّل أي مصدر، ولم يُعدَّل auto-ingest، ولم تُنشر إعلانات جديدة.** الجدول والشروط الكاملة: `release/v6.34.0/SOURCES_POLICY.md`.

### 2) المصادر العقارية — قائمة للاعتماد فقط
- الجدول الكامل في `release/v6.34.0/SOURCES_POLICY.md` (العقارية 7,270 إعلاناً؛ سكنك 104؛ OpenSooq 1,960؛ عقار اليمن 171؛ حراجية؛ أراضي اليمن؛ الحراج اليمني).
- الخلاصة: لا منصة تمنح ترخيص إعادة نشر صريحاً؛ OpenSooq يحجب آلياً؛ لا تفعيل قبل موافقة المالك. معيار الاكتمال الإلزامي (صور حقيقية 3+، سعر، مدينة وحي، نوع وغرض، مساحة، تواصل، وصف 60+، تاريخ ≤30 يوماً) لم يُنفَّذ بعد.

### 3) التنظيف الدوري — تقرير تجريبي فقط
- `scripts/cleanup-dryrun-v6340.mjs`: قراءة فقط — إحصاء الحالات، مرشحات الأرشفة (انتهى الموعد أو بلا تحديث 60 يوماً)، وسجلات أقدم من 90 يوماً؛ يكتب `release/v6.34.0/CLEANUP_DRY_RUN.md/.json`. لا حذف ولا أرشفة فعلية.
- غير مقيس حالياً: حجم القاعدة والتخزين والصور اليتيمة (يحتاج SQL/RPC أو Storage API).
- سياسة التنظيف الكاملة (أرشفة يومية، كاش، احتفاظ 90 يوماً، حماية الخطة المجانية، dry-run قبل أول تنفيذ) مطبقة كسياسة في هذا القسم وتنتظر تنفيذاً بعد اعتماد المالك.

### 4) الرقابة على الإعلانات اليدوية (لم تُنفَّذ بعد)
- القاعدة: كل إعلان يدوي يدخل `pending_review` ولا يظهر علناً قبل اعتماد الأدمن. التنفيذ الكامل (RLS test، دورة الحالات، أدوات الأدمن، سجل الرقابة، الاختبار الحي) يحتاج هجرة SQL تُعرض للمالك أولاً — لم تُعرض بعد في v6.34.0.

### 5) جرد واختبار الأنظمة
- لم يُنجز جرد كامل جديد لكل الأنظمة في v6.34.0. المثبت سابقاً: ازدواجية في مستودعين (Supabase + Convex)، الأنظمة المؤكدة بالاختبارات: مصدر التوظيف HTML، العقارات سكنك/صنعاء أونلاين/حراجية، بوابة الجودة (18 PASS)، صفحات SEO، sitemap، التوثيق عبر GitHub Pages. بقية الأنظمة غير مختبرة في هذه الدفعة.
