# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0

- التاريخ (UTC): 2026-12-26T02:51:54.289Z
- الحساب التجريبي: moderation-test-1798253518757@example.org (id: c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.
- دور الحساب بعد الاختبار: user (أُعيد إلى مستخدم عادي).

## 1) تنفيذ ملف SQL المعتمد

- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو دون تعديل.
- الوسيلة: Supabase Management API (project yubjinfqrrikxpcuwdum) — HTTP 201 — منفّذ: نعم

## 2) نتائج الاختبار الحي

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| تنفيذ SQL | ✅ PASS | HTTP 201 |
| إنشاء عرض للمستخدم وحجزه | ✅ PASS | promo_id=db5bd33f-055d-4215-b82f-48e594e1c0fe status=pending_review HTTP 201 |
| منع المستخدم من تغيير الحالة | ✅ PASS | HTTP 403 — {"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \"user_promotions\""} |
| منع المستخدم من تعديل الحقول الإدارية (trigger) | ❌ FAIL | HTTP 200 — [{"id":"db5bd33f-055d-4215-b82f-48e594e1c0fe","user_id":"c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9","title":"عرض تجريبي للاختبار — شقة للإيجار في صنعاء","description":"هذا عرض تجريبي أُنشئ آلياً لاختبار رقابة العروض: يُحجز للمراجعة ثم يُعتمد ويُ |
| اعتماد الأدمن | ✅ PASS | HTTP 200 status=approved |
| نشر الأدمن | ✅ PASS | HTTP 200 status=published |
| حذف يدوي مخالف بسبب | ✅ PASS | listing_id=5ba2d363-90d7-48c8-9323-d1a99e61dced HTTP 200 result=true |
| تسجيل الحذف مرة واحدة | ✅ PASS | عدد صفوف delete_manual=1 |
| سجل الرقابة غير قابل للتعديل | ✅ PASS | HTTP 400 — {"code":"P0001","details":null,"hint":null,"message":"moderation_audit_log is append-only"} |

## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة

| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-26T02:52:01.466361+00:00 | promotion | db5bd33f-055d-4215-b82f-48e594e1c0fe | edit | pending_review | pending_review | محاولة | c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9 | moderation-test-1798253518757@example.org | {"admin_note":true,"rejection_reason":true} |
| 2 | 2026-12-26T02:52:02.786773+00:00 | promotion | db5bd33f-055d-4215-b82f-48e594e1c0fe | status_change | pending_review | approved | محاولة | c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9 | moderation-test-1798253518757@example.org | {"admin_note":true} |
| 3 | 2026-12-26T02:52:03.499024+00:00 | promotion | db5bd33f-055d-4215-b82f-48e594e1c0fe | status_change | approved | published | محاولة | c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9 | moderation-test-1798253518757@example.org | {"admin_note":true} |
| 4 | 2026-12-26T02:52:03.983316+00:00 | listing | 5ba2d363-90d7-48c8-9323-d1a99e61dced | delete_manual | pending_review | — | إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0) | c6266bb5-a0cb-45d3-85e0-cf8c1e1d7ad9 | moderation-test-1798253518757@example.org | {} |

## 4) ملاحظات

- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.
- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.
- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.
