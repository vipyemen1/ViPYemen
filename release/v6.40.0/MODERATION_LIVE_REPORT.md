# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0

- التاريخ (UTC): 2026-12-26T01:58:11.767Z
- الحساب التجريبي: moderation-test-1798250295736@example.org (id: cd26a48c-89d9-4934-a040-107e2054130e) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.
- دور الحساب بعد الاختبار: user (أُعيد إلى مستخدم عادي).

## 1) تنفيذ ملف SQL المعتمد

- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو دون تعديل.
- الوسيلة: Supabase Management API (project yubjinfqrrikxpcuwdum) — HTTP 201 — منفّذ: نعم

## 2) نتائج الاختبار الحي

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| تنفيذ SQL | ✅ PASS | HTTP 201 |
| إنشاء عرض للمستخدم وحجزه | ✅ PASS | promo_id=4e7de01c-3830-47ec-90bf-ee842068c783 status=pending_review HTTP 201 |
| منع المستخدم من تعديل الحقول الإدارية/الحالة | ❌ FAIL | HTTP 403 — {"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \"user_promotions\""} |
| اعتماد الأدمن | ✅ PASS | HTTP 200 status=approved |
| نشر الأدمن | ✅ PASS | HTTP 200 status=published |
| حذف يدوي مخالف بسبب | ✅ PASS | listing_id=e4c2cade-13a7-4b77-8b55-e8e4d7b3b719 HTTP 200 result=true |
| تسجيل الحذف مرة واحدة | ✅ PASS | عدد صفوف delete_manual=1 |
| سجل الرقابة غير قابل للتعديل | ✅ PASS | HTTP 400 — {"code":"P0001","details":null,"hint":null,"message":"moderation_audit_log is append-only"} |

## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة

| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-26T01:58:19.788711+00:00 | promotion | 4e7de01c-3830-47ec-90bf-ee842068c783 | status_change | pending_review | approved | اعتماد اختبار الرقابة v6.40.0 | cd26a48c-89d9-4934-a040-107e2054130e | moderation-test-1798250295736@example.org | {"admin_note":true} |
| 2 | 2026-12-26T01:58:20.321232+00:00 | promotion | 4e7de01c-3830-47ec-90bf-ee842068c783 | status_change | approved | published | نشر اختبار الرقابة v6.40.0 | cd26a48c-89d9-4934-a040-107e2054130e | moderation-test-1798250295736@example.org | {"admin_note":true} |
| 3 | 2026-12-26T01:58:21.04664+00:00 | listing | e4c2cade-13a7-4b77-8b55-e8e4d7b3b719 | delete_manual | pending_review | — | إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0) | cd26a48c-89d9-4934-a040-107e2054130e | moderation-test-1798250295736@example.org | {} |

## 4) ملاحظات

- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.
- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.
- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.
