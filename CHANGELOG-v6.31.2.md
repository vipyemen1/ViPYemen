# ViP Yemen v6.31.2 — إصلاح الأتمتة والنشر التلقائي وسلامة app_config

- **إصلاح كتابة `app_config`:** كانت الواجهات والدوال تستخدم `upsert` مع `onConflict: 'key'`، بينما القاعدة الحية تعتمد مفتاحاً أساسياً على `id` ولا يوجد قيد فريد على `key`. أُضيف كاتب آمن (`setAppConfig`) يعمل مع المخططين (key PK أو id PK) في: ويب الأدمن، تطبيق الأدمن، ودوال `auto-ingest` و`automation-worker` و`telegram-admin`.
- **نشر دالة `automation-worker`:** أُضيف سير عمل `Deploy Supabase Automation Worker` مع `--no-verify-jwt`، وتحديث سيري نشر `auto-ingest` و`telegram-admin` لنشر التغييرات المشتركة في `_shared` كذلك.
- **تشغيل الأتمتة تلقائياً:** `Auto Ingest Cron` يعمل الآن أيضاً بعد نجاح CI، ويرسل ترويسة `apikey`، ويتحقق من `ok:true` في خطوة backfill. و`Automation Worker` يعمل بعد نجاح نشر الدالة ويستخدم `service_role` أولاً.
- **إزالة سير عمل القوالب المعطلة:** حُذفت `gradle.yml` و`node.js.yml` و`swift.yml` التي أضافها GitHub تلقائياً ولم تكن تناسب المشروع.
- **الإصدار:** `6.31.2` (versionCode/buildNumber `6310200`) لتطبيق المستخدم وتطبيق الأدمن وقائمة المتجر.
- **تنبيه أمني:** لا تُرفع أي مفاتيح أو كلمات مرور داخل الملفات.
