# تقرير تشغيل التوظيف v6.39.0 — 2026-12-26T03:02:38.896Z

## اختبار مفتاح الإيقاف الموحد auto_publish_paused

- أثناء الإيقاف: worker paused=true HTTP 200؛ auto-ingest paused=true HTTP 200
- بعد إعادة التشغيل (false): worker paused=undefined HTTP 200
- الإعلانات النشطة قبل/بعد: 41 / 41
- النتيجة: PASS

## جدول المصادر (أول تشغيل: 10 من كل مصدر)

| المصدر | fetched | inserted | pending | published (نشط الآن) | telegram_posted | أسباب حجز الباقي |
|---|---|---|---|---|---|---|
| HR Yemen | 50 | 6 | 1 | 30 | 23 | duplicate: 11؛ غير ذات صلة باليمن: 1؛ خطأ مدينة (محجوز بعد التشغيل): 1 |
| باب اليمن | 1826 | 0 | 0 | 3 | 3 | duplicate: 13 |

## قرارات كل وظيفة (آخر 6 ساعات)

| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |
|---|---|---|---|---|---|---|---|
| HR Yemen | وظيفة Food Security Officer لدى ADO — Raymah \| Posted: 20 Dec | ADO | Raymah \| Posted: 20 Dec | 2026-12-29 | active | 228 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Humanitarian Hub Assistant لدى Stars Orbit — Aden - Yemen Type of | Stars Orbit | Aden - Yemen Type of | 2026-12-27 | active | 231 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة WPE Assistant لدى IRC — Lahj BACKGROUND: The International | IRC | Lahj BACKGROUND: The International | 2027-01-03 | active | 229 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Compliance Officer لدى LMMPO — Raymah Health & Nutrition Officer AD | LMMPO | Raymah Health & Nutrition Officer AD | 2026-12-30 | active | 230 | بوابة الوظائف v6.39.0 — اجتاز الشروط (نشر تلقائي) |
| HR Yemen | وظيفة Health & Nutrition Officer لدى ADO — Raymah \| Posted: 20 Dec | ADO | اليمن | 2026-12-29 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Project Assistant لدى Amideast — Aden \| Posted: 21 Dec | Amideast | اليمن | 2026-12-30 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Information Management Officer لدى Concern — Aden \| Posted: 20 Dec | Concern | اليمن | 2027-01-03 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Physiotherapy Specialist لدى IRVD — Yemen &ndash; Seiyun | IRVD | اليمن | 2026-12-27 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Logistics Officer لدى All Girls Foundation — Raymah &ndash; Al Ja&rsquo;Fariyyah | All Girls Foundation | اليمن | 2026-12-31 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Project Manager لدى All Girls Foundation — Raymah &ndash; Al Ja&rsquo;Fariyyah | All Girls Foundation | اليمن | 2026-12-27 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة MEAL Officer لدى All Girls Foundation — Raymah &ndash; Al Ja&rsquo;Fariyyah | All Girls Foundation | اليمن | 2026-12-27 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Finance Officer – Budgeting and Reporting لدى Action for Humanity — Aden \| Posted: 21 Dec | Action for Humanity | اليمن | 2026-12-26 | active | — | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Field FSL Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | NAHR | اليمن | 2026-12-26 | active | 222 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Ortho-prosthetist لدى ICRC — sanaa-8b956c89 --> Close Track Your | ICRC | اليمن | 2027-01-04 | active | 220 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Field Protection Project Coordinator لدى NAHR — Hajjah \| Posted: 22 Dec | NAHR | اليمن | 2026-12-26 | active | 221 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Health Officer لدى SSFD — Hajjah \| Posted: 22 Dec | SSFD | اليمن | 2026-12-31 | active | 224 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Field Protection Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | NAHR | اليمن | 2026-12-26 | active | 223 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Senior Communications and Media Officer لدى Oxfam — Aden \| Posted: 22 Dec | Oxfam | اليمن | 2027-01-05 | active | 219 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة WASH Project Engineer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 216 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Project Manager لدى Al-Twasul — Marib Governorate, Yemen; regular field travel and occasional travel to Aden | Al-Twasul | اليمن | 2027-01-02 | active | 217 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Project Manager لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 214 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | مراجع حسابات | Confidential | اليمن | 2027-01-20 | active | 218 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة WASH Assistant لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 215 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | مدير مختبرات بيطرية | Confidential | اليمن | 2027-01-05 | pending_review | 205 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| باب اليمن | وظيفة Operations Officer لدى INSO — عدن | INSO | عدن | 2026-12-30 | active | 209 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة FSL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 211 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Logistics Officer لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 207 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Admin Assistant لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 210 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة MEAL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 208 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Quality Improvement Focal Point لدى MSF — Hajjah (Abs) \| Posted: 24 Dec | MSF | اليمن | 2027-01-02 | active | 204 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| باب اليمن | وظيفة Mental Health Supervisor لدى MSF — عدن, لحج | MSF | عدن | 2026-12-28 | active | 213 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة Finance Officer لدى SSFD — Hajjah City, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 206 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| HR Yemen | وظيفة District Coordinator لدى SSFD — Bakil Al Mir District, Hajjah Governorate | SSFD | اليمن | 2027-01-02 | active | 212 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |
| باب اليمن | مساعد الالتزام والمخاطر ومكافحة الاحتيال | ONE CASH | عدن | 2027-01-24 | active | 203 | بوابة الجودة — بانتظار المراجعة (الحجر مفعّل، لا نشر تلقائي) |

## روابط حية (3 وظائف على الأقل)

- وظيفة Food Security Officer لدى ADO — Raymah \| Posted: 20 Dec — https://vi-p-yemen.vercel.app/job/60606974-6d16-4a18-8909-4bf62350c0e7 — تليجرام: https://t.me/Vipyemen/228 — المصدر: https://yemenhr.com/jobs/food-security-officer-ado-raymah-6b0bc38f
- وظيفة Humanitarian Hub Assistant لدى Stars Orbit — Aden - Yemen Type of — https://vi-p-yemen.vercel.app/job/83c725e8-6f3a-4a9d-b34b-65b0c522268e — تليجرام: https://t.me/Vipyemen/231 — المصدر: https://yemenhr.com/jobs/humanitarian-hub-assistant-stars-orbit-aden-e6feca94
- وظيفة WPE Assistant لدى IRC — Lahj BACKGROUND: The International — https://vi-p-yemen.vercel.app/job/e28ba430-ed36-4242-9d68-c85967a30923 — تليجرام: https://t.me/Vipyemen/229 — المصدر: https://yemenhr.com/jobs/wpe-assistant-irc-lahij-5e5ce4f8
- وظيفة Compliance Officer لدى LMMPO — Raymah Health & Nutrition Officer AD — https://vi-p-yemen.vercel.app/job/590a9d18-9a84-4dbb-9412-f594a1454fd0 — تليجرام: https://t.me/Vipyemen/230 — المصدر: https://yemenhr.com/jobs/compliance-officer-lmmpo-sanaa-9101c91d
- وظيفة Health & Nutrition Officer لدى ADO — Raymah \| Posted: 20 Dec — https://vi-p-yemen.vercel.app/job/17d0bdb4-4d48-489e-93f8-8576d85aa66d — المصدر: https://yemenhr.com/jobs/health-nutrition-officer-ado-raymah-c07f0b06

## سجل الإرسال لتليجرام

| message_id | العنوان | وقت الإرسال |
|---|---|---|
| 228 | وظيفة Food Security Officer لدى ADO — Raymah \| Posted: 20 Dec | 2026-12-26T02:54:12.43+00:00 |
| 231 | وظيفة Humanitarian Hub Assistant لدى Stars Orbit — Aden - Yemen Type of | 2026-12-26T02:54:31.457+00:00 |
| 229 | وظيفة WPE Assistant لدى IRC — Lahj BACKGROUND: The International | 2026-12-26T02:54:27.07+00:00 |
| 230 | وظيفة Compliance Officer لدى LMMPO — Raymah Health & Nutrition Officer AD | 2026-12-26T02:54:29.054+00:00 |
| 222 | وظيفة Field FSL Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | 2026-12-26T01:10:08.787+00:00 |
| 220 | وظيفة Ortho-prosthetist لدى ICRC — sanaa-8b956c89 --> Close Track Your | 2026-12-26T01:10:03.271+00:00 |
| 221 | وظيفة Field Protection Project Coordinator لدى NAHR — Hajjah \| Posted: 22 Dec | 2026-12-26T01:10:06.277+00:00 |
| 224 | وظيفة Health Officer لدى SSFD — Hajjah \| Posted: 22 Dec | 2026-12-26T01:10:15.232+00:00 |
| 223 | وظيفة Field Protection Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | 2026-12-26T01:10:11.318+00:00 |
| 219 | وظيفة Senior Communications and Media Officer لدى Oxfam — Aden \| Posted: 22 Dec | 2026-12-26T01:04:19.361+00:00 |
| 216 | وظيفة WASH Project Engineer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:11.514+00:00 |
| 217 | وظيفة Project Manager لدى Al-Twasul — Marib Governorate, Yemen; regular field travel and occasional travel to Aden | 2026-12-26T01:04:14.01+00:00 |
| 214 | وظيفة Project Manager لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:05.061+00:00 |
| 218 | مراجع حسابات | 2026-12-26T01:04:16.54+00:00 |
| 215 | وظيفة WASH Assistant لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:04:08.144+00:00 |
| 205 | مدير مختبرات بيطرية | 2026-12-26T01:00:50.1+00:00 |
| 209 | وظيفة Operations Officer لدى INSO — عدن | 2026-12-26T01:01:00.953+00:00 |
| 211 | وظيفة FSL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:01:05.76+00:00 |
| 207 | وظيفة Logistics Officer لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:00:55.745+00:00 |
| 210 | وظيفة Admin Assistant لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:01:03.577+00:00 |
| 208 | وظيفة MEAL Officer لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:00:58.338+00:00 |
| 204 | وظيفة Quality Improvement Focal Point لدى MSF — Hajjah (Abs) \| Posted: 24 Dec | 2026-12-26T01:00:46.831+00:00 |
| 213 | وظيفة Mental Health Supervisor لدى MSF — عدن, لحج | 2026-12-26T01:01:10.621+00:00 |
| 206 | وظيفة Finance Officer لدى SSFD — Hajjah City, Hajjah Governorate | 2026-12-26T01:00:53.156+00:00 |
| 212 | وظيفة District Coordinator لدى SSFD — Bakil Al Mir District, Hajjah Governorate | 2026-12-26T01:01:08.029+00:00 |
| 203 | مساعد الالتزام والمخاطر ومكافحة الاحتيال | 2026-12-26T00:52:31.024+00:00 |

## المصادر وسجلات الجلب

- باب اليمن (https://al-yemen.com/index.xml) active=true status=jobs_parser_v6.39.0 last_run=2026-12-26T01:35:34.485+00:00 feed_items=1826
- باب اليمن (https://al-yemen.com/) active=true status=jobs_parser_v6.39.0 last_run=2026-12-26T02:53:41.748+00:00 feed_items=1826
- log 2026-12-26T02:53:41.748+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T01:35:34.485+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T01:23:00.677+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T01:09:11.252+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T01:03:14.406+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=13 tg=0 error=
- log 2026-12-26T00:59:50.925+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=2 pending=0 published=2 skipped_dup=9 tg=2 error=
- log 2026-12-26T00:54:26.84+00:00 source=348981ee-30aa-4ea7-b0e9-702161e25253 fetched=1826 inserted=0 pending=0 published=0 skipped_dup=2 tg=0 error=insert_error: QUALITY_GATE: عنوان عربي وصفي
- log 2026-12-26T00:51:41.334+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=1826 inserted=1 pending=0 published=1 skipped_dup=1 tg=1 error=insert_error: QUALITY_GATE: عنوان عربي وصفي
- log 2026-12-23T22:09:04.654+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=
- log 2026-12-23T20:38:30.687+00:00 source=255a1459-2f93-40d3-a8f1-a129f8cbdbad fetched=11 inserted=0 pending=0 published=0 skipped_dup=7 tg=0 error=

## ReliefWeb والأمم المتحدة

- ReliefWeb API تعيد 403 لأن appname غير معتمد؛ بانتظار اعتماد المالك appname. الأمم المتحدة محظورة تشغيلياً حتى وصوله.
