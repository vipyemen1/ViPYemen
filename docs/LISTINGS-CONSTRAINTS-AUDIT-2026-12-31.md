# جرد قيود CHECK على `public.listings` ومطابقة نماذج التحرير (2026-12-31)

## المصدر الحي وطريقة التحقق

- قراءة حية عبر PostgREST بمفتاح anon العام المستخرج من JS الموقع الحي `https://vi-p-yemen.vercel.app`.
- `GET /rest/v1/listings?select=*&limit=1` أعاد 34 عموداً (الجرد في `docs/LISTINGS-FIELDS-MAPPING-2026-12-31.md`).
- **فحص القسم الحي دون إدراج صف:** أُرسل `POST /rest/v1/listings` بقيمة `source_url` مكررة (تضمن فشل unique) وبلا `title` (يضمن فشل not-null)، فلم يُنشأ أي صف. النتائج:
  - `jobs`، `real_estate`، `e_marketing`: تجاوزت القيد ووصلت إلى خطأ `23505 duplicate key ... listings_source_url_key`.
  - `software`: رُفض بـ `23514 new row for relation "listings" violates check constraint "listings_category_check"`.
  - `realestate`، `emarket`، `market`، `general`: رفضتها سياسة RLS العامة `42501` (لأن سياسة الإدراج العام لا تسمح بها أصلاً).
  - عدد الصفوف العامة بقي 122 قبل وبعد الفحص.
- **حدود الوصول:** `pg_get_constraintdef` و`pg_constraint` يحتاجان `service_role` أو جلسة SQL، وغير متوفرين في بيئة التنفيذ. لذلك:
  - تعريف قيد القسم مثبت بالفحص الحي أعلاه ومطابق لهجرة v6300.
  - تعريف قيد الحالة مأخوذ من هجرة v6309 المطبقة حياً (الأعمدة التي أضافتها لاحقاً مثل `review_status` و`quality_override` موجودة في الجدول الحي)، ولا توجد هجرة لاحقة عدّلته.
  - لا يوجد أي قيد check على `currency` في سلسلة الهجرات ولا في الفحص الحي.
- **حدود قراءة الصفوف:** سياسة `public_read_active_listings` تعرض للعامة الصفوف `active` غير المنتهية فقط. لا توجد جلسة مشرف لقراءة الصفوف المخفية (`pending_review`، `archived`، `rejected` وغيرها). الصفوف المقروءة حياً (122) لا تحتوي أي قيمة خارج القيد، ولا يمكن وجود صف قديم مخالف لأن القيد الحالي validated على الجدول.

## 1) قيود CHECK الفعلية والقيم المسموحة

| القيد | الحقل | التعريف الفعلي | القيم المسموحة | الاسم العربي المعتمد |
| --- | --- | --- | --- | --- |
| `listings_category_check` | `category` | `category in ('jobs','real_estate','e_marketing')` | `jobs` | التوظيف |
| | | | `real_estate` | العقاري |
| | | | `e_marketing` | السوق والتسويق الإلكتروني |
| `listings_status_lifecycle_v6309_check` | `status` | `status in ('active','pending_review','expired','sold','hired','vacant','archived','blocked','rejected')` | `active` | منشور |
| | | | `pending_review` | بانتظار الاعتماد |
| | | | `expired` | منتهي |
| | | | `sold` | مباع |
| | | | `hired` | تم التعيين |
| | | | `vacant` | شاغر |
| | | | `archived` | موقوف |
| | | | `blocked` | محظور |
| | | | `rejected` | مرفوض |

**العملة `currency`:** لا يوجد قيد CHECK. القيم الحية: `null`، `YER`، `USD`، `SAR`. اعتمد النموذجان `YER` و`USD` و`SAR` كرموز صحيحة، مع حفظ أي رمز ثلاثي قديم كما هو عند التحرير (لا يُستبدل قسرياً).

### القيم الموجودة فعلاً في الصفوف الحية المقروءة (122 صفاً)

| الحقل | التوزيع الفعلي |
| --- | --- |
| `category` | `jobs`: 87 · `real_estate`: 26 · `e_marketing`: 9 |
| `status` | `active`: 122 |
| `currency` | `null`: 88 · `USD`: 23 · `YER`: 8 · `SAR`: 3 |
| `origin` | `auto_ingest`: 122 |

## 2) مقابلة قيم النماذج بالقيد

### ما كان يُرسل سابقاً

| النموذج | القسم | المشكلة |
| --- | --- | --- |
| تطبيق الأدمن (شاشة التحكم الكامل) | `realestate`، `emarket`، `market`، `jobs` | `realestate` و`emarket` و`market` كلها غير مسموحة في القيد الحي. `market` لا وجود له في الجدول. |
| ويب الأدمن (`AdminListingsControl`) | `realestate`، `emarket`، `market`، `jobs` | نفس المشكلة؛ و`updateListingFull` كان يطبّع إلى `emarket` غير المسموح. |
| استخراج Poe | `realestate`، `emarket`، `market` | كان يضعها في النموذج كما هي. |

### التطبيع المعتمد الآن

- المصدر الوحيد: `config/listings-constraints.json` (نسخة مطابقة في `apps/admin-app/lib/listings-constraints.json`).
- الخيارات في النموذجين تُبنى من `CATEGORY_OPTIONS` و`STATUS_OPTIONS` و`CURRENCY_OPTIONS`: القيمة المرسلة رمز الجدول، والنص العربي اسم عرض فقط.
- التطبيع قبل الإرسال:
  - `realestate` / `real-estate` / `aqar` / «العقاري» ← `real_estate`
  - `emarket` / `emarketing` / `marketing` / `digital` / `market` / «السوق» / «التسويق الإلكتروني» ← `e_marketing`
  - `job` / «الوظائف» ← `jobs`
  - أي قيمة قسم غير معروفة ← `e_marketing` (مع إظهار القيم المسموحة في رسالة الخطأ)
- الحالة: `pending`←`pending_review`، `published`←`active`، `paused`←`archived`، `draft`←`pending_review`. كل الأفعال في النموذجين ترسل `active` أو `rejected` أو `archived` وكلها مسموحة.
- العملة: تُطبَّع إلى رمز كبير `YER`/`USD`/`SAR`؛ الأسماء العربية تُحوَّل للرمز؛ أي رمز ثلاثي آخر يُحفظ كما هو.
- `software`: قيد القسم الحي يرفضه. لا يعرضه نموذج تحرير الأدمن. إرسال المستخدم العام لقسم «البرمجيات» يُرفض الآن برسالة عربية واضحة بدل نص القاعدة الخام (يحتاج قرار مالك إن أراد إضافة `software` إلى القيد).

### الصفوف القديمة خارج القيد

- لا توجد قيم قسم خارج القيد في الصفوف الحية المقروءة، والقيد نفسه يمنع وجودها.
- دفاعياً: عند فتح التعديل يُطبَّع القسم والحالة والعملة، وعند الحفظ تُطبَّع مرة أخرى قبل الإرسال من التطبيق والويب، فلا يفشل حفظ إعلان لم يتغير قسمه بسبب قيمة قديمة (`realestate`/`emarket`/`market`).

## 3) ترجمة رسائل القيود

`translateListingError` في وحدتي القيود يقرأ اسم القيد من رسالة PostgreSQL ويعيد رسالة عربية تذكر الحقل والقيمة المرفوضة والقيم المسموحة، مثلاً:

- `new row for relation "listings" violates check constraint "listings_category_check"` مع `category: 'realestate'` ←
  «رفضت قاعدة البيانات القسم «realestate» (العقاري). القيم المسموحة: jobs (التوظيف)، real_estate (العقاري)، e_marketing (السوق والتسويق الإلكتروني). (قيد listings_category_check)»
- قيد الحالة ← «رفضت قاعدة البيانات الحالة «...». القيم المسموحة: ... (قيد listings_status_lifecycle_v6309_check)»
- يُستخدم في: تطبيق الأدمن (الحفظ، حالات الإعلان، قائمة الطلبات)، وويب الأدمن (`updateListingFull` و`setListingState`)، و`submissions` في `backendShim`.

## 4) الفحص الآلي

`npm run constraints:listings` (مضاف إلى `check:admin-app` في CI) يشغّل `scripts/check-listings-constraints.mjs` ويتحقق من:

1. قيم `category` و`status` في العقد تطابق قيدَي CHECK المستخرجين من هجرات `supabase/migrations` (بما فيها أحدث استبدال للقيد).
2. عدم وجود قيد CHECK إضافي غير موثق على `listings`، وعدم وجود قيد على `currency`.
3. تطابق نسخة تطبيق الأدمن من العقد مع المصدر.
4. أن النماذج تستورد العقد وتستخدم دوال التطبيع وترجمة الأخطاء والتحقق قبل الإرسال، ولا تحتوي خيارات أقسام محلية أو إرسال `form.category` بدون تطبيع أو رموزاً قديمة.

## 5) الملفات

- `config/listings-constraints.json` — العقد.
- `src/lib/listingConstraints.ts` — الويب.
- `apps/admin-app/lib/listingConstraints.js` + `apps/admin-app/lib/listings-constraints.json` — تطبيق الأدمن.
- `apps/admin-app/screens/PromotionsScreen.js` — النموذج والبحث والعمولات (مفاتيح العمولات القديمة بقيت مستقلة).
- `apps/admin-app/screens/ListingsScreen.js` — التسميات وترجمة الأخطاء وتطبيع الحالة.
- `src/components/admin/AdminListingsControl.tsx` — نموذج الويب (قسم/عملة برموز، إزالة خيارات market القديمة من نموذج التحرير).
- `src/lib/adminModules.ts` — `updateListingFull` و`setListingState`.
- `src/lib/backendShim.ts` — `submissions`.
- `scripts/check-listings-constraints.mjs` — الفحص الآلي.

## ما لم يُختبر حياً

- حفظ إعلان حقيقي من تطبيق الأدمن الجديد بعد الإصدار (يحتاج جلسة مشرف على الهاتف).
- قراءة `pg_get_constraintdef` مباشرة (يحتاج `service_role` أو SQL Editor).
