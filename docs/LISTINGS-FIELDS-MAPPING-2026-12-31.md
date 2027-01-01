# جرد أعمدة `public.listings` ومطابقتها مع نماذج التحرير (2026-12-31)

## المصدر الحي

فُحص الجدول الحي عبر PostgREST (مفتاح anon العام) بطلب:

```
GET /rest/v1/listings?select=*&limit=1
```

النتيجة: **34 عموداً فعلياً**:

`id`, `source_id`, `source_url`, `source_name`, `dedupe_key`, `origin`, `status`,
`category`, `title`, `description`, `price`, `currency`, `city`, `image_url`,
`contact_name`, `contact_phone`, `contact_whatsapp`, `expires_at`, `published_at`,
`created_at`, `type`, `fields`, `contact_email`, `phone_verified`, `admin_note`,
`updated_at`, `archived_at`, `platform_visible_days`, `user_id`,
`telegram_message_id`, `telegram_published_at`, `review_status`,
`quality_override`, `quality_override_reason`.

**غير موجودة في الجدول الحي:** `address`, `location`, `phone`, `whatsapp`
(ولا `idempotency_key` رغم وجودها في ملف هجرة سابق). لذلك لم يُضف أي عمود جديد،
ولم يُغيّر المخطط.

## أين يُحفظ العنوان؟

الويب (submit) وتطبيق المستخدم (native submit) يحفظان حقل «العنوان / المدينة»
في عمود `city` مباشرة:

- `src/lib/backendShim.ts`: `city: args?.address || null`.
- القراءة في الموقع والتطبيق: `address: r?.address || city` و`city = r?.city || r?.location || r?.address`.
- `src/lib/property.ts` و`native/src/lib/useOptionalQuery.ts` تعتمدان المدينة/العنوان من `city` ثم `fields.district`.

إذن العمود الصحيح للعنوان هو `city`. أي كتابة إلى `address` أو `location` تنشئ
بيانات لا يقرأها الموقع ولا التطبيق. وُحّد النموذجان (تطبيق الأدمن وويب الأدمن) على
حقل واحد «المدينة / العنوان» يُكتب في `city`، وقراءة `city || fields.address` عند
فتح التعديل.

## مطابقة حقول نموذج التحرير بالأعمدة

| حقل النموذج (أدمن وويب) | العمود في `listings` | ملاحظة |
|---|---|---|
| العنوان | `title` | |
| الوصف | `description` | |
| السعر | `price` | |
| العملة | `currency` | لا قيد check؛ النموذجان يعرضان رموز `YER`/`USD`/`SAR` فقط |
| المدينة / العنوان | `city` | العنوان الفعلي؛ لا عمود `address` |
| اسم جهة التواصل | `contact_name` | |
| هاتف التواصل | `contact_phone` | لا عمود `phone` |
| واتساب | `contact_whatsapp` | لا عمود `whatsapp` |
| البريد الإلكتروني | `contact_email` | العمود موجود حياً؛ الحقل يبقى في النموذج ويُكتب فيه |
| القسم | `category` | القيد الحي يسمح فقط بـ `jobs` و`real_estate` و`e_marketing`؛ يُطبَّع أي رمز قديم أو اسم عربي إلى رمز الجدول. التفاصيل في `docs/LISTINGS-CONSTRAINTS-AUDIT-2026-12-31.md` |
| تمييز / تثبيت / صور / commission | `fields` (jsonb) | `featured`, `pinned`, `images`, `imageUrl` |
| الصورة الأولى | `image_url` | |
| الحفظ وإعادة النشر | `status`, `admin_note`, `expires_at`, `updated_at` | |

## ربط الاستخراج والبحث

- استخراج Poe: العنوان المستخرج (`address`) يملأ `city` في النموذج، ثم يُحفظ في عمود `city`.
- بحث الأدمن في `listings` يبحث في `title`, `description`, `city`, `contact_name`,
  `contact_phone`, `contact_whatsapp` في التطبيق والويب.

## تعديلات الكود

- `apps/admin-app/screens/PromotionsScreen.js`: حذف `address` و`location` و`phone`
  و`whatsapp` من `patch` والبحث؛ استخراج Poe يضع العنوان في `city`؛ البحث يشمل
  `contact_phone` و`contact_whatsapp`.
- `src/components/admin/AdminListingsControl.tsx`: المطابقة نفسها في نموذج الويب.
- `src/lib/adminModules.ts`:
  - `updateListingFull` يقبل أعمدة `listings` الفعلية فقط، ويحوّل أي اسم قديم
    (`address`/`location`→`city`، `phone`→`contact_phone`، `whatsapp`→`contact_whatsapp`).
  - `findSubmissions` صار يستعلم عن `contact_phone` بدل `phone` غير الموجود.
- `apps/admin-app/screens/ListingsScreen.js` كان يستعمل الأعمدة الصحيحة ولم يتغير.

## ما لم يُختبر حياً

- حفظ إعلان حقيقي من تطبيق الأدمن يتطلب جلسة مشرف نشط؛ لم تتوفر في بيئة التنفيذ.
- نشر نسخة APK في Releases يتطلب `GITHUB_TOKEN`/`gh`؛ غير متوفر.
