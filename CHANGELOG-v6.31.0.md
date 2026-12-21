# v6.31.0 — منظومة واحدة متكاملة (Realtime + طابور مهام + مراقبة صحة + أتمتة)

تاريخ: 2026-12-22

هذا الإصدار ينفذ التوجيه العام: تطبيق المستخدم + تطبيق الأدمن + الويب + قاعدة البيانات + بوت تيليجرام يعملون كجسم واحد.

## 1) الترابط اللحظي

- **قاعدة البيانات (مصدر الحقيقة):** مشغّلات (triggers) على `listings` تكتب كل شيء تلقائياً من أي طرف:
  - إرسال المستخدم (pending_review) ← إشعار «إعلان جديد بانتظار المراجعة» للأدمن فوراً.
  - قبول الأدمن (active) ← إشعار «تم نشر إعلانك» (مرة واحدة) + مهمة نشر تيليجرام واحدة (dedupe).
  - الرفض/الحظر ← إشعار «تم رفض إعلانك/حظر إعلانك» مع سبب الإدارة لصاحب الإعلان.
- **Realtime لكل الجداول المهمة:** `listings, offers, ads, notifications, app_config, requests, operations, contracts, followups, job_applications, email_campaigns, profiles, ingest_sources, system_jobs, automation_runs, publishing_logs, promotion_verifications` + `replica identity full`.
- **تطبيق الأدمن:** هوك `lib/useLive.js` يشترك في Realtime لكل شاشة (مع إعادة تحميل عند العودة للتطبيق وتحديث دوري احتياطي كل 15–45 ثانية) على 18 شاشة.
- **ويب الأدمن:** `backendShim` يشترك في Realtime لكل القوائم (مع debounce 350ms) ويستخدم تحديثاً دورياً 20 ثانية كبديل.
- **تطبيق المستخدم (native) والويب:** شاشة إشعارات جديدة `/notifications` (ويب) و`/notifications` (native) تعرض إشعارات الجمهور «الكل» أو الخاصة بالمستخدم مع Realtime + سحب للتحديث + ترقيم صفحات + حالات تحميل/فراغ/خطأ. ظهور الإعلان المقبول فوري عبر Realtime الموجود.

## 2) أتمتة كاملة بطابور موثوق

- جدول `system_jobs`: `pending/running/done/failed`، `attempts/max_attempts`، `run_at`، `locked_at/locked_by`، `last_error`، `result`.
- `enqueue_system_job(job_type, payload, dedupe_key)` مع فهرس فريد على `dedupe_key` (لا مهمة نشر مكررة لنفس الإعلان أبداً).
- `claim_system_jobs(limit, worker)` ذري باستخدام `FOR UPDATE SKIP LOCKED` + استعادة المهام العالقة (running > 5 دقائق).
- `fail_system_job` يعيد المحاولة بتراجع أسي (1د، 2د، 4د… حتى 1 ساعة) وبعد 5 محاولات ينقلها إلى `failed` (لا حلقات لا نهائية).
- `complete_system_job` يسجل النتيجة.
- دالة Edge جديدة `automation-worker`: تعالج `telegram_publish` (قناة مخزنة/بيئة مع تطبيع المعرف، تخطي المضاف مسبقاً بـ `telegram_message_id`، عدم إرسال إعلان غير active، حفظ `telegram_message_id`، تحديث `telegram_health`، تسجيل `automation_runs`). الحماية: service_role أو `x-ingest-secret` أو JWT أدمن نشط. لا أسرار في التطبيقات.
- `auto-ingest`: يسجل كل تشغيل في `automation_runs`، وعند فشل إرسال تيليجرام يُدرج مهمة `telegram_publish` بدلاً من ضياع النشر.
- **الجدولة:** `.github/workflows/automation-worker.yml` كل 5 دقائق، `auto-ingest-cron.yml` كل 30 دقيقة، `auto-cleanup-lifecycle.yml` كل 30 دقيقة، `auto-cleanup-platform.yml` يومياً، و`pg_cron` (إن كان مفعلاً) ينظف قائمة الانتظار/الانتهاء كل 10 دقائق.
- `system_health()` + `run_cleanup_now()` + `record_automation_run()`.

## 3) الموثوقية وسجل التدقيق

- مشغّل تدقيق عام على: `listings, offers, ads, contracts, requests, operations, app_config, ingest_sources, notifications, email_campaigns, profiles` ← كل إضافة/تعديل/حذف حساس يُسجل في `admin_audit_logs` (الفاعل، البريد، الكيان، الحالة القديمة/الجديدة).
- كل مهمة فاشلة لها سبب محفوظ (`last_error`) وحالة واضحة وتظهر في شاشة المراقبة مع زر إعادة تشغيل.
- لا نجاح صامت: كل الإجراءات تُرجع أخطاء صريحة (عربية عند الإمكان).

## 4) الكفاءة

- ترقيم صفحات: قائمة الطلبات في تطبيق الأدمن (100/دفعة مع «تحميل المزيد» وعدّاد الإجمالي)، وشاشات الإشعارات (ويب + native) بـ 50/دفعة.
- بحث وفلترة موجودة في الأقسام (مع الحفاظ عليها)، تحديث ذكي (Realtime + debounce + polling احتياطي) دون إعادة تشغيل.
- Offline outbox وmocache الموجودان للتطبيق الأصلي يعملان كما هما.

## 5) الأمان والصلاحيات

- `notifications`: قراءة عامة للموجّه «all» أو لمالكه فقط (`target_user_id = auth.uid()`)، والأدمن يرى ويدير الكل؛ الإدراج/التعديل/الحذف للأدمن فقط (المشغّلات security definer).
- `system_jobs` و`automation_runs`: قراءة أدمن فقط، ولا كتابة من العميل؛ الدوال الحساسة granted لـ service_role فقط.
- `run_cleanup_now()` و`system_health()`: يتطلبان أدمن (تم اختباره: مستخدم عادي مرفوض).
- `profiles` ما زالت مقيدة؛ لا أسرار في التطبيقات (توكن البوت داخل Supabase Secrets فقط).

## 6) مراقبة الصحة

- شاشة واحدة «المراقبة والصحة» في ويب الأدمن (`AdminHealth`) وفي تطبيق الأدمن (`HealthScreen`) — القسم الـ21 إضافة للـ20 الأصلية:
  - قاعدة البيانات (أخضر دائماً عند الوصول)، Realtime (عدد الجداول)، البوت والقناة (آخر نجاح/آخر خطأ، هل البوت مشرف، الإيقاف المؤقت)، المصادر (نشط/فاشل/آخر تشغيل)، الأتمتة والطابور (آخر تشغيل لكل نوع، مهام معلقة/قيد التنفيذ/فاشلة/منجزة، طلبات عالقة +7 أيام)، آخر الأخطاء، آخر 12 مهمة، سجل التدقيق، وسجل التشغيل الأخير.
  - ألوان: أخضر سليم / أصفر يحتاج انتباه / أحمر خطأ.
  - أزرار: تحديث الآن، معالجة الطابور الآن، تشغيل التنظيف الآن.
  - تحديث تلقائي 15 ثانية + Realtime.

## 7) تكامل الأقسام

- من الطلب (listings) ← المراجعة ← النشر + الإشعار + القناة + العدادات: كله عبر قاعدة البيانات والـ triggers، فتتزامن الأقسام (العروض/الطلبات/الإشعارات/العملاء/الحسابات) دون جزر منفصلة.
- سجل التدقيق وسجل التشغيل يربطان كل قسم بالأقسام الأخرى في شاشة المراقبة.
- تحديث أحداث `app_config/telegram_channel` و`telegram_channel_state` ينعكس فوراً على شاشات القناة.

## الاختبارات (محاكاة محلية)

- `node scripts/test-v6311-db.mjs` — 35 فحصاً PASS (PGlite: المشغّلات، RLS، الطابور، التدقيق، الصحة).
- `node scripts/test-v6311-integration.mjs` — 18 فحصاً PASS (محاكاة worker: نشر مرة واحدة، تخطي المنشور، إعادة المحاولة، dead-letter، القناة الموقوفة).
- اختبارات v6.30.10 السابقة PASS (19 + 19)، فحص 21 قسماً PASS، العقود 145/145، بناء الويب PASS.
- **لم يُختبر على الإنتاج:** الهجرة الجديدة تحتاج تطبيقاً يدوياً، ونشر `automation-worker` + إعادة نشر `auto-ingest`، وتشغيل APK جديد، وفحص شاشة المراقبة حياً. انظر `release/v6.31.0/TEST_RESULTS_V6.31.0.md`.
