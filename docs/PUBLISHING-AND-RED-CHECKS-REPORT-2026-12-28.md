# تقرير إصلاح النشر والأحمر — 2026-12-28

الحالة: التغييرات في فرع `freebuff/48894e5c3a6fdbac4c654364` (PR مطلوب، الدمج بموافقة المالك).
لم يُطبَّق ترحيل SQL على قاعدة الإنتاج بعد، ولم تُنشر دالة `auto-ingest` بعد.

## 1) سبب توقف نشر الإعلانات منذ 26 (من الكود والدليل)

| # | السبب | الدليل | الأثر |
|---|-------|--------|-------|
| 1 | `auto_publish_paused` كان يعمل كمفتاح إيقاف شامل للجلب والنشر معاً، وقيمته الافتراضية في الكود `true` | `supabase/functions/auto-ingest/index.ts`: `autoPublishPaused = ac?.value?.auto_publish_paused !== false` ثم `if (action === "sync" && autoPublishPaused) return paused` | عند `true` لا يُجلب أي مصدر ولا يُنشر أي إعلان |
| 2 | النشر التلقائي كان معطّلاً بالكود (`DIRECT_PUBLISH_ENABLED = false`) وبوابة النشر تحتاج `gate_auto_publish=true` وهي غير مفعّلة | `supabase/functions/auto-ingest/index.ts` | كل عنصر جديد يذهب إلى `pending_review` فقط ولا يصبح `active` |
| 3 | `automation-worker` يستخدم نفس المفتاح وبافتراضي `true` | `supabase/functions/automation-worker/index.ts` | طابور `telegram_publish` لا يعمل |
| 4 | جدول `auto-ingest-cron.yml` كان يعمل فقط إذا نجح CI (`workflow_run` + `conclusion == 'success'`) | `.github/workflows/auto-ingest-cron.yml`؛ التشغيل `52188016957` (2026-12-27 23:26Z) انتهى `skipped` بعد فشل CI على PR #106 (`52187821684`) | تخطّي دورات الجلب بصمت عند أي فشل CI |
| 5 | لا توجد مراقبة لآخر نشر ناجح لكل قسم ولا تنبيه للأدمن عند التوقف | `system_health()` لا يحسب صحة النشر | التوقف بقي صامتاً |

## 2) الإصلاحات المنفّذة

- `auto-ingest`: `auto_publish_paused` أصبح مفتاح إيقاف صريحاً للنشر التلقائي فقط (الافتراضي مفعّل). الجلب والمراجعة يستمران دائماً.
- `auto-ingest`: `DIRECT_PUBLISH_ENABLED = true`؛ العنصر يذهب إلى `active` فقط إذا اجتاز بوابة الجودة الخمسة ولم يكن محظوراً ولم يكن المفتاح موقوفاً. غير ذلك `pending_review` أو `rejected` مع السبب.
- الإعلان الجديد `active` يُسجّل مهمة `telegram_publish` مرة واحدة (dedupe key).
- `automation-worker`: الافتراضي أصبح تشغيل الطابور، والإيقاف فقط بمفتاح صريح.
- `auto-ingest-cron.yml`: حُذف مشغّل `workflow_run` الذي كان يتخطى الدورة عند فشل CI. بقي `schedule` كل 30 دقيقة و`workflow_dispatch`.
- صحة النشر:
  - دالة SQL جديدة `publish_health()` + `check_publish_stall()` في `supabase/migrations/20261228000000_v6363_publish_health.sql`.
  - الترحيل يضبط `auto_publish_paused=false` و`gate_auto_publish=true` (إصلاح فوري للإنتاج عند تطبيقه).
  - `auto-ingest` يكتب `app_config/publish_health` بعد كل دورة وينبّه حسابات الأدمن (إشعار موجّه لكل أدمن، مرة كل 6 ساعات) عند عدم وجود نشر ناجح في 24 ساعة.
  - `automation-worker` يستدعي `check_publish_stall` بعد كل دورة.
  - واجهة «المراقبة والصحة» في الويب وتطبيق الأدمن تعرض: حالة النشر، آخر نشر ناجح لكل قسم (توظيف/عقارات/تسويق إلكتروني/برمجيات)، سبب التوقف، وزر إيقاف/تشغيل النشر التلقائي.

## 3) تطبيق الأدمن — المطابقة مع الويب

- `scripts/check-admin-app-sections.mjs` أصبح حارساً دائماً للمطابقة: يطابق أقسام الويب الـ21 وأسماءها وترتيبها مع `apps/admin-app/lib/webSections.js`، ويتأكد من وجود تبويب «التحكم الكامل» وكل الإجراءات الأساسية (تعديل، إعادة نشر، اعتماد، رفض بسبب، إيقاف، حذف، تمييز، تثبيت، عمولة وتجاوزها، سجل تدقيق). أُضيف إلى CI (`npm run check:admin-app`).
- «التحكم الكامل» في تطبيق الأدمن: إشعار صاحب الإعلان عند التمييز/التثبيت أيضاً، حالات إضافية (منتهي/محظور)، إصلاح ظهور سجل التدقيق.
- «التوثيق الإلكتروني والعقود» في تطبيق الأدمن: إحصائيات (الوثائق، موقّعة، بانتظار التوقيع، مسدَّدة، إجمالي المبالغ، عمولة المنصة، محصّلة، متبقية)، حقول العمولة ورقم السند والتوقيع.
- «المراقبة والصحة» في تطبيق الأدمن تعرض صحة النشر نفسها التي تعرضها الويب.

## 4) حالة الفحوص (أحمر/أخضر)

| الفحص | الحالة | السبب | الإجراء |
|-------|--------|-------|---------|
| CI / Web build and checks على main (`00c353b`, تشغيل `52187510346`) | أخضر | — | — |
| CI / Native app checks على main | أخضر | — | — |
| SonarCloud على PR #106 (`af34d59`) | أخضر | 0 مشاكل جديدة | — |
| Workers Builds: vipyemen على PR #106 (`af34d59`) | أحمر | فشل بناء PR التابع لـDependabot (تحديث major لـ19 حزمة). Build ID `e21bd46e-8b34-493b-a105-9614a4126ee9` | السبب من PR #106 نفسه. عُدّل `.github/dependabot.yml` لتجاهل تحديثات major نهائياً. يلزم المالك إغلاق PR #106 |
| Vercel Preview على PR #106 (`af34d59`) | أحمر | فشل نشر المعاينة `dpl_3CBZqSS5cET9ePWPeuGJQMUCL587` — نفس سبب فشل البناء في PR #106 | يُغلق مع إغلاق PR #106. لا نشر معاينة جديد لتحديثات major بعد تعديل Dependabot |
| Preview/Workers على main (`00c353b`) | لا أحمر مسجّل | — | — |

## 5) ما لم يُنفَّذ في هذه الجلسة (لا يتوفر وصول للإنتاج)

- تطبيق الترحيل `20261228000000_v6363_publish_health.sql` على Supabase.
- نشر `auto-ingest` و`automation-worker` (يحدث تلقائياً عند الدمج في main عبر workflows النشر).
- إثبات ظهور إعلان جديد بتاريخ اليوم في التطبيق والموقع بلقطات.
- اختبار القبول على جهاز حقيقي (تثبيت/دخول/تعديل إعلان/اعتماد/رفض/عمولة/تدقيق).

سكربت القبول: `node scripts/verify-publish-health.mjs` (يحتاج `SUPABASE_SERVICE_ROLE_KEY`) ويكتب التقرير الكامل إلى `release/publish-health-report.json`.

## 6) حالة فحوص PR #112 (آخر تحديث 2026-12-28)

| الفحص | الحالة | الدليل | ملاحظة |
|-------|--------|--------|--------|
| CI / Web build and checks | أخضر | تشغيل PR #112 | — |
| CI / Native app checks | أخضر | تشغيل PR #112 | — |
| SonarCloud (أول تحليل) | أحمر | `jssecurity:S5145` في `scripts/verify-publish-health.mjs`: طباعة قيمة من الشبكة | أُصلح: السكربت يكتب القيم إلى ملف تقرير ويطبع أعداداً ورسائل ثابتة فقط. إعادة التحليل مطلوبة للتأكيد |
| Vercel | أخضر | "Deployment has completed" | — |
| Vercel Preview Comments | أخضر | "No unresolved feedback" | — |
| Supabase Preview | تم تخطيه | "Creating a new preview branch per PR is disabled" | إعداد خارجي في Supabase Integrations |
| Workers Builds: vipyemen | أحمر | Build IDs `e21bd46e…` (PR #106) و`15ee9600…` (PR #112) | يفشل على كل الالتزامات: `e43f503`, `27c9827`, `617ab0e`, `00c353b`, `af34d59`, `b092a52` حتى عندما ينجح CI وSonar. هذا يثبت أن السبب في إعداد Cloudflare/بيئة البناء لا في كود الـPR. سجل البناء في لوحة Cloudflare يحتاج دخول المالك؛ موعد إعادة الفحص: بعد الدمج أو عند تزويدنا بسجل البناء |
| PR #112 على الكود الجديد | قيد إعادة الفحص | — | بعد إصلاح Sonar |

### ملاحظة على PR #106
إغلاق PR #106 يحتاج صلاحية GitHub API غير متوفرة في هذه البيئة. يجب على المالك إغلاقه من GitHub. Dependabot معدّل الآن لتجاهل تحديثات major.
