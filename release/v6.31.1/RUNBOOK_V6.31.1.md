# Runbook واحد نهائي — ViP Yemen v6.31.1

هذه هي القائمة الوحيدة للخطوات اليدوية. نفّذها بهذا الترتيب بالضبط مرة واحدة.
لا تعتمد على أي قائمة من إصدار سابق.

## توضيح تسمية ملفات الهجرة

- الوسم `v6311` في اسم ملف الهجرة يعني «سلسلة 6.31» وليس «الإصدار 6.31.0 فقط».
- `20261222000000_v6311_integrated_system.sql` = منظومة الترابط والأتمتة (أُنجزت في 6.31.0).
- `20261223000000_v6311_quality_gate.sql` = بوابة الجودة والصورة البديلة (جديدة في 6.31.1).
- الترتيب الصحيح هو دائماً بحسب التاريخ/الاسم، وليس بحسب الوسم.

---

## 1) Supabase SQL Editor — المعاينة فقط (Dry Run)

**تنفيذ التنظيف الفعلي انتقل إلى الخطوة 3 بعد الهجرات، لأن جدول `system_jobs` يُنشأ في الهجرة الرابعة.**

1. افتح Supabase → SQL Editor.
2. الصق كامل محتوى `scripts/urgent-cleanup-preview-v6310.sql` ثم اضغط **Run**.
3. راجع الأعداد وقائمة ما سيخفى مع سبب كل إعلان. هذا الملف لا يعدّل أي شيء:
   لا يخفي إعلاناً، ولا يوقف مصدراً، ولا يجدول أي مهمة.
4. احفظ النتيجة للمقارنة بعد الخطوة 3.

## 2) الهجرات غير المطبقة — بهذا الترتيب

طبّق الملفات الخمسة التالية واحداً بعد الآخر في SQL Editor (أو `supabase db push`):

1. `supabase/migrations/20261221000000_v6309_ingest_pipeline.sql`
2. `supabase/migrations/20261221010000_v6309_platform_cleanup.sql`
3. `supabase/migrations/20261221020000_v6310_channel_anonymity.sql`
4. `supabase/migrations/20261222000000_v6311_integrated_system.sql`  ← وسم v6311 (6.31.0) — ينشئ `system_jobs`
5. `supabase/migrations/20261223000000_v6311_quality_gate.sql`       ← وسم v6311 (6.31.1)

كلها idempotent (آمنة عند إعادة التشغيل). بعد الهجرة الخامسة تحقق من:

- وجود جدول `public.system_jobs`.
- وجود عمودي `quality_override` و`quality_override_reason` في `public.listings`.
- وجود bucket باسم `listing-images` في Storage.
- وجود `app_config/automation_control` بقيمة `auto_publish_paused=true`.

## 3) Supabase SQL Editor — تنفيذ التنظيف العاجل (بعد الهجرات)

1. الصق كامل محتوى `scripts/urgent-cleanup-v6310.sql` ثم اضغط **Run**.
2. احفظ جدول النتيجة (الملخص + قائمة المخفي مع أسبابها). الأرقام المطلوبة:
   - «إجمالي الإعلانات المنشورة قبل التنظيف»
   - «عدد ما أُخفي في هذا التشغيل»
   - «عدد السليم الباقي منشوراً (active)»
   - «مصادر تلقائية أُوقفت مؤقتاً»
   - «رسائل قناة مجدولة للحذف»
3. الآن جدول `system_jobs` موجود، لذا تُجدول مهام `telegram_delete` لكل إخفاء أُرسل للقناة.
4. السكربت آمن لإعادة التشغيل، ولا يحذف أي إعلان. الإخفاء = `pending_review`.
5. السكربت يوقف المصادر النشطة ويحفظ معرفاتها في `app_config/automation_control.paused_source_ids`.
6. إن كنت شغّلت التنظيف سابقاً قبل الهجرات: أعد تشغيله الآن مرة واحدة. إعادة التشغيل تجدول `telegram_delete` لكل إعلان مخفي سابقاً ما يزال له `telegram_message_id`، ولا تخفي شيئاً جديداً.
7. ملاحظة: الهجرة الخامسة تضبط `auto_publish_paused=true`، لكن الدالة القديمة ما زالت تعمل حتى الخطوة 5. نفّذ الخطوة 3 مباشرة بعد الخطوة 2.

## 4) الأسرار — تحقق فقط (لا تغيّر القيم هنا)

في Supabase → Edge Functions → Secrets، تأكد من وجود:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHANNEL_ID` (أو القناة المحفوظة في `app_config/telegram_channel`)
- `INGEST_SECRET`

`SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY` يوفرهما Supabase تلقائياً للدوال.
لا تضع أي مفتاح داخل ملف أو رسالة.

في GitHub → Settings → Secrets → Actions، تأكد من:

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_PROJECT_REF`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `INGEST_SECRET`

## 5) نشر الدوال (Edge Functions) — ثلاث دوال

من جهازك بعد `supabase login` و`supabase link --project-ref yubjinfqrrikxpcuwdum`:

```bash
supabase functions deploy auto-ingest --no-verify-jwt
supabase functions deploy automation-worker --no-verify-jwt
supabase functions deploy telegram-admin --no-verify-jwt
```

`automation-worker` يعالج الآن `telegram_publish` و`telegram_delete`.
`auto-ingest` يدعم `action=sync` و`action=backfill`.
`telegram-admin` يرفض نشر أي إعلان ناقص إلا باستثناء صريح (`quality_override`).

ملاحظة: سير عمل GitHub `deploy-supabase-auto-ingest.yml` و`deploy-supabase-telegram-admin.yml` قد ينشران تلقائياً عند الدفع إلى `main` إذا كانت الأسرار مضبوطة. `automation-worker` يحتاج الأمر اليدوي أعلاه.

## 6) تشغيل الـworkflows والتحقق منها

1. GitHub → Actions → **Auto Ingest Cron** → Run workflow (أو انتظر الجدولة كل 30 دقيقة).
   - المصادر متوقفة من الخطوة 3، لذا `sync` لن يجلب شيئاً الآن.
   - الخطوة الثانية `backfill` تعالج المنشور (`active`/`sold`/`hired`/`vacant`) و`pending_review` معاً، بشرط وجود `source_url`. تستعيد الصور والأسعار والموقع والمواصفات من صفحة المصدر، وتعيد الصور إلى `listing-images`، وأي إعلان منشور يبقى ناقصاً يعود `pending_review`.
   - المخفي في الخطوة 3 يبقى `pending_review` لكن تُستكمل بياناته، ثم يمكن نشره من لوحة الأدمن.
2. GitHub → Actions → **Automation Worker** → Run workflow.
   - ينفّذ مهام `telegram_delete` المضافة في الخطوة 3 فيحذف رسائل الإعلانات المخفية من القناة.
3. أعد تشغيل **Auto Ingest Cron** يدوياً حتى ينتهي عدد الإعلانات الناقصة (يمكن تكراره، كل تشغيل يعالج حتى 40 إعلاناً).

## 7) بناء التطبيقين

من جذر المشروع بعد الدفع إلى `main`:

```bash
npm run build          # ويب + فحوص العقود TypeScript
npm run build:user     # تطبيق المستخدم (release.yml)
npm run build:admin    # تطبيق الأدمن (build-admin-apk.yml)
```

- `build:user` و`build:admin` يرسلان طلب البناء إلى GitHub Actions ويحتاجان `gh auth login`.
- الإصدار في كل الملفات الآن `6.31.1` ورقم البناء `6310100`.
- انشر الويب (Vercel) من `main`.

## 8) اختبار حي بسيناريو واحد

بعد اكتمال الخطوات 1–7:

1. افتح الويب وتطبيق المستخدم: تأكد أن الإعلان «yemen real estate» وأي إعلان مخفي لم يظهرا في الأقسام.
2. افتح إعلاناً كان ناقصاً في لوحة الأدمن (ويب أو تطبيق): يجب أن يظهر تنبيه أحمر «بوابة الجودة — ناقص: …» بالحقول الناقصة.
3. اضغط «قبول ونشر» على إعلان ناقص: يجب أن يُرفض ويظهر ما ينقصه. لا يظهر في الويب ولا التطبيق ولا القناة.
4. فعّل «استثناء صريح من الأدمن» واكتب السبب ثم انشر: يظهر في التطبيق والويب ويُرسل للقناة.
5. اضغط «قبول ونشر» على إعلان مكتمل (صورة + سعر أو «عند التواصل» + مدينة + نوع + مساحة): يظهر في الويب والتطبيق ويصل للقناة.
6. مع تفعيل إخفاء الهوية في `app_config/anonymity`: تحقق أن «عرض المصدر الأصلي» غير ظاهر في البطاقات وصفحات التفاصيل في الويب والتطبيق.
7. افتح صفحة تفاصيل عقار: عنوان واحد غير مكرر، لا وسوم «متاح/منشور»، لا قسم مواصفات فارغ، لا تذييل حقوق، والشريط العلوي تحت شريط حالة الهاتف، ولا تكرار للعنوان داخل الوصف.
8. تحقق من طابور `system_jobs`: مهام `telegram_delete` للرسائل المخفية أصبحت `done`.
9. عند الرغبة في إعادة تشغيل المصادر لاحقاً: أعد `is_active=true` للمعرفات المحفوظة في `paused_source_ids`، وأبقِ `auto_publish_paused=true` كي تدخل العناصر الجديدة «المراجعة» فقط.

## 9) ملاحظات سلامة

- لا تُعد تشغيل النشر التلقائي للقناة إلا بعد نجاح الاختبار الحي. الافتراضي الآن: متوقف.
- الإعلان الناقص لا يمكن أن ينتقل إلى `active` (النشر) حتى من قاعدة البيانات (trigger `trg_enforce_listing_quality`) إلا باستثناء صريح مسجّل.
- البوابة في قاعدة البيانات تمنع الانتقال إلى `active` فقط. أرشفة الإعلان القديم أو إرساله إلى `pending_review` أو تعديل محتوى إعلان بقي `active` أمور مسموحة ولا تمنعها البوابة.
- الإعدادات والإعلانات المخفية لا تُحذف؛ يمكن استعادتها من لوحة الأدمن بعد استكمال بياناتها.
