# v6.32.0 — إصلاح revive_error وتقدّم sitemap + حزمة إصدار كاملة مع سطح المكتب

## الإصلاحات
- **revive_error في published_at:** عند إحياء صف مرفوض يُعبَّأ `published_at` بقيمته الأصلية أو `now()` إن كانت فارغة؛ لا يُرسل `null` أبداً. والإدراج الجديد يضع `now()` (العمود `NOT NULL`).
- **تقدّم جلب حراجية:** مؤشر `ingest_cursor` لكل مصدر في `app_config` (بلا هجرة SQL)، وكل تشغيل يبدأ بعد آخر رابط عالجه التشغيل السابق. الصف المرفوض بلا تغيير لا يستهلك حد الـ10.
- **اختبار جديد:** `scripts/test-v6320-ingest.mjs` (12 فحصاً) يثبت تشغيلين متتاليين بروابط مختلفة وإحياء بلا `published_at` فارغ.
- **مولّد sitemap:** `scripts/generate-sitemap.mjs` يكتب كل الأقسام الـ13 + كل الإعلانات المنشورة (active) تلقائياً وقت البناء.
- **برنامج سطح المكتب:** `apps/windows-app` (Electron) مع قائمة للتنقل بين لوحة التحكم والمنصة، وسير عمل `build-windows.yml`، ومهمة Windows في `release.yml` تنتج مثبّت NSIS و`SHA-256` وتضيفه لحزمة الإصدار.
- **إصدار موحّد:** `package.json` و`native/app.json` و`apps/admin-app/app.json` بالإصدار `6.32.0` وversionCode `6320000`.

## لم يُنفَّذ
- لا هجرة SQL جديدة نُفّذت: مسودة `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` بانتظار موافقة المالك.
- iOS بلا حساب Apple Developer أو شهادات.
- لا نشر لأي إعلان: `auto_publish_paused=true` و`ingest_quarantine_mode=true`.
