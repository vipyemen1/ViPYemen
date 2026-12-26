# تقرير تشغيل التوظيف v6.39.0 — 2026-12-26T01:07:32.020Z

## اختبار مفتاح الإيقاف الموحد auto_publish_paused

- أثناء الإيقاف: worker paused=true HTTP 200؛ auto-ingest paused=true HTTP 200
- بعد إعادة التشغيل (false): worker paused=undefined HTTP 200
- الإعلانات النشطة قبل/بعد: 41 / 41
- النتيجة: PASS

## جدول المصادر (أول تشغيل: 10 من كل مصدر)

| المصدر | fetched | inserted | pending | published (نشط الآن) | telegram_posted | أسباب حجز الباقي |
|---|---|---|---|---|---|---|
| HR Yemen | 50 | 6 | 1 | 13 | 14 | duplicate: 11؛ غير ذات صلة باليمن: 1؛ خطأ مدينة (محجوز بعد التشغيل): 1 |
| باب اليمن | 1826 | 0 | 0 | 3 | 3 | duplicate: 13 |

## قرارات كل وظيفة (آخر 6 ساعات)

| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |
|---|---|---|---|---|---|---|---|
| HR Yemen | وظيفة WASH Assistant لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 215 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Project Manager لدى Al-Twasul — Marib Governorate, Yemen; regular field travel and occasional travel to Aden | Al-Twasul | Marib Governorate, Yemen; regular field travel and occasional travel to Aden | 2027-01-02 | active | 217 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة WASH Project Engineer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 216 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | مراجع حسابات | Confidential | sanaa-9b64e579 --> Close Track Your | 2027-01-20 | active | 218 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Senior Communications and Media Officer لدى Oxfam — Aden \| Posted: 22 Dec | Oxfam | Aden \| Posted: 22 Dec | 2027-01-05 | active | 219 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Project Manager لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 214 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Admin Assistant لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | 210 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| باب اليمن | وظيفة Mental Health Supervisor لدى MSF — عدن, لحج | MSF | عدن, لحج | 2026-12-28 | active | 213 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة District Coordinator لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 212 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Finance Officer لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | 206 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | مدير مختبرات بيطرية | Confidential | Hajjah (14) Jobs in Aden (12) Jobs i | 2027-01-05 | pending_review | 205 | محجوز v6.39.0 — خطأ محلل المدينة (الوظيفة في السعودية وليست في اليمن)؛ لا حذف، بانتظار قرار المالك |
| باب اليمن | وظيفة Operations Officer لدى INSO — عدن | INSO | عدن | 2026-12-30 | active | 209 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Quality Improvement Focal Point لدى MSF — Hajjah (Abs) \| Posted: 24 Dec | MSF | Hajjah (Abs) \| Posted: 24 Dec | 2027-01-02 | active | 204 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Logistics Officer لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | Hajjah City, Hajjah Governorate | 2027-01-02 | active | 207 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة MEAL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 208 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة FSL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | Bakil Al Mir District, Hajjah Governorate | 2027-01-02 | active | 211 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| باب اليمن | مساعد الالتزام والمخاطر ومكافحة الاحتيال | ONE CASH | عدن | 2027-01-24 | active | 203 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| حراجية | نشر المحتوى وادارة صفحات التواصل الاجتماعي ( عمل أونلاين) |  | الجوف |  | active | 173 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |

## روابط حية (3 وظائف على الأقل)

- وظيفة WASH Assistant لدى SSFD — Bakil Al Mir District, Hajjah Governorate — https://vi-p-yemen.vercel.app/job/2bd3b487-7c46-4b86-af66-4c58605be052 — تليجرام: https://t.me/Vipyemen/215 — المصدر: https://yemenhr.com/jobs/wash-assistant-ssfd-hajjah-201426e9
- وظيفة Project Manager لدى Al-Twasul — Marib Governorate, Yemen; regular field travel and occasional travel to Aden — https://vi-p-yemen.vercel.app/job/f64b2e68-d653-4577-89d4-bf374609bdee — تليجرام: https://t.me/Vipyemen/217 — المصدر: https://yemenhr.com/jobs/project-manager-al-twasul-marib-02859383
- وظيفة WASH Project Engineer لدى SSFD — Bakil Al Mir District, Hajjah Governorate — https://vi-p-yemen.vercel.app/job/dd49de17-c192-4437-951d-25c2652408b0 — تليجرام: https://t.me/Vipyemen/216 — المصدر: https://yemenhr.com/jobs/wash-project-engineer-ssfd-hajjah-46f46921
- مراجع حسابات — https://vi-p-yemen.vercel.app/job/7ade585a-e830-4478-9dba-a7e89e271669 — تليجرام: https://t.me/Vipyemen/218 — المصدر: https://yemenhr.com/jobs/mragaa-hsabat-confidential-sanaa-9b64e579
- وظيفة Senior Communications and Media Officer لدى Oxfam — Aden \| Posted: 22 Dec — https://vi-p-yemen.vercel.app/job/131868a7-0e98-4904-963e-24d63595d958 — تليجرام: https://t.me/Vipyemen/219 — المصدر: https://yemenhr.com/jobs/senior-communications-and-media-officer-oxfam-aden-e6cd7c3d

## سجل الإرسال لتليجرام

| message_id | العنوان | وقت الإرسال |
|---|---|---|
| 215 | وظيفة WASH Assistant لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:08.144+00:00 |
| 217 | وظيفة Project Manager لدى Al-Twasul — Marib Governorate, Yemen; regular field travel and occasional travel to Aden | 2026-12-26T01:04:14.01+00:00 |
| 216 | وظيفة WASH Project Engineer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:11.514+00:00 |
| 218 | مراجع حسابات | 2026-12-26T01:04:16.54+00:00 |
| 219 | وظيفة Senior Communications and Media Officer لدى Oxfam — Aden \| Posted: 22 Dec | 2026-12-26T01:04:19.361+00:00 |
| 214 | وظيفة Project Manager لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:05.061+00:00 |
| 210 | وظيفة Admin Assistant لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:01:03.577+00:00 |
| 213 | وظيفة Mental Health Supervisor لدى MSF — عدن, لحج | 2026-12-26T01:01:10.621+00:00 |
| 212 | وظيفة District Coordinator لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:01:08.029+00:00 |
| 206 | وظيفة Finance Officer لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:00:53.156+00:00 |
| 205 | مدير مختبرات بيطرية | 2026-12-26T01:00:50.1+00:00 |
| 209 | وظيفة Operations Officer لدى INSO — عدن | 2026-12-26T01:01:00.953+00:00 |
| 204 | وظيفة Quality Improvement Focal Point لدى MSF — Hajjah (Abs) \| Posted: 24 Dec | 2026-12-26T01:00:46.831+00:00 |
| 207 | وظيفة Logistics Officer لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:00:55.745+00:00 |
| 208 | وظيفة MEAL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:00:58.338+00:00 |
| 211 | وظيفة FSL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:01:05.76+00:00 |
| 203 | مساعد الالتزام والمخاطر ومكافحة الاحتيال | 2026-12-26T00:52:31.024+00:00 |
| 173 | نشر المحتوى وادارة صفحات التواصل الاجتماعي ( عمل أونلاين) | 2026-12-25T22:27:16.891+00:00 |

## المصادر وسجلات الجلب

- باب اليمن (https://al-yemen.com/index.xml) active=true status=jobs_parser_v6.39.0 last_run=2026-12-26T00:59:50.925+00:00 feed_items=1826
- باب اليمن (https://al-yemen.com/) active=true status=jobs_parser_v6.39.0 last_run=2026-12-26T01:03:14.406+00:00 feed_items=1826
- log 2026-12-26T01:03:14.406+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T00:59:50.925+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=2 pending=0 published=2 skipped_dup=9 tg=2 error=
- log 2026-12-26T00:54:26.84+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=2 tg=0 error=insert_error: QUALITY_GATE: عنوان عربي وصفي
- log 2026-12-26T00:51:41.334+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=1 pending=0 published=1 skipped_dup=1 tg=1 error=insert_error: QUALITY_GATE: عنوان عربي وصفي
- log 2026-12-23T22:09:04.654+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=
- log 2026-12-23T20:38:30.687+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=
- log 2026-12-23T20:31:10.865+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=
- log 2026-12-23T20:21:58.129+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=
- log 2026-12-20T21:24:55.548+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=10 pending=0 published=0 skipped_dup=1 tg=0 error=telegram_error: Bad Request: chat not found; telegram_error: Bad Request: chat not found; telegram_error: Bad Request: chat not found; telegram_error: Bad Request: chat not found; 

## ReliefWeb والأمم المتحدة

- ReliefWeb API تعيد 403 لأن appname غير معتمد؛ بانتظار اعتماد المالك appname. الأمم المتحدة محظورة تشغيلياً حتى وصوله.
