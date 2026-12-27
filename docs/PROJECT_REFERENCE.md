# مرجع مشروع ViP Yemen — لا يُعاد نقاش ما فيه إلا بقرار صريح من المالك

## الحالة المؤكدة
- الإصدار الحالي: `6.36.1` (الإصدار الذهبي المتكامل — 2026-12-27، versionCode 6360001 لجميع التطبيقات). أعمال v6.32.0–v6.40.0 منشورة على الويب.
- إصدار v6.36.1: iOS build #15 نجح على macos-15 (arm64) في 28د56ث؛ أصول الإصدار تُنشر عبر `.github/workflows/release.yml` (Android APK/AAB للمستخدم والأدمن، Windows NSIS، iOS، PWA/المصدر، SHA256SUMS).
- active = 61 بعد v6.40.0 (59 قبل تشغيل العقارية + إعلانان اجتازا المعيار الثماني نُشرا 2026-12-26T02:22Z) — تقرير v6.40.0: `release/v6.40.0/ALAQQARYA_REPORT.md`.
- pending_review = 20 (12 قبل العقارية + 8 محجوزة من العقارية لنقص الصور: 1 أو 2 بدل 3). rejected: 185، archived: 210، blocked: 6 (لقطة التنظيف 2026-12-26T02:20Z قبل نشر إعلانَي العقارية).
- auto_publish_paused = false (قرار المالك للإبقاء على النشر الآلي لتليجرام حياً)، ingest_quarantine_mode = true.
- بوابة الجودة v6.33.0 إلزامية للنشر التلقائي: صورة صالحة + وصف حقيقي ≥40 حرفاً + عنوان عربي وصفي + سعر ضمن نطاق القسم والعملة (أو price=null وcurrency=null مع وصف قوي لوظائف/خدمات) + لا تكرار مع منشور قائم. المجتاز يُنشر، وغيره يبقى pending_review مع سبب الحجز.
- sitemap.xml الحي: 21 رابطاً (13 قسماً + 8 إعلانات منشورة) — https://vi-p-yemen.vercel.app/sitemap.xml.
- المصدر النشط الوحيد للجلب: حراجية https://hrajye.com/sitemap_opportunities.xml (لم يتغير).
- v6.34.1: بوابة الجودة مصلحة — عنوان بلا كلمة عربية يُحجز؛ نطاقات الأسعار حسب القسم الفرعي (خدمات/تصنيع لها نطاق مستقل)؛ معيار العقارات الأشد (8 بنود) طُبّق على سكنك. الإعلانات المنشورة الثمانية لم تُسحب، وميني كوبر بقي منشوراً بقرار المالك.
- v6.34.0 (فحص فقط): محلل توظيف جاهز ومختبر (29 PASS) لمصادر HR Yemen وباب اليمن ووظائف الأمم المتحدة، ولم يُفعَّل أي مصدر جديد ولم يُدمج المحلل في auto-ingest. تفاصيل المصادر والطريقة والشروط: `release/v6.34.0/SOURCES_POLICY.md`.
- v6.40.0 تنظيف: dry-run كامل قراءة فقط `scripts/cleanup-dryrun-v6400.mjs` + `release/v6.40.0/CLEANUP_DRY_RUN.md` (لا أرشفة ولا حذف ولا جدولة). v6.34.0 هو النسخة الأولى `scripts/cleanup-dryrun-v6340.mjs`.
- v6.35.0 (ليس إطلاقاً): معايير الإصدار الذهبي v7.0.0 وحالة كل شرط في `release/v6.35.0/GOLDEN_RELEASE_V7_CHECKLIST.md`؛ لم يُعلن v7.0.0. هجرة العروض والرقابة الصارمة في `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` **نُفذت** في v6.40.0 بموافقة المالك («معتمد نفّذ») عبر Management API (HTTP 201). اختبار حي: 7 فحوص PASS وفحص واحد FAIL (v6.40.0) — حماية الحقول الإدارية (`guard_user_promotion_update`) لم تمنع المستخدم بسبب `current_user` داخل security definer. ثم «معتمد نفّذ» في v6.40.1: نُفّذ `release/v6.40.0/GUARD_FIX_DRAFT.sql` كما هو (HTTP 201) وأُعيد الاختبار live: 5/5 PASS — user admin fields HTTP 400 (3)، title HTTP 200، service_role HTTP 200. التقرير: `release/v6.40.0/GUARD_FIX_LIVE_REPORT.md` (GitHub Issue #66).
- Workflow permissions في GitHub: Read and write + السماح بإنشاء طلبات الدمج (مفعّلة ومحفوظة).
- سياسة الخصوصية حية: https://vi-p-yemen.vercel.app/privacy

## إصدار v6.36.1 — الإصدار الذهبي المتكامل (2026-12-27)
- ملاحظة: الوسم `v6.36.0` أُنشئ لمحاولة بناء توقفت قبل التوقيع لغياب GitHub Secret باسم `ANDROID_KEYSTORE_B64`؛ لم يُنشر لها Release. بعد إضافة السر نُفّذ الإصدار الذهبي النهائي بالرقم `6.36.1` (versionCode `6360001`) وبنفس مفتاح التوقيع الرسمي.
- **المرحلة 1:** دمج PR #95 وإزالة المفتاح من main؛ إصلاح `scripts/release-guard.mjs` (يقبل `.exe` ومجلد `release-assets`، حد 120MB/ملف و600MB إجمالي)؛ توحيد الأرقام عبر `scripts/sync-version.mjs`؛ iOS على `macos-15` بمعمارية arm64 واحدة وتخزين CocoaPods/Pods — البناء التجريبي #15 نجح: محاكي 12د32ث + جهاز Release 12د52ث = 28د56ث؛ تحديث 45 سير عمل إلى إجراءات Node 24؛ تحقق حي: Vercel وSupabase يعملان ببيانات حقيقية، Render يحتاج إعادة نشر من لوحته (غير متاح من المستودع).
- **المرحلة 2:** Dependabot لكل الحزم (npm: الجذر/native/admin/windows، GitHub Actions، Docker)؛ دمج تلقائي لـ patch/minor فقط بعد CI كامل عبر `dependabot-auto-merge.yml` (يعمل بعد `workflow_run`)؛ major يبقى PR للمراجعة؛ استبعاد Dependabot/major من `auto-merge-release` و`release-on-pr-merge` وعكس التحديثات الكبيرة المدمجة خطأً (#102، #103، #107).
- **المرحلة 3:** مطابقة تطبيق الأدمن مع 21 قسماً في لوحة الويب؛ أُضيف في قسم المطور: إعدادات التواصل والاجتماعية، تغيير كلمة المرور، متاجر التطبيقات `appStores`، إصدارات `releases`، المالية `finance`، الدفعات `payments`، الخزنة `secure_docs`، قياسات الاستخدام والتنظيف، حالة `mirror_cursor`؛ وفي الكنترول: تشغيل المطابقة وقبول/رفض الاقتراحات وإضافة تقييمات جهات العمل وإعادة الحساب؛ وفي العقود: `voice_url` والاستعادة من الأرشيف. كلها بنفس جداول Supabase وسياسات RLS.
- **ملحق المرحلة 3 — التحكم الكامل بالإعلانات والعروض (2026-12-27):** أُضيف `src/components/admin/AdminListingsControl.tsx` ويُعرض أعلى قسم «إدارة الإعلانات والعروض» في الويب، وتبويب «التحكم الكامل» داخل `apps/admin-app/screens/PromotionsScreen.js`. الوظائف تشترك في الجداول نفسها: `listings` (كل الأقسام)، `app_config.commission_rates`، `finance_entries`، `admin_audit_logs` عبر RPC `admin_audit`، و`notifications` لصاحب الإعلان. لا هجرة SQL جديدة؛ حالات الإيقاف المؤقت تستخدم `archived` + `fields.paused=true`، والتمييز/التثبيت `fields.featured`/`fields.pinned`، والرفض `status=rejected` + `admin_note` (السبب)، وتجاوز العمولة `fields.commissionOverride`.
- **التنظيف الدوري:** `auto-cleanup-lifecycle.yml` (كل 30د)، `auto-cleanup-platform.yml` (يومياً 02:00 UTC)، `auto-cleanup-storage.yml` الجديد (يومياً 03:30 UTC: `prune-releases.mjs` + `prune-supabase.mjs`)، وcron قاعدة البيانات كل 10د لدورة الإعلانات. السياسات: إبقاء آخر 8 إصدارات والإصدار الحالي، حذف المسودات الأقدم من ساعة وآثار البناء الأقدم من 7 أيام، حذف `event_warehouse` الأقدم من 180 يوماً وأجيال الكاش القديمة فقط، وعدم حذف الإعلانات المجلوبة. حدود الخطة المجانية محفوظة لأن أكبر المستهلكين (الإصدارات/الآثار/المخزن) تُقلَّم يومياً.
- **أسماء الأسرار في مسارات العمل:** `ANDROID_KEYSTORE_B64`، `ANDROID_KEY_ALIAS` أو `KEYALIAS`، `STOREPASSWORD`، `KEYPASSWORD`؛ لا مراجع `VIP_*` في الكود أو مسارات العمل.
- **المرحلة 4:** الإصدار `6.36.1` (versionCode `6360001`)؛ سير `release.yml` ينتظر iOS ضمن النشر؛ أصول الإصدار: APK وAAB للمستخدم، APK وAAB للأدمن، مثبّت Windows NSIS، بناء iOS (محاكي + IPA غير موقّع)، PWA/المصدر، `SHA256SUMS.txt`، وثائق المتاجر في `store/v6.36.1/`، وآلية الإصدار في `docs/RELEASE-PROCESS.md`. بصمة التوقيع: SHA-256 `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`. تقرير المراحل: `docs/PHASE-1-2-3-REPORT-2026-12-27.md` و`docs/PHASE-4-REPORT-2026-12-27.md`.

## قرارات نهائية لا تُناقش
1. لا حذف لأي إعلان مجلوب أبداً؛ الرفض والأرشفة فقط. (استثناء v6.35.0 بموافقة المالك: حذف الإعلان اليدوي المخالف/المزعج فقط بقرار أدمن مسجل السبب وفي سجل رقابة غير قابل للتعديل.)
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

## تحديث v6.34.1 — إصلاح البوابة وتطبيقها على صنعاء أونلاين وسكنك (2026-12-25)

### 1) إصلاح فحص العنوان
- لماذا اجتاز «MINI Cooper 2013» سابقاً؟ لأن العنوان الكامل لم يكن إنجليزياً صرفاً بل `MINI Cooper 2013 | ميني كوبر 2013 | أناقة بريطانية بطابع مميز`، وكان الفحص القديم يقبل أي حرف عربي واحد في العنوان.
- الإصلاح: `titleIsArabicDescriptive` يشترط الآن كلمة عربية حقيقية (حرفان عربيان متتاليان على الأقل). الموديلات والأرقام مسموحة داخل عنوان عربي.
- اختبارات: «MINI Cooper 2013» يُحجز، «ميني كوبر 2013» يجتاز، والعنوان المختلط يجتاز — `scripts/test-v6341-gate.mjs` (PASS).

### 2) نطاقات الأسعار بعد المعايرة (للاعتماد)
| الفئة | YER | SAR | USD |
|---|---|---|---|
| سيارات | 500,000–1,000,000,000 | 20,000–200,000,000 | 1,500–20,000,000 |
| أثاث | 100,000–1,000,000,000 | 1,000–200,000,000 | 100–20,000,000 |
| إلكترونيات | 3,000–1,000,000,000 | 50–100,000,000 | 10–5,000,000 |
| خدمات/تصنيع (جديد) | 5,000–5,000,000 | 50–500,000 | 10–500,000 |
| عقارات (قسم) | 50,000–50,000,000,000 | 2,000–200,000,000 | 5,000–200,000,000 |
| عقارات (معيار سكنك الأشد) | 3 صور + حي + نوع + غرض + مساحة + تواصل + وصف 60+ + تاريخ ≤30 يوماً | | |
- «تصنيع افران البيتزا» 14,000 YER صار ضمن نطاق الخدمات/التصنيع، لكن الثلاثة المحجوزة من v6.33.0 لم تُعد فحصاً التزاماً بقرار المالك، والمنشورة الثمانية لم تُسحب.

### 3) نتيجة التطبيق المرحلي
- صنعاء أونلاين (البوابة المصلحة، 5 شروط): فُحص 25 — نُشر 20 — بقي 5 (`السعر مفقود لكن العملة غير فارغة`).
- سكنك (معيار العقارات الأشد): فُحص 6 — نُشر 0 — بقي 6 (نقص المساحة و/أو التواصل و/أو تاريخ النشر).
- الحالات بعد التشغيل: `active=28`, `pending_review=14`, `rejected=184`, `archived=210`, `blocked=6`. `auto_publish_paused=true` و`ingest_quarantine_mode=true` كما هما.
- التشغيل: https://github.com/vipyemen1/ViPYemen/actions/runs/51858589244 — الجدول الكامل لكل إعلان وشرطه وقراره: `release/v6.34.1/GATE_SOURCES_REPORT.md`.
- ميني كوبر بقي منشوراً بقرار المالك (لم يُسحب).

### 4) غير منفذ في v6.34.1
- تفعيل HR Yemen وباب اليمن: لم يُدمج المحلل في auto-ingest ولم يُشغّل أول 10 لكل مصدر؛ بانتظار التنفيذ.
- الوظائف: الأمم المتحدة محظورة حتى اعتماد ReliefWeb appname (API 403) ولا كشط بديل.
- العقارية: معيار الاكتمال الثماني مبرمج ومختبر في البوابة (`strictRealEstate`)، لكن أول تشغيل 10 من العقارية لم يُنفذ.
- التنظيف: لم يُصلح عدّ ingest_logs ولم يُقس حجم القاعدة/التخزين/الصور اليتيمة؛ لا تنفيذ فعلي.
- هجرة العروض والرقابة الصارمة: لم تُعدل المسودة بعد (needs_edit + سجل رقابة + الفئات الفعلية + سياسة الحذف).
- جرد الأنظمة الكامل: لم يُنجز.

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

## تحديث v6.35.0 — معايير الإصدار الذهبي v7.0.0 (مسودة، ليس إطلاقاً)

- v6.34.x إصدار مرحلي جزئي ولا يُسمى نهائياً ولا ذهبياً. v7.0.0 لا يُعلن إلا بتحقق كل الشروط وموافقة المالك الصريحة على تقرير الإصدار.
- جدول الشروط السبعة وحالتها: `release/v6.35.0/GOLDEN_RELEASE_V7_CHECKLIST.md`.
- الحالة المختصرة: بوابة حراجية/صنعاء مطبقة (28 منشوراً)، سكنك 0/6، التوظيف لم يُفعّل، العقارية لم تُفعّل، الرقابة اليدوية مسودة، التنظيف dry-run أول فقط، الجرد لم ينجز، بناء v7.0.0 لم يُجرَ. لذلك **v7.0.0 غير جاهز**.
- الأقسام الفعلية من الكود: `/jobs`، `/real-estate`، `/emarket` (e_marketing|emarket)، `/software`، `/offers`، مع `general` احتياطياً.
- مسودة الهجرة v6.35.0 في `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql`: أضيفت `needs_edit`، جدول `moderation_audit_log` غير قابل للتعديل (trigger يرفض update/delete)، trigger رقابة على `listings`، دالة `delete_manual_listing` ترفض المجلوب وتتطلب سبباً، RLS للمعلّق، وإشعار needs_edit. لم تُنفَّذ ولم تُختبر حياً.

## تحديث v6.36.0 — معايرة البوابة ومسودة الرقابة
- v6.36.0 معايرة معتمدة في `quality.ts`: أثاث YER 10,000–30,000,000؛ سيارات حتى 300,000,000؛ إلكترونيات حتى 50,000,000؛ خدمات 5,000–5,000,000 كما هي؛ عقارات نطاقان (إيجار من 20,000 YER، بيع من 5,000,000 YER) مع SAR/USD. العملة تصير null تلقائياً عند غياب السعر. اختبارات v6.34.1 وv6.33.0 وv6.34.0 ALL PASS.
- مسودة الهجرة v6.36.0: trigger رقابة على user_promotions؛ منع ازدواج سجل الحذف اليدوي؛ استثناء auto_ingest من السجل؛ أعمدة origin/admin_note/image_url/fields/updated_at مثبتة من المخطط؛ trigger يمنع المستخدم من تغيير listing_id والحقول الإدارية ويقصر الحالة على needs_edit→pending_review. لم تُنفذ.
- المتبقي: تفعيل التوظيف، العقارية، التنظيف والقياسات، جرد الأنظمة، تحقق حي من العشرين، عينة سكنك JSON-LD. v7.0.0 غير جاهز. التفاصيل `release/v6.36.0/REPORT.md`.

## تحديث v6.36.0 — إغلاق الدفعة (نتائج 2026-12-25)
- نشر auto-ingest: التشغيل 51862038860 انتهى success (commit d7775ef). إعادة تشغيل البوابة عبر gate-sources-v6341: التشغيل 51862089212 فشل، ثم أُصلح التسجيل وأُعيد التشغيل 51863805441 (نجح مع خطأ في سطر الملخص بعد كتابة التقرير).
- نتيجة إعادة فحص صنعاء: فشلت إعادة الفحص بـ HTTP 500 من قاعدة البيانات: `QUALITY_GATE: السعر أو عبارة «عند التواصل» صراحة` عند محاولة نشر 493022aa (عمارة خيالية للبيع في حدة رقم 685). السبب: trigger البوابة في القاعدة (هجرة 20261223000000_v6311_quality_gate.sql) ما زال يرفض نشر عقار بلا سعر حتى لو طُبعت العملة null. لم يُنشر أي من الخمسة؛ بقيت الحالات active=28، pending_review=14. الحل يحتاج تعديل trigger القاعدة بهجرة جديدة، ولا يُنفذ SQL قبل اعتماد المالك.
- سكنك: عينة JSON-LD الخام من https://sakank.com/ar/property/SA-5FC947 فيها name/description/datePosted/image/offers/address/provider، ولا يوجد فيها حقل هاتف، والمساحة مكتوبة داخل الوصف («المساحة: لبنتين حُر»)، والهاتف موجود في HTML الصفحة (wa.me/967785666601) وليس في JSON-LD. الاستخراج الحالي لا يقرأ الوصف للاستخراج ولا HTML، ولذلك يدّعي نقص المساحة والتواصل وتاريخ النشر رغم وجود datePosted في JSON-LD. الحكم: نقص استخراج في المقام الأول، وليس نقص مصدر كامل. إعادة فحص الستة: فُحص 6، نُشر 0، بقي 6 بنفس أسباب الحجز.
- التحقق الحي: sitemap.xml يعيد 21 رابطاً فقط (13 قسماً + 8 إعلانات قديمة) ولا يتضمن أي من الـ20 المنشورة من صنعاء أونلاين؛ الصفحات الثلاث المفحوصة (bdaeb83a، d539c247، 44b57120) تعيد HTTP 200 وفيها 2 application/ld+json. تليجرام: 28 من 28 صفاً نشطاً عليها telegram_message_id وtelegram_published_at (أُرسلت فعلاً).
- مسودة SQL v6.36.0 بانتظار «معتمد نفّذ». v7.0.0 غير جاهز.

## تحديث v6.37.0 — تدقيق منشورات تليجرام (2026-12-25)
- المصدر: كل منشورات الفلل برقم 772855446 وبسعر 1,400,000 USD من **صنعاء اونلاين** (`source_id` b4f84132-4ad3-4e3f-b630-1b0f632a9876، https://sanaaonline.net/rss.xml). المصدر أُنشئ 2026-12-20T20:31:52Z وسُجلت جلب له في ingest_logs منذ 19:53Z؛ الإعلانات أُنشئت 2026-12-20T21:26Z. ليس من العقارية.كوم ولا سكنك؛ تقارير «العقارية لم تُشغَّل» و«سكنك محجوزة» كانت عنهما فقط.
- التناقض: البوابة نشرت 20 إعلاناً من صنعاء في 2026-12-25T22:38Z (تقرير v6.34.1)، ثم أرسلها **automation-worker** إلى القناة في 23:08:33–23:09:17Z (message_id 181–200؛ telegram_health.method = telegram_publish). auto-ingest المباشر معطل (DIRECT_PUBLISH_ENABLED=false) وauto_publish_paused لا يوقف worker. المصدر حالياً is_active=false في ingest_sources.
- الإعلانان بسعر 1,400,000 USD ونفس الهاتف: `31142f7a` (2 فلل قصور مع مسابح للبيع في الاصبحي، 30 لبنة، blog-post.html) و`4e89a0e3` (2 فلل مع مسابح للبيع في حدة، 24 لبنة، blog-post_14.html) — عنوان ووصف متشابهان جداً فمرّا لأن كشف التكرار القديم كان يفحص تطابق العنوان/الوصف الحرفي فقط.
- v6.37.0: أضيف كشف تكرار قريب في quality.ts (نفس الهاتف + فرق سعر ≤5% + تشابه عنوان ≥0.65 ووصف ≥0.7 أو احتواء عنوان)، وطُبق في sync وgate_pending وautomation-worker وtelegram-admin؛ المكرر يُحجز pending_review ولا يُنشر. اختبار v6370: من بين آخر 20 زوج مكرر واحد فقط، و0 بلا صورة.
- صيغة تليجرام الجديدة `_shared/telegramFormat.ts`: sendPhoto بالصورة أولاً ثم caption؛ الوصف المقطوع ينتهي بـ«…»؛ السعر بفواصل (1,400,000 USD)؛ زر رئيسي «فتح الإعلان على ViP Yemen» وزر ثانوي «المصدر الأصلي»؛ وعند فشل الصورة sendMessage. طُبقت في automation-worker وtelegram-admin وauto-ingest. اختبارات v6370 وv6341 وv6330 وv6340 ALL PASS.
- لم يُحذف أي منشور قناة أو إعلان. التقرير الكامل لآخر 20 منشوراً وسجلات الجلب: `release/v6.37.0/telegram_audit.md`.

## تحديث v6.38.0 — إصلاحات حية (2026-12-26)
- sitemap: سكربت البناء `scripts/generate-sitemap.mjs` يولّد `public/sitemap.xml` من كل صفوف active تلقائياً وقت كل بناء. بعد النشر الحي: 13 قسماً + 28 إعلاناً نشطاً = 41 رابطاً، ومنها العشرون من صنعاء (مثل 592f3fef و197060b8 و7176f9b3). بعد نشر إعلان سكنك الجديد يصبح العدد 42 عند البناء التالي.
- سكنك: `extract.ts` صار يقرأ المساحة من الوصف («لبنتين» ← «2 لبنة»)، والهاتف من wa.me في HTML حتى لو كان في قائمة أرقام القوالب (785666601)، وتاريخ النشر من datePosted، ويطبع YER OLD إلى YER. أُعيد فحص الستة (reprocess + gate_pending strict_real_estate): نُشر 1 (بيت للبيع في ذمار 48 مليون، id 2e5d59f5-a6c3-42e9-bae6-c3018d85f043، active، هاتف +967785666601) وأُرسل لتليجرام مرة واحدة (message_id 201) عبر automation-worker. بقي 5 pending_review: 3 شقق ناقصة المساحة، وأرض أبين سعرها 12,000 SAR خارج النطاق وأقدم من 30 يوماً، وأرض ذمار بلا مساحة وأقدم من 30 يوماً.
- تكرار: كشف التكرار القريب (نفس الهاتف + فرق سعر ≤5% + تشابه عنوان ≥0.65 ووصف ≥0.7 أو احتواء عنوان) مطبق في sync وgate_pending وautomation-worker وtelegram-admin، والمكرر يُحجز pending_review بملاحظة duplicate_suspect/تشابه. تقرير الـ28 النشطة القديمة: زوج مكرر واحد فقط (4e89a0e3 و31142f7a بسعر 1.4M). لا حذف.
- صيغة تليجرام: sendPhoto بالصورة أولاً، سعر بفواصل، وصف مقتطف ينتهي بـ«…» دون قطع وسط كلمة، زر رئيسي لصفحة الإعلان على المنصة وزر ثانوي للمصدر. منشور سكنك الجديد 201: https://t.me/Vipyemen/201 ، صفحته https://vi-p-yemen.vercel.app/property/2e5d59f5-a6c3-42e9-bae6-c3018d85f043 (HTTP 200 وفيها JSON-LD).
- الخمسة المحجوزة من صنعاء تبقى pending_review؛ بوابة القاعدة لم تُضعف (QUALITY_GATE ما زال يمنع نشر عقار بلا سعر).
- SQL: استثناء service_role من guard_user_promotion_update (نُفّذ في v6.40.1، HTTP 201)؛ تحويل FK سجل النشر من cascade إلى restrict (لم يُنفذ).

## تحديث v6.39.0 — التوظيف: تحقيق التوقف، الدمج، أول تشغيل حي (2026-12-26)

### 1) سبب توقف HR Yemen وباب اليمن (دليل Git وسجلات)
- سجل Git: المحلّل أُضيف في `ccd6035` (v6.34.0) كـ«فحص فقط» ولم يُدمج في auto-ingest. مصدرا التوظيف في `ingest_sources` كانا `is_active=false` أو بلا feed فعلي (Yemen HR: sitemap HTTP 500، آخر شغل قديم 2026-12-20؛ باب اليمن: feed RSS قديم بـ11 عنصراً فقط). لم يكن هناك إطفاء حديث ولا كسر محلل — المصدران لم يُجدولا أصلاً.
- آخر جلب ناجح قبل v6.39.0: HR Yemen عبر sitemap فشل (HTTP 500) فلا نشر؛ باب اليمن RSS بـ11 عنصراً من 2026-12-20 لم ينشر وظائف (كل الإعلانات النشطة كانت عقارات/حراج). أول نشر فعلي للوظائف حدث في v6.39.0.

### 2) الدمج والتفعيل
- `auto-ingest` إجراء جديد `jobs_sync`: HR Yemen (قائمة `/jobs` ثم صفحة كل وظيفة مع Crawl-delay 3 ثوانٍ) وباب اليمن (الملف الرسمي `llms-full.txt`).
- بوابة وظائف خاصة في `_shared/jobs.ts`: لا تشترط سعراً ولا صورة؛ المطلوب مسمى وجهة ومدينة وموعد غير منتهٍ ورابط تقديم وملخص عربي قصير 40+ حرفاً وإسناد مصدر، مع كشف تكرار برابط التقديم ومفتاح «مسمى مطبّع|جهة مطبّعة».
- لموافقة بوابة القاعدة (تتطلب عنواناً عربياً): العنوان الأجنبي يُتركب كـ«وظيفة {المسمى} لدى {الجهة} — {المدينة}»، والملخص العربي لا يكرر العنوان.
- مفتاح `auto_publish_paused` موحّد: يوقف `auto-ingest` (يرجع paused بلا جلب) و`automation-worker` (لا يحجز مهاماً). اختبار حي: إيقاف ثم استئناف بلا فقدان أي إعلان (active قبل/بعد متساويان).
- جدولة: خطوة jobs_sync في `auto-ingest-cron.yml` كل 30 دقيقة بحد 10 لكل مصدر.

### 3) أول تشغيل حي (10 لكل مصدر)
- التشغيل: https://github.com/vipyemen1/ViPYemen/actions/runs/51874195780 — success.
- التشغيل الأول نشر 10 وظائف (8 HR Yemen +2 باب اليمن) وأرسلها automation-worker مرة واحدة (message_id 204–213). ثم شغّلت الخطوة المجدولة (كل 30 دقيقة) دفعة ثانية تلقائياً قبل تحديث محسن المدينة، فصار الإجمالي 17 صفاً: HR Yemen 14 (13 نشطة +1 محجوزة)، باب اليمن 3 نشطة، مع message_id 203–219. لا حذف.
- المحجوزة: «مدير مختبرات بيطرية» (الوظيفة في السعودية وليست في اليمن؛ خطأ محلل مدينة في الدفعة الثانية؛ حُجزت pending_review). أُصلح المحلل بعدها لرفض نصوص التنقل الطويلة.
- ملاحظة جودة: 3 وظائف منشورة في الدفعة الثانية قبل إصلاح المحلل تحمل مدينة طويلة/مختلطة («Aden | Posted: 22 Dec» و«Marib ... travel to Aden» و«sanaa-... --> Close Track Your») — صحيحة يمنياً لكن نص المدينة يحتاج تنظيفاً لاحقاً.
- الجدول التفصيلي: `release/v6.39.0/JOBS_LIVE_REPORT.md` و`jobs_verify.json` (التقرير الحي يضم كل الصفوف مع روابط الصفحات وتليجرام).
- التقرير الكامل بالجدول والروابط وبصمات السجل: `release/v6.39.0/JOBS_LIVE_REPORT.md` و`jobs_verify.json`.
- ReliefWeb: API تعيد 403 لأن appname غير معتمد → بانتظار اعتماد المالك. الأمم المتحدة محظورة تشغيلياً حتى وصوله.

### 4) حالة مفتاح الإيقاف والوضع العام
- بعد الاختبار بقي `auto_publish_paused=false` كي يبقى النشر الآلي لتليجرام حياً (قرار المالك). `gate_auto_publish` غير مفعّل، فالجلب العام يضع الجديد في pending_review ولا ينشر تلقائياً إلا عبر إجراءات البوابات المضبوطة.
- v7.0.0 غير جاهز: (أُنجزت العقارية والرقابة والتنظيف وسير الإصدار في v6.40.0؛ يبقى إصلاح guard الرقابة بانتظار الاعتماد، ووسم v6.36.0-rc.1 بانتظار المالك، وبناء الإصدار الذهبي والتطبيقات يحتاج قرار المالك).

## تحديث v6.40.0 — العقارية، تنفيذ SQL الرقابة، التنظيف الكامل، سير الوسم (2026-12-26)

### 1) العقارية (ye.alaqarya.com) — أول تشغيل 10 بمعيار الاكتمال الثماني
- المصدر سليم لكن sitemap.xml يعيد 16 رابطاً كلها `http://localhost` (غير مسموحة في القائمة البيضاء)، بينما صفحة العرض `/ar/offers` تعيد HTTP 200 و15 رابط عرض وبيانات Nuxt كاملة.
- أُضيف إجراء `alaqarya_sync` في `auto-ingest` يقرأ صفحة العروض وصفحة كل عرض (`__NUXT_DATA__`)، يستخرج العنوان والوصف والسعر والعملة والمدينة والحي والنوع والغرض والمساحة والتواصل وصور المصدر ويُعيد استضافتها في `listing-images`، ويُدخلها `pending_review` بلا حذف. ثم طُبق `gate_pending` بمعيار `strict_real_estate` (8 بنود).
- النتيجة: فُحص 10 — نُشر 2 — بقي 8 (سبب الحجز الوحيد: 1 أو 2 صورة بدل 3 صور؛ والصف `0fc3e3e0` أيضاً سعره 50 YER خارج النطاق ووصفه مكرر للعنوان).
- المنشوران: `94f29fa0-2fa3-42ec-af10-3cbfbcf780ce` (فلتين ملكيتين — حدة، 2,500,000 USD، تليجرام 225: https://t.me/Vipyemen/225) و`1a62ce01-ac84-4f18-8186-1dec8aeec256` (أرض عليها بناء شعبي — الثورة، 215,000,000 YER، تليجرام 226: https://t.me/Vipyemen/226).
- الروابط الحية (HTTP 200): https://vi-p-yemen.vercel.app/property/94f29fa0-2fa3-42ec-af10-3cbfbcf780ce و https://vi-p-yemen.vercel.app/property/1a62ce01-ac84-4f18-8186-1dec8aeec256 (رابطان فقط لأن 2 فقط اجتازا البوابة؛ البند الثالث ممنوع بكسر المعيار).
- التقرير الكامل بالجدول: `release/v6.40.0/ALAQQARYA_REPORT.md` و`alaqarya_report.json`. المصدر (de349464) بقي `is_active=false` (لم يُغيّر).

### 2) رقابة العروض — تنفيذ SQL المعتمد والاختبار الحي
- نُفذ الملف `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو عبر Supabase Management API (HTTP 201) دون تعديل نص المعتمد.
- اختبار حي بحساب تجريبي عشوائي (كلمة المرور غير مخزنة، وأُعيد الحساب إلى دور user بعده): إنشاء عرض → pending_review (PASS)، منع تغيير الحالة عبر RLS (HTTP 403 PASS)، اعتماد الأدمن (PASS)، النشر (PASS)، حذف إعلان يدوي بسبب (PASS)، تسجيل الحذف مرة واحدة (PASS)، منع تعديل سجل الرقابة (PASS)، **وفحص واحد FAIL**: منع المستخدم من تعديل `admin_note`/`rejection_reason` — عاد HTTP 200 ونجح التعديل.
- السبب: `guard_user_promotion_update` بفعلها `security definer` تجعل `current_user='postgres'` فتعيد new دائماً قبل الفحوص. التفاصيل الكاملة: `release/v6.40.0/MODERATION_GUARD_FAILURE.md`، والسجل: `release/v6.40.0/MODERATION_LIVE_REPORT.md`.
- إصلاح `release/v6.40.0/GUARD_FIX_DRAFT.sql` نُفّذ («معتمد نفّذ») في v6.40.1 (HTTP 201): حذف شرط `current_user` والاكتفاء بـ `auth.role()='service_role'`. اختبار live: admin_note/rejection_reason/listing_id → HTTP 400 (مرفوض)، title → HTTP 200، service_role → HTTP 200. التقرير: `release/v6.40.0/GUARD_FIX_LIVE_REPORT.md` (GitHub Issue #66).

### 3) التنظيف — قياسات كاملة وdry-run قراءة فقط
- أُصلح عدّ ingest_logs (استخدام run_at بدل العمود غير الموجود)، وأُصلح عدّ event_warehouse (created_at بالمللي ثانية) وpublic_cache (أجيال قديمة)، وأُضيفت قياسات حجم القاعدة والجداول والتخزين والصور اليتيمة عبر استعلامات SELECT قراءة فقط.
- النتيجة (لقطة 2026-12-26T02:20Z): active=59، pending_review=12، rejected=185، archived=210، blocked=6؛ مرشحات الأرشفة 0؛ كل عدادات الاحتفاظ 0؛ حجم القاعدة 20 MB؛ التخزين listing-images 421 ملف/72 MB؛ الصور اليتيمة 163 ملف/30 MB؛ أخطاء 0.
- التقرير: `release/v6.40.0/CLEANUP_DRY_RUN.md` و.json — لم يُنفذ أي أرشفة أو حذف أو جدولة.

### 4) سير الإصدار (وسم v*.*.*)
- تحديث `.github/workflows/release.yml`: الوسوم `v*.*.*`، منع وسم أي `v7.*` (الإصدار الذهبي يحتاج موافقة صريحة)، ملاحظات الإصدار تُبنى من `docs/PROJECT_REFERENCE.md` عبر `scripts/release-notes-from-reference.mjs`، رفع SHA256SUMS، وإضافة مهمة Pages ترسل `docs-pages.yml` بعد النشر.
- لم يُدفع وسم من الوكيل (لا صلاحية دفع وسوم). أمر المالك: `git fetch origin main && git tag -a v6.36.0-rc.1 "$(git rev-parse origin/main)" -m "ViP Yemen v6.36.0-rc.1" && git push origin v6.36.0-rc.1`.
- ملاحظة تشغيلية: تعديل ملفي `gate-sources-v6341.yml` و`fix-sakank-v6380.yml` أطلق تشغيلهما مرة (path push)؛ لم يتغير شيء (نفس نتائج البوابات: sanaaonline ما زال يفشل QUALITY_GATE، وسكنك 5 محجوزة)، وأُزيل trigger `workflow_run` منهما.

## تحديث v6.36.0-rc.2 — حزمة إصدار موقّعة وموثّقة (2026-12-26)

### 1) الحزمة
- مجلد التوثيق: `release/v6.36.0-rc.2/` (RELEASE_PACKAGE.md، RELEASE_NOTES.md، INSTALL_GUIDE.md، SIGNING_FINGERPRINT.md، PRIVACY_TERMS_LINKS.md، STORE_LISTING_AR_EN.md، FILE_TABLE.md، CHECKSUMS.txt، DELIVERY_CHECKLIST.md، REQUIRED_FROM_OWNER.md، BLOCKERS.md).
- الإصدار: `6.36.0-rc.2` (core 6.36.0، versionCode 6360000). وسم `v6.36.0-rc.2`. لا وسم `v7.0.0`.
- بصمة توقيع واحدة (Android APK + AAB): `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B` (SHA-256).
- الأنظمة: Android (APK direct + AAB Play) + Windows (NSIS installer) + Web/PWA. iOS محظور (لا حساب Apple Developer).
- لا إنشاء مفتاح توقيع ولا تخزين كلمات سر من الوكيل.

### 2) ما هو جاهز في المستودع
- Expo/EAS: `native/` (مستخدم) و `apps/admin-app/` (أدمن) — bundle IDs `com.vip.yemen` / `com.vipyemen.admin`.
- Windows Electron: `apps/windows-app/` — appId `com.vipyemen.desktop`.
- صور المتجر: `store-graphics/` (icon-512، feature-graphic-1024x500، 4 لقطات).
- سياسة الخصوصية وشروط الاستخدام: `PRIVACY-POLICY.md`، `TERMS.md`، روابط حية على Vercel.
- سير الإصدار: `.github/workflows/release.yml` (web + android + admin + windows + publish + pages).

### 3) ما يحتاجه المالك
- GitHub Secrets: `ANDROID_KEYSTORE_B64`، `STOREPASSWORD`، `KEYPASSWORD`، `KEYALIAS` (قائمة كاملة: `REQUIRED_FROM_OWNER.md`).
- حساب Expo (اختياري، لبناءات EAS).
- حساب Apple Developer + شهادة توزيع + provisioning profile (لـ iOS).
- شهادة توقيع Windows (اختياري، لتوقيع المثبت).

### 4) محظورات
- iOS: لا حساب Apple Developer، لا شهادة، لا provisioning profile. لا IPA مرفق. التفاصيل: `BLOCKERS.md`.
- Windows portable: غير مُعدّ (يحتاج target `portable` في electron-builder). راجع `INSTALL_GUIDE.md`.
- Windows unsigned: SmartScreen تحذير (مقبول).
- لا v7.0.0: الإصدار الذهبي يبقى محظوراً (قرار المالك).

### 5) أمر المالك لدفع الوسم
```
git fetch origin main
git tag -a v6.36.0-rc.2 "$(git rev-parse origin/main)" -m "ViP Yemen v6.36.0-rc.2"
git push origin v6.36.0-rc.2
```
ثم مراقبة سير `release.yml`. كل الملفات (APK/AAB/EXE/ZIP) وأحجامها وبصماتها تُملأ by CI في GitHub Release.

### 6) حالة الحالة المؤكدة (محدّثة 2026-12-26)
- الإصدار الحالي في الملفات: `6.32.0` (package.json + native/app.json + apps/admin-app/app.json، versionCode 6320000). أعمال v6.33.0–v6.40.1 منشورة على الويب ضمن نفس الإصدار (لم يُرفع رقم الإصدار في الملفات؛ CI يشتقه من الوسم).
- حزمة v6.36.0-rc.2 جاهزة للتوثيق والهيكل؛ البناء الفعلي happens in CI on tag push.
- v7.0.0 غير جاهز (0/7 شروط).

## تحديث v6.36.0-rc.2 — أتمتة الإصدار من GitHub (2026-12-26)

### 1) التغييرات
- `.github/workflows/release.yml`: أُضيف `workflow_dispatch` بمدخل `version` (اختياري). عند تشغيله:
  - يقرأ `inputs.version` (أو الوسم/الفرع) ويحدد TAG.
  - يمنع `v7.*` ومنع إعادة إصدار وسم موجود (`git ls-remote --tags`).
  - ينشئ الوسم (`git tag -a` + `git push origin`) إن لم يوجد.
  - يبني كل الملفات (web, android, admin, windows) ويُرفقها بالإصدار.
- `VERSION`: ملف جديد (سطر واحد: `6.36.0-rc.2`) — مصدر رقم الإصدار للأتمتة.
- `.github/workflows/release-on-pr-merge.yml`: جديد. عند دمج PR يحمل وسم `release`:
  - يقرأ `VERSION`، يتحقق من صحة الرقم، يمنع `v7.*`.
  - يتحقق من عدم وجود الوسم (لمنع إعادة الإصدار).
  - يشغّل `release.yml` عبر `gh workflow run` بمدخل `version`.
- الصلاحيات: `contents: write` (للوسم) + `actions: write` (لتشغيل workflow).

### 2) كيف تُصدر v6.36.0-rc.2
**الخيار أ (زر واحد في Actions):**
1. GitHub → Actions → "Build & Release ViP Yemen" → Run workflow.
2. في حقل `version` أدخل `6.36.0-rc.2` (أو اتركه فارغاً لاستخدام package.json).
3. Run workflow. سينشئ الوسم والإصدار ويبني كل الملفات.

**الخيار ب (دمج PR):**
1. أضف وسم `release` إلى PR #69.
2. ادمجه. سير `release-on-pr-merge.yml` يقرأ `VERSION` (6.36.0-rc.2) ويُشغّل `release.yml` تلقائياً.

### 3) منع إعادة الإصدار
- `release.yml`: `git ls-remote --tags origin $TAG` → إذا وُجد، فشل (exit 1).
- `release-on-pr-merge.yml`: نفس الفحص قبل تشغيل `release.yml`.
- `v7.*`: محظور في كلا السيرين.

### 4) رابط الإصدار (بعد التشغيل)
`https://github.com/vipyemen1/ViPYemen/releases/tag/v6.36.0-rc.2`

## تحديث v6.36.0-rc.x — بناء iOS غير موقّع (دائم في كل إصدار) (2026-12-26)

### 1) التغييرات
- `.github/workflows/release.yml`: أُضيف job `ios` (runner `macos-15-intel` — macOS 15 Intel، Xcode 26.3؛ **لا يُستخدم `macos-13` أبداً**، لا على هذا job ولا على أي job iOS) يبني مشروع Expo/iOS بدون توقيع (`CODE_SIGNING_ALLOWED=NO`):
  - `xcodebuild -sdk iphonesimulator` → `vip-yemen-ios-simulator-unsigned-not-installable-<version>.app.zip`
  - `xcodebuild -sdk iphoneos` → `vip-yemen-ios-unsigned-not-installable-<version>.ipa`
  - `ios-build-info-<version>.md` (توثيق داخل الحزمة).
- job `publish` **لا** يعتمد على `ios` (`needs: [meta, web, android, admin, windows]`) ولا يشترط `needs.ios.result` → iOS غير مُعطِّل (continue-on-error: true): إذا فشل بناء iOS يُكمل الإصدار ببقية الملفات، وتُضاف ملفات iOS لاحقاً. ملفات iOS تُحمَّل opportunistically (if-no-files-found: warn).
- تُرفع ملفات iOS مع بقية ملفات الإصدار (web/android/admin/windows/ios).

### 2) ما ينقص للتوقيع والنشر (عند إنشاء حساب Apple Developer)
أسرار GitHub (Settings → Secrets and variables → Actions):
- `IOS_DISTRIBUTION_CERT_BASE64` — base64 شهادة .p12
- `IOS_DISTRIBUTION_CERT_PASSWORD` — كلمة مرور .p12
- `IOS_PROVISIONING_PROFILE_BASE64` — base64 ملف .mobileprovision
- `APPLE_TEAM_ID` — معرّف الفريق (10 أحرف)
- (اختياري) `APPLE_ID` + `APP_SPECIFIC_PASSWORD` لرفع App Store عبر fastlane/altool

### 3) التحويل من غير موقّع إلى موقّع دون تغيير الكود
1. استيراد شهادة التوزيع إلى keychain على runner macOS.
2. تثبيت provisioning profile.
3. إعادة تشغيل خطوة iOS مع `CODE_SIGNING_ALLOWED=YES`، `CODE_SIGN_IDENTITY="iPhone Distribution: <Team>"`، `PROVISIONING_PROFILE_SPECIFIER="<profile>"`، ثم تصدير IPA عبر `xcodebuild -exportArchive` (ExportOptions.plist: method app-store/ad-hoc).
4. رفع IPA الموقّع إلى App Store Connect (fastlane deliver / xcrun altool / Transporter).

لا تغيير في الكود: نفس pipeline (Expo prebuild + xcodebuild)، только флаги التوقيع والأسرار.

### 5) حالة
- التغييرات committed محلياً (commit سيُنشأ). PR #69 مفتوح للدمج.
- v7.0.0 غير جاهز (0/7 شروط). لا وسم v7.0.0.

## تحديث v6.36.0-rc.12 — غياب artifact اختياري لا يُسقط النشر (2026-12-26)

### 1) سبب فشل run #282 (rc.12)
- **Publish:** فشل عند خطوة `Download iOS artifacts` لأن artifact `release-ios` غير موجود (فشل job iOS).
- **iOS:** فشل exit code 65 في خطوة `Build simulator app (.app)` بعد 2m34s. سجل الـ run غير متاح للقراءة العامة (`Must have admin rights to Repository`)، ولم يكن محفوظاً كـ artifact — لذلك صار حفظ السجل إلزامياً في كل تشغيل.

### 2) إصلاح publish (بنيوي)
- `release.yml` → job `publish`: تنزيل كل artifact في خطوة منفصلة؛ خطوتا `Download iOS artifacts` و`Download iOS build status` عليهما `continue-on-error: true`.
- خطوة `Verify release payload before publishing`: تعرض قائمة الملفات الواصلة فعلاً؛ إن غاب iOS تضبط `has_ios=false` وتقرأ سبب الفشل من artifact `ios-status`.
- `publish` لا يفشل إلا إن غابت المنصات الأساسية (web/android/admin/windows — `needs` و`if` كما هي). غياب iOS لا يُسقطه.
- عند غياب iOS تُضاف في ملاحظات الإصدار فقرة `### ملاحظة iOS` صريحة: iOS فشل في هذا الإصدار + السبب (نوع الفشل وأول سطر خطأ).

### 3) حفظ سجل xcodebuild دائماً + تحليل الفشل
- سكربت جديد `.github/scripts/analyze-ios-build.sh`: يستخرج سطور `error:` الحقيقية (بلا تحذيرات) من **نهاية** سجل xcodebuild، ويصنّف الفشل: `compile` / `link` / `codegen/script-phase` / `signing` / `unknown`، ويكتب `ios-status/status.txt` و`first-errors.txt`.
- `release.yml` و`ios-build-test.yml`: `xcodebuild` يُمرَّر عبر `tee` إلى `xcodebuild-sim.log` و`xcodebuild-device.log` (وكذلك `cocoapods.log` و`prebuild.log`)، وتُرفع artifacts `ios-build-logs` و`ios-status` **دائماً** (`if: always()`) حتى عند الفشل.
- `ios-build-test.yml`: عند الفشل يُنشأ Issue يحمل أول خطأ حقيقي + تصنيفه + رابط الـ run.

### 4) السبب الجذري لخطأ iOS والإصلاح المعتمد (2026-12-26)
- **run #10** (`ios-build-test` 52023110243): خفض لغة Swift إلى v5 كسر `expo-modules-jsi` نفسه: `JavaScriptRuntime.swift:439:51: error: '$' is not a valid digit in integer literal` (regex `/.../` غير مفعّلة في Swift 5) + `JavaScriptPromise.swift:59:32` خطأ عزل `@JavaScriptActor`. → أُلغي patch Swift v5.
- **run #11** (52025585675): فشل خطأً في خطوة التحقق لأن حزمة أخرى تعلن `.v5` مشروعاً. → صار الفحص يتأكد فقط أن `expo-modules-jsi/apple/Package.swift` يبقي `swiftLanguageModes: [.v6]`.
- **run #12** (52026668893، Xcode 26.1.1 / Swift 6.2.1): نفس الخطأ الأصلي: `JavaScriptObject.swift:946:36: error: sending 'slot' risks causing data races` في `PhaseScriptExecution [CP-User] Build ExpoModulesJSI xcframework`. → كل Xcode 26.x (Swift 6.2) ترفض الكود الأصلي، وXcode 16.x لا يقرأ `swift-tools-version 6.2`.
- **السبب الجذري خارجي:** issue `expo/expo#52754`، والإصلاح الرسمي مدموج في `expo/expo#54073` (UncheckedSendable حول `slot`) ولم يُنشر بعد في أي إصدار من expo-modules-jsi (ولا 59.0.4).
- **الإصلاح المعتمد (patch واحد رسمي، لا ترقيع متسلسل):** `patches/expo-modules-jsi+58.0.24.patch` يطبّق هتح #54073 بعد `npm ci` بـ `patch -p1`، والخطوة تطبع عدد الملفات المعدّلة (1: `JavaScriptObject.swift`) وتتحقق من `let slotPointer = UncheckedSendable(slot)` وتفشل إن لم يوجد.
- يبقى `swiftLanguageModes: [.v6]` و`swift-tools-version 6.2` كما هما (ممنوع خفضهما)، ويُختار أحدث Xcode (26.3).
- يُحذف الـ patch عند إصدار expo-modules-jsi يحوي #54073. ممنوع `macos-13` و`v7.0.0`.

### 5) قاعدة قبل الإصدار
- يُشغَّل `ios-build-test` وحده أولاً؛ لا يُطلق إصدار كامل حتى ينجح — ثم إصدار جديد (rc.13) ولا إعادة تشغيل لـ run فاشل.
- `auto-merge-release.yml`: وسم `release` يُضاف فقط عند تغيير ملفات الإصدار، ولا يُشغَّل release إن كان الوسم موجوداً أصلاً.

## تحديث v6.36.0-rc.13 (قبل الإصدار) — iOS #13 وAPK الأدمن وبوابة APK ومسح الأسرار (2026-12-27)

### 1) سبب علوق iOS Build Test #13 (run 52028591080)
- السجل `ios-build-logs/xcodebuild-sim.log` (21769 سطراً) بلا أي `error:` ولا `BUILD FAILED` ولا `BUILD SUCCEEDED`؛ آخر سطر هو `CompileC ... RNReanimated ... CSSDropShadow.cpp` لمعمار x86_64 بإعداد Release. البناء كان يتقدّم (854 CompileC، 13 PhaseScriptExecution، 6 SwiftCompile) حتى أُلغي بعد ~39 دقيقة.
- الاستنتاج: ليس تعليقاً في phase معينة — بل بطء بناء Release (-O) للمحاكي على Intel (يبني arm64 وx86_64 معاً). patch #54073 كان مطبّقاً (خطوة الاعتماديات نجحت والتحقق من `let slotPointer = UncheckedSendable(slot)` اجتاز).
- الإصلاح: بناء محاكي iOS بـ Debug بدل Release في `ios-build-test.yml` و`release.yml`، ورفع `timeout-minutes` من 45 إلى 90. بناء IPA للجهاز يبقى Release.

### 2) APK الأدمن المنشور (من v6.36.0-rc.5) — الفحص على الملف نفسه
- `aapt2 dump badging` ناجح: package `com.vipyemen.admin`، versionCode `6360000`، versionName `6.36.0`، minSdk `24`، targetSdk `36`، compileSdk `37`، native-code `arm64-v8a` + `armeabi-v7a`.
- الحجم 44,499,376 بايت، SHA-256 `f7dbc562db1de89eaad038873248a82668dd10a44172a7df4b6505c71c22b973` (مطابق لملف `.sha256` المنشور).
- `apksigner verify` ناجح: v2 وv3 صالحان بالمفتاح الرسمي `FDAE...F48B`؛ `zipalign -c -P 16 4` ناجح؛ كل مكتبات 64-بت (20) متوافقة ELF 16KB؛ CRC سليم. APK كامل universal وليس AAB/split/تالف.
- الملف سليم؛ `problem parsing the package` على الهاتف سببه بيئي: Android أقدم من 7.0 (minSdk 24)، أو جهاز/محاكٍ x86/x86_64 (مكتبات x86 مستبعدة عمداً)، أو تنزيل مقطوع (تحقق من SHA-256).
- بوابة جديدة `.github/scripts/verify-apk.sh`: تفشل البناء إن لم يكن كل APK مقروءاً بـ aapt2 ومطابقاً للحزمة/الإصدار وموقّعاً v2 بالمفتاح الرسمي و16KB. تُشغَّل قبل الرفع في jobي `android` و`admin`.

### 3) مسح الأسرار (نتيجة بلا قيم)
- **مكشوف:** `android/keystore/vipyemen-release.p12` (خزنة توقيع الإصدار الرسمية، 3700 بايت) متتبَّع في git على main (أُضيف في 9d8a198).
- **مكشوف في التاريخ:** `android/keystore.properties` (يحوي storePassword/keyPassword بقيم غير فارغة، 17 حرفاً) في e531904 و9d8a198 و5354fb7، أُزيل في 3cc3915 — القيم باقية في التاريخ.
- الملفات المتتبعة الحالية: لا مطابقات لأنماط الأسرار المعروفة (توكنات GitHub/Stripe/Google/Meta وتوكن بوت تلجرام والمفاتيح الخاصة)؛ `scripts/scan-secrets.sh` ينجح. git log -G يطابق التزامات تاريخية (fb075da، 3cc3915، e2f5da6 وغيرها) ولم يُطبع أي سر.
- التوصية: إزالة `.p12` من التتبع وتدوير مفتاح التوقيع قبل الإنتاج العام؛ إزالته من HEAD لا تمحوه من التاريخ.
