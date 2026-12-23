-- ============================================================================
-- ViP Yemen — معاينة (Dry Run) لسكربت التنظيف العاجل v6.31.0 (نسخة v6.31.1)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run.
--
-- هذا الملف للقراءة فقط: لا يعدّل أي صف ولا ينشئ جدولاً ولا يوقف مصدراً
-- ولا يجدول أي مهمة. يعرض نفس التصنيف ونفس القائمة التي سيلزمها
-- scripts/urgent-cleanup-v6310.sql بنفس المعايير بالضبط.
--
-- التصنيف الآن بمسار رابط المصدر:
--   1) صفحات الموقع غير الإعلانية (وسوم، شركات، عن الموقع، بحث/تصنيفات،
--      مقالات، فهارس، منح/مناقصات) → ستُنقل إلى rejected بسبب «ليست إعلاناً».
--   2) الإعلانات الحقيقية الناقصة فقط → ستُنقل إلى pending_review.
--   3) معايير النقص حسب القسم كما في بوابة الجودة (الوظائف لا تشترط صورة ولا سعراً).
--
-- نفّذه أولاً، راجع النتيجة، ثم نفّذ سكربت التنظيف الفعلي بعد الهجرات.
-- ============================================================================

with candidates as (
  select
    l.id,
    l.title,
    l.category,
    l.status,
    l.source_url,
    l.telegram_message_id,
    l.price,
    l.image_url,
    btrim(coalesce(l.title, '')) as t,
    btrim(coalesce(l.description, '')) as d,
    lower(btrim(coalesce(l.title, ''))) as t_norm,
    lower(btrim(coalesce(l.description, ''))) as d_norm,
    btrim(coalesce(l.city, '')) as city_norm,
    coalesce(l.fields, '{}'::jsonb) as f,
    lower(rtrim(regexp_replace(
      regexp_replace(
        regexp_replace(coalesce(l.source_url, ''), '^https?://[^/]+', '', 'i'),
        '[?#].*$', ''),
      '^/(ar|en|fr|de|es|tr|ur|id)(-[a-z]{2})?(?=/|$)', '', 'i'), '/')) as p,
    lower(split_part(split_part(regexp_replace(coalesce(l.source_url, ''), '^https?://', '', 'i'), '/', 1), '?', 1)) as host
  from public.listings l
  where l.status in ('active','sold','hired','vacant')
     or (l.status = 'active' and (l.expires_at is null or l.expires_at > now()))
),
paths as (
  select
    c.*,
    case
      when c.p in ('', '/') then 'الصفحة الرئيسية'
      when c.p ~ '(^|/)(feed|rss|sitemap[^/]*|wp-json|wp-admin|wp-login|wp-content)(/|$)' or c.p ~ '\.(xml|json|pdf|jpe?g|png|gif|webp)$' then 'تغذية/ملف نظام'
      when c.p ~ '(^|/)tags?(/|$)' then 'صفحة وسوم'
      when c.p ~ '(^|/)(companies|company|business|businesses|brands|shops?|stores?|sellers?)(/|$)' then 'صفحة شركة/متجر'
      when c.p ~ '(^|/)(about|about-us|contact|contact-us|privacy|privacy-policy|terms|terms-of-use|terms-and-conditions|faq|help|disclaimer|who-we-are|pages?)(/|$)' then 'صفحة تعريفية'
      when c.p ~ '(^|/)search(/|$)' or c.p ~ '(^|/)city(/|$)' or c.p ~ '^/(categories?|category|classifi[^/]*|find-properties|find-jobs|directory|advanced-search)(/|$)' then 'صفحة بحث/تصنيفات'
      when c.p ~ '(^|/)(blog|news|articles?|magazine|press)(/|$)' then 'مقال/خبر'
      when c.p ~ '(^|/)page/[0-9]+(/|$)' or c.p ~ '^/(jobs?|properties|property|real-?estate|عقارات|وظائف|cars?|items?|ads?|offers?)/?$' then 'صفحة فهرس'
      when c.p ~ '(^|/)(grants?|scholarships?|منح|منحة|منح-عامة|tenders?|مناقصات)(/|$)' then 'صفحة منح/مناقصات'
      when c.host in ('hrajye.com','www.hrajye.com')
           and split_part(c.p, '/', 2) in ('92','88','76','91','101','102') then 'صفحة قسم'
    end as nl,
    (
      coalesce(c.image_url, '') ~* '^https?://'
      or coalesce(c.f->>'imageUrl', '') ~* '^https?://'
      or exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(c.f->'images') = 'array' then c.f->'images' else '[]'::jsonb end
        ) e where e ~* '^https?://'
      )
      or exists (
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(c.f->'attachments') = 'array' then c.f->'attachments' else '[]'::jsonb end
        ) a
        where coalesce(a->>'url', '') ~* '^https?://'
          and coalesce(a->>'kind', 'image') = 'image'
      )
    ) as has_img,
    (
      (c.price is not null and c.price > 0)
      or (c.d || ' ' || c.f::text) ~* '(عند\s*التواصل|بالتواصل|على\s*التواصل|السعر\s*عند|حسب\s*التواصل|التفاوض|contact\s*for\s*price|price\s*on\s*request)'
    ) as has_price_or_contact,
    (
      (lower(c.city_norm) not in ('', 'اليمن', 'yemen', 'الجمهورية اليمنية'))
      or btrim(coalesce(c.f->>'district', '')) <> ''
      or btrim(coalesce(c.f->>'neighborhood', '')) <> ''
    ) as has_city,
    btrim(coalesce(c.f->>'propertyType', '')) as ptype,
    btrim(coalesce(c.f->>'area', '')) as area_txt,
    case when c.host in ('sakank.com','www.sakank.com')
         then substring(c.p from '^/property/(sa-[a-z0-9]+)') end as code
  from candidates c
),
classified as (
  select
    c.*,
    case when c.nl is not null then array[]::text[] else array_remove(array[
      case when c.t !~ '[ء-ي]' then 'عنوان عربي وصفي'
           when length(c.t) < 5
             or c.t_norm in ('yemen real estate','real estate','properties','property','jobs','job',
                              'عقارات','عقار','وظائف','وظيفة','إعلان','اعلان','عروض','عرض',
                              'منتجات','منتج','سيارات','سيارة','حراج','للبيع')
             or (c.t || ' ' || c.d) ~* '(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)'
             or (c.t || ' ' || c.d) ~* '(^|[^a-z])(test|tests|testing)([^a-z]|$)'
           then 'عنوان عربي وصفي غير تجريبي' end,
      case
        when c.d = '' then 'وصف الإعلان'
        when c.d ~* '(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)'
          or c.d ~* '(^|[^a-z])(test|tests|testing)([^a-z]|$)' then 'وصف غير تجريبي'
        when length(c.t_norm) >= 4 and position(c.t_norm in c.d_norm) > 0 then 'وصف غير مكرر لعنوان الإعلان'
        when length(c.d) < 10 then 'وصف كافٍ (10 أحرف على الأقل)'
        when c.d !~ '[ء-ي]' and c.d ~ '[A-Za-z]{4,}' then 'وصف بالعربية'
      end,
      case when c.category in ('real_estate','realestate') and not c.has_img then 'صورة واحدة على الأقل' end,
      case when c.category in ('real_estate','realestate') and not c.has_price_or_contact then 'السعر أو عبارة «عند التواصل» صراحة' end,
      case when c.category in ('real_estate','realestate') and not c.has_city then 'المدينة (وليس اليمن فقط)' end,
      case when c.category in ('real_estate','realestate') and c.ptype = ''
             and c.t !~ '(أرض|ارض|شقة|فيلا|منزل|بيت|عمارة|محل|مزرعة|مكتب|عقار|سكن|شقق|أراضي|اراضي)'
           then 'نوع العقار' end,
      case when c.category in ('real_estate','realestate') and c.area_txt !~ '[0-9]' then 'المساحة' end,
      case when c.category = 'jobs' and not c.has_city then 'المدينة' end,
      case when c.category = 'jobs' and length(c.d) < 20 then 'وصف وظيفي كافٍ (20 حرفاً على الأقل)' end,
      case when c.category = 'jobs'
             and btrim(coalesce(c.f->>'profession', '') || coalesce(c.f->>'company', '') || coalesce(c.f->>'jobTitle', '')) = ''
             and c.t !~ '[ء-ي]'
           then 'المسمى الوظيفي' end,
      case when c.category in ('e_marketing','emarket') and not c.has_img then 'صورة واحدة على الأقل' end,
      case when c.category in ('e_marketing','emarket') and not c.has_price_or_contact then 'السعر أو عبارة «عند التواصل» صراحة' end,
      case when c.category in ('e_marketing','emarket') and not c.has_city then 'المدينة' end,
      case when c.category = 'software' and not c.has_img then 'صورة واحدة على الأقل' end
    ], null) end as reasons
  from paths c
),
deduped as (
  select
    c.*,
    (c.code is not null
     and c.t !~ '[ء-ي]'
     and exists (
       select 1 from classified o
        where o.code = c.code and o.id <> c.id and o.t ~ '[ء-ي]'
     )) as lang_dup
  from classified c
),
actioned as (
  select
    c.*,
    case when c.nl is not null then 'rejected'
         when c.lang_dup then 'rejected'
         when cardinality(c.reasons) > 0 then 'pending_review'
         else 'keep' end as action
  from deduped c
),
flagged as (
  select * from actioned where action <> 'keep'
),
backfillable as (
  select * from actioned
  where action = 'pending_review'
    and coalesce(source_url, '') ~* '^https?://'
    and host in (
      'yemenhr.com','www.yemenhr.com','yemenhrportal.com','www.yemenhrportal.com',
      'cpfyemen.com','www.cpfyemen.com','al-yemen.com','www.al-yemen.com',
      'hrajye.com','www.hrajye.com','alharajyemen.com','www.alharajyemen.com',
      'ye.opensooq.com','sakank.com','www.sakank.com','ye.alaqarya.com',
      'aqaralyemen.com','www.aqaralyemen.com','sanaaonline.net','www.sanaaonline.net',
      'mazyemen.com','www.mazyemen.com'
    )
)
select 'ملخص' as "القسم",
       'إجمالي الإعلانات المنشورة قبل التنظيف' as "البند / العنوان",
       ((select count(*) from candidates)::text
        || ' (active=' ||
        (select count(*) from candidates where status = 'active')::text
        || '، sold/hired/vacant=' ||
        (select count(*) from candidates where status in ('sold','hired','vacant'))::text || ')') as "التفاصيل / السبب",
       null::uuid as "معرّف الإعلان",
       null::text as "التصنيف",
       null::text as "الحالة الحالية",
       null::text as "رابط المصدر",
       null::bigint as "رسالة تيليجرام",
       null::text as "الإجراء الجديد",
       0 as "ordinal"
union all
select 'ملخص', 'سيُحوَّل إلى pending_review (إعلانات حقيقية ناقصة فقط)',
       (count(*))::text, null, null, null, null, null, null, 1
from flagged where action = 'pending_review'
union all
select 'ملخص', 'سيُحوَّل إلى rejected (ليست إعلاناً أو مكرر لغة)',
       (count(*))::text, null, null, null, null, null, null, 2
from flagged where action = 'rejected'
union all
select 'ملخص', 'منها نسخ إنجليزية مكررة (مكرر لغة)',
       (count(*))::text, null, null, null, null, null, null, 8
from flagged where action = 'rejected' and lang_dup
union all
select 'ملخص', 'إعلانات حقيقية ناقصة لها source_url صالح للـbackfill',
       (count(*))::text, null, null, null, null, null, null, 3
from backfillable
union all
select 'ملخص', 'سيبقى سليماً منشوراً (active وغير منتهي)',
       (count(*))::text, null, null, null, null, null, null, 4
from actioned where action = 'keep' and status = 'active'
union all
select 'ملخص', 'سيبقى سليماً من غير active (sold/hired/vacant)',
       (count(*))::text, null, null, null, null, null, null, 5
from actioned where action = 'keep' and status in ('sold','hired','vacant')
union all
select 'ملخص', 'مصادر تلقائية نشطة سيتم إيقافها مؤقتاً',
       (select count(*) from public.ingest_sources where is_active = true)::text,
       null, null, null, null, null, null, 6
union all
select 'ملخص', 'رسائل قناة مجدولة للحذف (إن وُجد جدول system_jobs)',
       (count(*) filter (where telegram_message_id is not null))::text,
       null, null, null, null, null, null, 7
from flagged
union all
select 'حسب التصنيف', coalesce(category, '(بلا تصنيف)'),
       'الإجمالي: ' || count(*)::text
         || ' — إعلانات حقيقية ناقصة: ' || count(*) filter (where action = 'pending_review')::text
         || ' — ليست إعلاناً: ' || count(*) filter (where action = 'rejected')::text
         || ' — سليم: ' || count(*) filter (where action = 'keep')::text,
       null, null, null, null, null, null, 20
from actioned group by category
union all
select 'حسب المصدر/النطاق', coalesce(nullif(host, ''), '(بلا رابط مصدر)'),
       'الإجمالي: ' || count(*)::text
         || ' — إعلانات حقيقية ناقصة: ' || count(*) filter (where action = 'pending_review')::text
         || ' — ليست إعلاناً: ' || count(*) filter (where action = 'rejected')::text
         || ' — سليم: ' || count(*) filter (where action = 'keep')::text,
       null, null, null, null, null, null, 40
from actioned group by host
union all
select 'حسب نوع الرابط',
       case when nl is not null then 'غير إعلان — ' || nl
            when lang_dup then 'مكرر لغة (نسخة إنجليزية)'
            else 'إعلان (رابط إعلان)' end,
       count(*)::text,
       null, null, null, null, null, null, 60
from actioned where action <> 'keep'
group by case when nl is not null then 'غير إعلان — ' || nl
              when lang_dup then 'مكرر لغة (نسخة إنجليزية)'
              else 'إعلان (رابط إعلان)' end
union all
select 'مخفي',
       title,
       case when nl is not null then 'ليست إعلاناً: ' || nl
            when lang_dup then 'مكرر لغة: نسخة إنجليزية مكررة لكود ' || code
            else 'ناقص: ' || array_to_string(reasons, '، ') end,
       id, category, status, source_url, telegram_message_id, action,
       100 + row_number() over (order by action, id)
from flagged
order by "ordinal";
