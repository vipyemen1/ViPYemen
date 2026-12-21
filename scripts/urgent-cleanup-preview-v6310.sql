-- ============================================================================
-- ViP Yemen — معاينة (Dry Run) لسكربت التنظيف العاجل v6.31.0
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run.
--
-- هذا الملف للقراءة فقط: لا يعدّل أي صف ولا ينشئ جدولاً ولا يوقف مصدراً
-- ولا يجدول أي مهمة. يعرض نفس الأعداد ونفس القائمة التي سيخفيها
-- scripts/urgent-cleanup-v6310.sql بنفس المعايير بالضبط.
-- نفّذه أولاً، راجع النتيجة، ثم نفّذ سكربت التنظيف الفعلي.
-- ============================================================================

with candidates as (
  select
    l.id,
    l.title,
    l.category,
    l.status,
    l.source_url,
    l.telegram_message_id,
    l.image_url,
    l.price,
    coalesce(l.title, '') as t,
    coalesce(l.description, '') as d,
    lower(btrim(coalesce(l.title, ''))) as t_norm,
    lower(btrim(coalesce(l.description, ''))) as d_norm,
    btrim(coalesce(l.city, '')) as city_norm,
    coalesce(l.fields, '{}'::jsonb) as f
  from public.listings l
  where l.status in ('active','sold','hired','vacant')
     or (l.status = 'active' and (l.expires_at is null or l.expires_at > now()))
),
classified as (
  select
    c.*,
    array_remove(array[
      case when lower(c.t) like '%yemen real estate%' or lower(c.d) like '%yemen real estate%'
           then 'الإعلان المستهدف "yemen real estate"' end,
      case when (c.t || ' ' || c.d) ~* '(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)'
             or (c.t || ' ' || c.d) ~* '(^|[^a-z])(test|tests|testing)([^a-z]|$)'
           then 'محتوى تجريبي/اختباري' end,
      case when c.t !~ '[ء-ي]' and c.t ~ '[A-Za-z]{3,}'
           then 'عنوان إنجليزي خام بلا نص عربي' end,
      case when length(btrim(c.d)) > 0 and c.d !~ '[ء-ي]' and c.d ~ '[A-Za-z]{4,}'
           then 'وصف إنجليزي خام بلا نص عربي' end,
      case when c.t_norm in ('yemen real estate','real estate','properties','property','jobs','job',
                              'عقارات','عقار','وظائف','وظيفة','إعلان','اعلان','عروض','عرض',
                              'منتجات','منتج','سيارات','سيارة','حراج','للبيع')
             or length(c.t_norm) < 3
           then 'عنوان عام غير وصفي' end,
      case when not (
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
           )
           then 'بلا صورة' end,
      case when (c.price is null or c.price <= 0)
             and not ((c.d || ' ' || c.f::text) ~ '(عند\s*التواصل|بالتواصل|على\s*التواصل|السعر\s*عند|حسب\s*التواصل|التفاوض|contact\s*for\s*price)')
           then 'بلا سعر ولا عبارة "عند التواصل"' end,
      case when (c.city_norm = '' or lower(c.city_norm) in ('اليمن','yemen','الجمهورية اليمنية'))
             and btrim(coalesce(c.f->>'district', '')) = ''
             and btrim(coalesce(c.f->>'neighborhood', '')) = ''
             and btrim(coalesce(c.f->>'location', '')) = ''
           then 'موقع عام فقط (اليمن) بلا مدينة محددة' end,
      case when length(c.t_norm) >= 4 and position(c.t_norm in c.d_norm) > 0
           then 'العنوان مكرر داخل الوصف' end
    ], null) as reasons
  from candidates c
),
flagged as (
  select * from classified where cardinality(reasons) > 0
)
select 'ملخص' as "القسم",
       'إجمالي الإعلانات المنشورة قبل التنظيف' as "البند / العنوان",
       ((select count(*) from public.listings
          where status in ('active','sold','hired','vacant')
             or (status = 'active' and (expires_at is null or expires_at > now())))::text
        || ' (active=' ||
        (select count(*) from public.listings
          where status = 'active' and (expires_at is null or expires_at > now()))::text
        || '، sold/hired/vacant=' ||
        (select count(*) from public.listings
          where status in ('sold','hired','vacant')
            and (expires_at is null or expires_at > now()))::text || ')') as "التفاصيل / سبب الإخفاء",
       null::uuid as "معرّف الإعلان",
       null::text as "التصنيف",
       null::text as "الحالة قبل الإخفاء",
       null::text as "رابط المصدر",
       null::bigint as "رسالة تيليجرام",
       0 as "ordinal"
union all
select 'ملخص', 'سيُخفى في التنفيذ الفعلي (Dry Run — لم يُخفَ شيء الآن)',
       (count(*))::text, null, null, null, null, null, 1
from flagged
union all
select 'ملخص', 'سيبقى سليماً منشوراً (active وغير منتهي)',
       (select count(*) from public.listings
         where status = 'active' and (expires_at is null or expires_at > now())
           and not exists (select 1 from flagged f where f.id = listings.id))::text,
       null, null, null, null, null, 2
union all
select 'ملخص', 'سيبقى سليماً من غير active (sold/hired/vacant)',
       (select count(*) from public.listings
         where status in ('sold','hired','vacant')
           and (expires_at is null or expires_at > now())
           and not exists (select 1 from flagged f where f.id = listings.id))::text,
       null, null, null, null, null, 3
union all
select 'ملخص', 'مصادر تلقائية نشطة سيتم إيقافها مؤقتاً',
       (select count(*) from public.ingest_sources where is_active = true)::text,
       null, null, null, null, null, 4
union all
select 'ملخص', 'رسائل قناة مجدولة للحذف (إن وُجد جدول system_jobs)',
       (select count(*) from public.listings l
         where l.telegram_message_id is not null
           and (exists (select 1 from flagged f where f.id = l.id)
                or lower(coalesce(l.title, '')) like '%yemen real estate%'))::text,
       null, null, null, null, null, 5
union all
select 'مخفي', title, array_to_string(reasons, '، '), id, category, status,
       source_url, telegram_message_id, 100 + row_number() over (order by id)
from flagged
order by "ordinal";
