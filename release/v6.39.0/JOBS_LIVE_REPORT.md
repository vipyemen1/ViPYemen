# تقرير تشغيل التوظيف v6.39.0 — 2026-12-26T00:59:38.829Z

## اختبار مفتاح الإيقاف الموحد auto_publish_paused

- قبل الاختبار: false
- أثناء الإيقاف: worker paused=true HTTP 200؛ auto-ingest paused=true HTTP 200
- بعد إعادة التشغيل (false): worker paused=undefined HTTP 200
- الإعلانات النشطة قبل/بعد: 31 / 31 (بلا فقدان)
- النتيجة: PASS

## مزامنة الوظائف

- HTTP: 200 ok=true
- error: 

| المصدر | fetched | inserted | pending | published | telegram_posted |
|---|---|---|---|---|---|
| HR Yemen | 50 | 8 | 0 | 8 | 0 |
| باب اليمن | 1826 | 2 | 0 | 2 | 0 |

## قرارات كل وظيفة

| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |
|---|---|---|---|---|---|---|---|
| HR Yemen | Quality Improvement Focal Point | MSF | Hajjah (Abs) \| Posted: 24 Dec | 2027-01-02 | active | — |  |
| HR Yemen | مدير مختبرات بيطرية | Confidential | Hajjah (14) Jobs in Aden (12) Jobs i | 2027-01-05 | active | — |  |
| HR Yemen | Admin Assistant | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | District Coordinator | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | Finance Officer | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | FSL Officer | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | Logistics Officer | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | MEAL Officer | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| باب اليمن | Operations Officer | INSO | عدن | 2026-12-30 | active | — |  |
| باب اليمن | Mental Health Supervisor | MSF | عدن, لحج | 2026-12-28 | active | — |  |

## روابط حية

