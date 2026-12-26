# تقرير تشغيل التوظيف v6.39.0 — 2026-12-26T01:03:02.014Z

## اختبار مفتاح الإيقاف الموحد auto_publish_paused

- قبل الاختبار: false
- أثناء الإيقاف: worker paused=true HTTP 200؛ auto-ingest paused=true HTTP 200
- بعد إعادة التشغيل (false): worker paused=undefined HTTP 200
- الإعلانات النشطة قبل/بعد: 41 / 41 (بلا فقدان)
- النتيجة: PASS

## مزامنة الوظائف

- HTTP: 200 ok=true
- error: 

| المصدر | fetched | inserted | pending | published | telegram_posted |
|---|---|---|---|---|---|
| HR Yemen | 50 | 6 | 0 | 6 | 0 |
| باب اليمن | 1826 | 0 | 0 | 0 | 0 |

## قرارات كل وظيفة

| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |
|---|---|---|---|---|---|---|---|
| HR Yemen | Project Manager | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | WASH Assistant | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | WASH Project Engineer | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | — |  |
| HR Yemen | Project Manager | Al-Twasul | Marib Governorate, Yemen; regular field travel and occasional travel to Aden | 2027-01-02 | active | — |  |
| HR Yemen | مراجع حسابات | Confidential | sanaa-9b64e579 --> Close Track Your | 2027-01-20 | active | — |  |
| HR Yemen | Senior Communications and Media Officer | Oxfam | Aden \| Posted: 22 Dec | 2027-01-05 | active | — |  |

## روابط حية

