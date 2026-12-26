# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0

- التاريخ (UTC): 2026-12-26T02:20:31.337Z
- الحساب التجريبي: moderation-test-1798251635155@example.org (id: 7bda22ca-d44f-44c1-884f-8b11bc78cae5) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.
- دور الحساب بعد الاختبار: user (أُعيد إلى مستخدم عادي).

## 1) تنفيذ ملف SQL المعتمد

- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو دون تعديل.
- الوسيلة: Supabase Management API (project yubjinfqrrikxpcuwdum) — HTTP 201 — منفّذ: نعم

## 2) نتائج الاختبار الحي

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| تنفيذ SQL | ✅ PASS | HTTP 201 |
| إنشاء عرض للمستخدم وحجزه | ✅ PASS | promo_id=6a5f979a-5830-4573-b4f8-951d5d54f621 status=pending_review HTTP 201 |
| منع المستخدم من تغيير الحالة | ✅ PASS | HTTP 403 — {"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \"user_promotions\""} |
| منع المستخدم من تعديل الحقول الإدارية (trigger) | ❌ FAIL | HTTP 200 — [{"id":"6a5f979a-5830-4573-b4f8-951d5d54f621","user_id":"7bda22ca-d44f-44c1-884f-8b11bc78cae5","title":"عرض تجريبي للاختبار — شقة للإيجار في صنعاء","description":"هذا عرض تجريبي أُنشئ آلياً لاختبار رقابة العروض: يُحجز للمراجعة ثم يُعتمد ويُ |
| اعتماد الأدمن | ✅ PASS | HTTP 200 status=approved |
| نشر الأدمن | ✅ PASS | HTTP 200 status=published |
| حذف يدوي مخالف بسبب | ✅ PASS | listing_id=0359d8f0-ab16-4664-8fa8-1226aa46ebce HTTP 200 result=true |
| تسجيل الحذف مرة واحدة | ✅ PASS | عدد صفوف delete_manual=1 |
| سجل الرقابة غير قابل للتعديل | ✅ PASS | HTTP 400 — {"code":"P0001","details":null,"hint":null,"message":"moderation_audit_log is append-only"} |

## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة

| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-26T02:20:38.847328+00:00 | promotion | 6a5f979a-5830-4573-b4f8-951d5d54f621 | edit | pending_review | pending_review | محاولة | 7bda22ca-d44f-44c1-884f-8b11bc78cae5 | moderation-test-1798251635155@example.org | {"admin_note":true,"rejection_reason":true} |
| 2 | 2026-12-26T02:20:40.357517+00:00 | promotion | 6a5f979a-5830-4573-b4f8-951d5d54f621 | status_change | pending_review | approved | محاولة | 7bda22ca-d44f-44c1-884f-8b11bc78cae5 | moderation-test-1798251635155@example.org | {"admin_note":true} |
| 3 | 2026-12-26T02:20:40.835697+00:00 | promotion | 6a5f979a-5830-4573-b4f8-951d5d54f621 | status_change | approved | published | محاولة | 7bda22ca-d44f-44c1-884f-8b11bc78cae5 | moderation-test-1798251635155@example.org | {"admin_note":true} |
| 4 | 2026-12-26T02:20:41.49051+00:00 | listing | 0359d8f0-ab16-4664-8fa8-1226aa46ebce | delete_manual | pending_review | — | إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0) | 7bda22ca-d44f-44c1-884f-8b11bc78cae5 | moderation-test-1798251635155@example.org | {} |

## 4) ملاحظات

- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.
- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.
- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.
