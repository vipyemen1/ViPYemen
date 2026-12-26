# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0

- التاريخ (UTC): 2026-12-26T03:02:37.195Z
- الحساب التجريبي: moderation-test-1798254161759@example.org (id: f4b00077-5b43-40f0-b215-6a1a13c1865e) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.
- دور الحساب بعد الاختبار: user (أُعيد إلى مستخدم عادي).

## 1) تنفيذ ملف SQL المعتمد

- الملف: `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو دون تعديل.
- الوسيلة: Supabase Management API (project yubjinfqrrikxpcuwdum) — HTTP 201 — منفّذ: نعم

## 2) نتائج الاختبار الحي

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| تنفيذ SQL | ✅ PASS | HTTP 201 |
| إنشاء عرض للمستخدم وحجزه | ✅ PASS | promo_id=b5ab7082-ddca-437a-bd90-30317bab30cf status=pending_review HTTP 201 |
| منع المستخدم من تغيير الحالة | ✅ PASS | HTTP 403 — {"code":"42501","details":null,"hint":null,"message":"new row violates row-level security policy for table \"user_promotions\""} |
| منع المستخدم من تعديل الحقول الإدارية (trigger) | ❌ FAIL | HTTP 200 — [{"id":"b5ab7082-ddca-437a-bd90-30317bab30cf","user_id":"f4b00077-5b43-40f0-b215-6a1a13c1865e","title":"عرض تجريبي للاختبار — شقة للإيجار في صنعاء","description":"هذا عرض تجريبي أُنشئ آلياً لاختبار رقابة العروض: يُحجز للمراجعة ثم يُعتمد ويُ |
| اعتماد الأدمن | ✅ PASS | HTTP 200 status=approved |
| نشر الأدمن | ✅ PASS | HTTP 200 status=published |
| حذف يدوي مخالف بسبب | ✅ PASS | listing_id=f2bebeec-0256-4581-ac86-fc76776627a0 HTTP 200 result=true |
| تسجيل الحذف مرة واحدة | ✅ PASS | عدد صفوف delete_manual=1 |
| سجل الرقابة غير قابل للتعديل | ✅ PASS | HTTP 400 — {"code":"P0001","details":null,"hint":null,"message":"moderation_audit_log is append-only"} |

## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة

| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-26T03:02:45.769052+00:00 | promotion | b5ab7082-ddca-437a-bd90-30317bab30cf | edit | pending_review | pending_review | محاولة | f4b00077-5b43-40f0-b215-6a1a13c1865e | moderation-test-1798254161759@example.org | {"admin_note":true,"rejection_reason":true} |
| 2 | 2026-12-26T03:02:48.012981+00:00 | promotion | b5ab7082-ddca-437a-bd90-30317bab30cf | status_change | pending_review | approved | محاولة | f4b00077-5b43-40f0-b215-6a1a13c1865e | moderation-test-1798254161759@example.org | {"admin_note":true} |
| 3 | 2026-12-26T03:02:48.28917+00:00 | promotion | b5ab7082-ddca-437a-bd90-30317bab30cf | status_change | approved | published | محاولة | f4b00077-5b43-40f0-b215-6a1a13c1865e | moderation-test-1798254161759@example.org | {"admin_note":true} |
| 4 | 2026-12-26T03:02:48.803641+00:00 | listing | f2bebeec-0256-4581-ac86-fc76776627a0 | delete_manual | pending_review | — | إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0) | f4b00077-5b43-40f0-b215-6a1a13c1865e | moderation-test-1798254161759@example.org | {} |

## 4) ملاحظات

- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.
- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.
- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.
