-- ============================================================================
-- ViP Yemen — معاينة فقط (Dry Run) للإعلانات الفارغة/الخاطئة المنشورة (v6.31.4)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run.
-- لا يعدّل أي شيء. يعرض العدد والقائمة الكاملة قبل الإخفاء.
--
-- الأنماط التي يكشفها (مطابقة لما نُشر فعلاً مثل SA BFA56A و SA A0CD70):
--   - عنوان فارغ.
--   - عنوان كود/معرّف (مثل SA BFA56A) بلا كلمات عربية.
--   - الوصف مطابق للعنوان حرفياً.
--   - بلا صورة ولا سعر ولا وصف (كله فارغ).
--   - مقال/خبر في مسار تاريخ (/YYYY/MM/DD/) — ليس إعلاناً.
-- ============================================================================

with candidates as (
  select
    l.id,
    l.title,
    l.description,
    l.category,
    l.status,
    l.price,
    l.city,
    l.image_url,
    l.source_url,
    l.source_name,
    l.telegram_message_id,
    l.created_at,
    btrim(coalesce(l.title, '')) as t,
    btrim(coalesce(l.description, '')) as d,
    coalesce(l.fields, '{}'::jsonb) as f,
    lower(rtrim(regexp_replace(
      regexp_replace(
        regexp_replace(coalesce(l.source_url, ''), '^https?://[^/]+', '', 'i'),
        '[?#].*$', ''),
      '^/(ar|en|fr|de|es|tr|ur|id)(-[a-z]{2})?(?=/|$)', '', 'i'), '/')) as p
  from public.listings l
  where l.status in ('active', 'sold', 'hired', 'vacant')
),
flags as (
  select
    c.*,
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
    (c.price is not null and c.price > 0) as has_price,
    (c.p ~ '^/20[0-9]{2}/[0-9]{2}/[0-9]{2}(/|$)') as is_article
  from candidates c
),
classified as (
  select
    f.*,
    array_remove(array[
      case when f.t = '' then 'عنوان فارغ' end,
      case when f.t <> '' and f.t !~ '[ء-ي]'
             and regexp_replace(f.t, '[\s\-_./#]+', '', 'g') ~* '^[a-z0-9]{3,16}$'
           then 'عنوان كود/معرّف' end,
      case when f.t <> '' and f.d <> '' and lower(f.t) = lower(f.d)
           then 'الوصف مطابق للعنوان' end,
      case when not f.has_img and not f.has_price and f.d = ''
           then 'بلا صورة وسعر ووصف' end,
      case when f.is_article then 'مقال/خبر — ليس إعلاناً' end
    ], null) as reasons
  from flags f
),
bad as (
  select * from classified where cardinality(reasons) > 0
)
select
  1 as ord,
  'ملخص' as section,
  'إجمالي الإعلانات المنشورة قبل التنظيف' as item,
  (select count(*)::text from classified) as detail,
  null::uuid as listing_id,
  null::text as category,
  null::text as status_before,
  null::text as reasons,
  null::text as source_name,
  null::text as source_url,
  null::bigint as telegram_message_id
union all
select
  2, 'ملخص', 'الإعلانات المطابقة للأنماط الفارغة/الخاطئة (ستُخفى)', count(*)::text,
  null, null, null, null, null, null, null
from bad
union all
select
  3, 'ملخص', 'منها لها رسالة في تيليجرام (ستُجدول للحذف)', count(*)::text,
  null, null, null, null, null, null, null
from bad where telegram_message_id is not null
union all
select
  4, 'حسب المصدر', coalesce(source_name, '(بلا مصدر)'), count(*)::text,
  null, null, null, null, null, null, null
from bad group by source_name
union all
select
  5, 'قائمة', coalesce(t, '(بلا عنوان)'),
  'category=' || coalesce(category, '-') || ' | status=' || coalesce(status, '-') ||
  ' | city=' || coalesce(city, '-') || ' | price=' || coalesce(price::text, '-') ||
  ' | created=' || coalesce(created_at::text, '-'),
  id, category, status, array_to_string(reasons, '، '), source_name, source_url, telegram_message_id
from bad
order by ord, section, item;
