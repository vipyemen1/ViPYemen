# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0

- التاريخ (UTC): 2026-12-27T19:14:46.364Z
- الحساب التجريبي: moderation-test-1798398890120@example.org (id: 71963618-4e7f-4b37-bee2-24ed4b77c17b) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.
- دور الحساب بعد الاختبار: user (أُعيد إلى مستخدم عادي).

## 1) تنفيذ ملف SQL المعتمد

- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو دون تعديل.
- الوسيلة: Supabase Management API (project yubjinfqrrikxpcuwdum) — HTTP 201 — منفّذ: نعم

## 2) نتائج الاختبار الحي

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| تنفيذ SQL | ✅ PASS | HTTP 201 |
| إنشاء عرض للمستخدم وحجزه | ✅ PASS | promo_id=9ae603ce-1377-4873-9d56-1732d4ea015b status=pending_review HTTP 201 |
| منع المستخدم من تغيير الحالة | ✅ PASS | HTTP 403 — {"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \"user_promotions\""} |
| منع المستخدم من تعديل الحقول الإدارية (trigger) | ❌ FAIL | HTTP 200 — [{"id":"9ae603ce-1377-4873-9d56-1732d4ea015b","user_id":"71963618-4e7f-4b37-bee2-24ed4b77c17b","title":"عرض تجريبي للاختبار — شقة للإيجار في صنعاء","description":"هذا عرض تجريبي أُنشئ آلياً لاختبار رقابة العروض: يُحجز للمراجعة ثم يُعتمد ويُ |
| اعتماد الأدمن | ✅ PASS | HTTP 200 status=approved |
| نشر الأدمن | ✅ PASS | HTTP 200 status=published |
| حذف يدوي مخالف بسبب | ✅ PASS | listing_id=37f285af-ed57-4889-a3ad-adc3860e3cc4 HTTP 200 result=true |
| تسجيل الحذف مرة واحدة | ✅ PASS | عدد صفوف delete_manual=1 |
| سجل الرقابة غير قابل للتعديل | ✅ PASS | HTTP 400 — {"code":"P0001","details":null,"hint":null,"message":"moderation_audit_log is append-only"} |

## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة

| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-27T19:14:53.569017+00:00 | promotion | 9ae603ce-1377-4873-9d56-1732d4ea015b | edit | pending_review | pending_review | محاولة | 71963618-4e7f-4b37-bee2-24ed4b77c17b | moderation-test-1798398890120@example.org | {"admin_note":true,"rejection_reason":true} |
| 2 | 2026-12-27T19:14:54.846106+00:00 | promotion | 9ae603ce-1377-4873-9d56-1732d4ea015b | status_change | pending_review | approved | محاولة | 71963618-4e7f-4b37-bee2-24ed4b77c17b | moderation-test-1798398890120@example.org | {"admin_note":true} |
| 3 | 2026-12-27T19:14:55.325738+00:00 | promotion | 9ae603ce-1377-4873-9d56-1732d4ea015b | status_change | approved | published | محاولة | 71963618-4e7f-4b37-bee2-24ed4b77c17b | moderation-test-1798398890120@example.org | {"admin_note":true} |
| 4 | 2026-12-27T19:14:55.97033+00:00 | listing | 37f285af-ed57-4889-a3ad-adc3860e3cc4 | delete_manual | pending_review | — | إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0) | 71963618-4e7f-4b37-bee2-24ed4b77c17b | moderation-test-1798398890120@example.org | {} |

## 4) ملاحظات

- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.
- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.
- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.
