# نتائج اختبارات v6.31.1 — محلية (محاكاة، ليست إنتاجاً)

- `node scripts/test-urgent-cleanup.mjs`: 25/25 PASS (إخفاء الحالات الخاطئة، إبقاء السليمة، عدم الحذف، إيقاف المصادر، جدولة telegram_delete، إعادة التشغيل بلا تكرار).
- `node scripts/test-v6311-gate.mjs`: ALL PASS (هجرة بوابة الجودة مرتين، trigger يمنع الناقص، يسمح بالكامل و«عند التواصل» وبالاستثناء الصريح، إزالة الهاتف من العنوان، تطابق قواعد الجودة بين Edge والتطبيق، استخراج og:image/JSON-LD/srcset/enclosure/price/area/city/type، رفع الرابط لأكبر حجم).
- `node scripts/test-v6311-db.mjs`: 35 PASS / 0 FAIL.
- `node scripts/test-v6311-integration.mjs`: PASSED.
- `node scripts/check-admin-app-sections.mjs`: 21/21 أقسام مربوطة.
- `npm run contracts:check`: 145/145 إجراءً، 0 مفقود، 0 زر ميت.
- `npm run build`: PASS (tsc + vite + توليد المسارات).
- فحص JSX لشاشات تطبيق الأدمن المعدّلة (ListingsScreen, AutoIngestScreen, listingQuality): PASS.
- حزم الدوال `auto-ingest` و`automation-worker` و`telegram-admin`: PASS.
- `npm run store:check`: 6.31.1 / 6310100 مطابق.

غير مُختبر هنا (يحتاج بيئتك الحية): تطبيق SQL على Supabase الحية، نشر الدوال، حذف رسالة القناة فعلياً، رفع الصور إلى Storage الحقيقي، واختبار التطبيقين المبنيين.
