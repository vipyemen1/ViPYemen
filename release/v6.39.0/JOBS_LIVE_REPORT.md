# تقرير تشغيل التوظيف v6.39.0 — 2026-12-26T03:04:28.101Z

## اختبار مفتاح الإيقاف الموحد auto_publish_paused

- قبل الاختبار: false
- أثناء الإيقاف: worker paused=true HTTP 200؛ auto-ingest paused=true HTTP 200
- بعد إعادة التشغيل (false): worker paused=undefined HTTP 200
- الإعلانات النشطة قبل/بعد: 66 / 66 (بلا فقدان)
- النتيجة: PASS

## مزامنة الوظائف

- HTTP: 200 ok=true
- error: 

| المصدر | fetched | inserted | pending | published | telegram_posted |
|---|---|---|---|---|---|
| HR Yemen | 50 | 4 | 0 | 4 | 0 |
| باب اليمن | 1826 | 0 | 0 | 0 | 0 |

## قرارات كل وظيفة

| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |
|---|---|---|---|---|---|---|---|
| HR Yemen | مشرف مبيعات | Confidential | Hajjah (14) Jobs in Aden (12) Jobs i | 2027-01-19 | active | — |  |
| HR Yemen | مشرف عمليات الشحن والخدمات اللوجستية | WEPS | sanaa-a9e1d02f --> Close Track Your | 2027-01-16 | active | — |  |
| HR Yemen | مدير مبيعات | Confidential | Hajjah (14) Jobs in Aden (12) Jobs i | 2027-01-17 | active | — |  |
| HR Yemen | Business Development & Reporting Coordinator | Islamic Relief | Aden | 2026-12-30 | active | — |  |

## روابط حية

