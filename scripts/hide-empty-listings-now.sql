-- ============================================================================
-- ViP Yemen — إخفاء فوري للإعلانات الفارغة/الخاطئة إلى الحجر (pending_review)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run مرة واحدة.
--
-- الهدف: إخفاء التلوث القديم عن المستخدمين فوراً ريثما تراجع القائمة.
--   - لا حذف نهائي إطلاقاً.
--   - الحالة الجديدة: pending_review (مخفية عن الجمهور والويب والتطبيق وRLS
--     يعرض active فقط).
--   - سبب الحجر يُكتب في admin_note وفي fields.quarantineReasons.
--   - يعيد تقريراً كاملاً: الأرقام حسب المصدر وتاريخ النشر والسبب + القائمة.
--   - يؤكد إيقاف النشر التلقائي ويوقف المصادر مؤقتاً (وضع الحجر).
-- آمن عند إعادة التشغيل (idempotent).
-- ============================================================================

begin;

alter table public.listings add column if not exists title text;
alter table public.listings add column if not exists description text;
alter table public.listings add column if not exists category text;
alter table public.listings add column if not exists status text default 'active';
alter table public.listings add column if not exists price numeric;
alter table public.listings add column if not exists city text;
alter table public.listings add column if not exists image_url text;
alter table public.listings add column if not exists fields jsonb not null default '{}'::jsonb;
alter table public.listings add column if not exists source_url text;
alter table public.listings add column if not exists source_name text;
alter table public.listings add column if not exists admin_note text;
alter table public.listings add column if not exists updated_at timestamptz not null default now();
alter table public.listings add column if not exists published_at timestamptz;
alter table public.listings add column if not exists created_at timestamptz;
alter table public.listings add column if not exists telegram_message_id bigint;
alter table public.ingest_sources add column if not exists is_active boolean not null default true;
alter table public.ingest_sources add column if not exists inactive_reason text;

drop table if exists pg_temp._corrupt_v6314;
create temp table _corrupt_v6314 as
with candidates as (
  select
    l.id, l.title, l.description, l.category, l.status, l.price, l.city,
    l.image_url, l.source_url, l.source_name, l.telegram_message_id,
    l.created_at, l.published_at,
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
)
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
from flags f;

delete from pg_temp._corrupt_v6314 where cardinality(reasons) = 0;

drop table if exists pg_temp._report_v6314;
create temp table _report_v6314 (
  ordinal integer generated always as identity,
  section text not null,
  item text,
  detail text,
  listing_id uuid,
  category text,
  status_before text,
  reasons text,
  source_name text,
  source_url text,
  published_at timestamptz,
  action text
);

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'إجمالي الإعلانات المنشورة قبل الحجر', count(*)::text
from public.listings where status in ('active', 'sold', 'hired', 'vacant');

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'المطابقة للنمط الفاسد (ستُحجر الآن)', count(*)::text from pg_temp._corrupt_v6314;

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'أقدم تاريخ نشر بين المطابقة', min(coalesce(published_at, created_at))::text from pg_temp._corrupt_v6314;

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'أحدث تاريخ نشر بين المطابقة', max(coalesce(published_at, created_at))::text from pg_temp._corrupt_v6314;

insert into pg_temp._report_v6314(section, item, detail)
select 'حسب المصدر', coalesce(source_name, '(بلا مصدر)'), count(*)::text
from pg_temp._corrupt_v6314 group by source_name order by count(*) desc;

insert into pg_temp._report_v6314(section, item, detail)
select 'حسب تاريخ النشر', to_char(coalesce(published_at, created_at) at time zone 'UTC', 'YYYY-MM-DD'), count(*)::text
from pg_temp._corrupt_v6314 group by 2 order by 2;

insert into pg_temp._report_v6314(section, item, detail)
select 'حسب المصدر والتاريخ',
       coalesce(source_name, '(بلا مصدر)') || ' — ' || to_char(coalesce(published_at, created_at) at time zone 'UTC', 'YYYY-MM-DD'),
       count(*)::text
from pg_temp._corrupt_v6314 group by 2 order by 2;

insert into pg_temp._report_v6314(section, item, detail)
select 'حسب السبب', r, count(*)::text
from pg_temp._corrupt_v6314, unnest(reasons) r group by r order by count(*) desc;

-- الحجر: pending_review (مخفي عن المستخدمين) بلا حذف
with updated as (
  update public.listings l
     set status = 'pending_review',
         admin_note = left(concat_ws(' | ',
           nullif(btrim(coalesce(l.admin_note, '')), ''),
           'حجر v6.31.4 — إعلان فارغ/خاطئ: ' || array_to_string(c.reasons, '، ')
         ), 1000),
         fields = coalesce(l.fields, '{}'::jsonb) || jsonb_build_object('quarantineReasons', to_jsonb(c.reasons)),
         updated_at = now()
    from pg_temp._corrupt_v6314 c
   where l.id = c.id
     and l.status in ('active', 'sold', 'hired', 'vacant')
  returning l.id, c.title, c.category, c.status as status_before, c.reasons,
            c.source_name, c.source_url, c.published_at, c.created_at
)
insert into pg_temp._report_v6314(section, item, detail, listing_id, category, status_before, reasons, source_name, source_url, published_at, action)
select 'محجور', title, 'pending_review: ' || array_to_string(r, '، '),
       id, category, status_before, array_to_string(r, '، '), source_name, source_url, coalesce(published_at, created_at), 'pending_review (مخفي عن المستخدمين)'
from (select id, title, category, status_before, reasons r, source_name, source_url, published_at, created_at from updated) u;

-- تأكيد إيقاف النشر التلقائي المباشر
update public.app_config
   set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end)
               || jsonb_build_object(
                    'auto_publish_paused', true,
                    'ingest_quarantine_mode', true,
                    'paused_at', coalesce(value->>'paused_at', now()::text),
                    'paused_by', coalesce(value->>'paused_by', 'hide_empty_listings'),
                    'reason', 'إيقاف النشر التلقائي المباشر — وضع الحجر والمراجعة'
                  ),
       updated_at = now()
 where key = 'automation_control';

-- إيقاف المصادر النشطة مؤقتاً وحفظ قائمتها
drop table if exists pg_temp._paused_sources_v6314;
create temp table _paused_sources_v6314 as
select id from public.ingest_sources where is_active = true;

with paused as (
  update public.ingest_sources
     set is_active = false,
         inactive_reason = 'متوقف مؤقتاً: وضع الحجر حتى مراجعة الإعلانات القديمة'
   where is_active = true
  returning id
)
insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'مصادر تلقائية أُوقفت مؤقتاً', count(*)::text from paused;

update public.app_config
   set value = value || jsonb_build_object(
         'paused_source_ids',
         (select coalesce(jsonb_agg(id), '[]'::jsonb) from pg_temp._paused_sources_v6314)
       ),
       updated_at = now()
 where key = 'automation_control'
   and not (value ? 'paused_source_ids');

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'عدد الصفوف المحجورة في هذا التشغيل', count(*)::text
from pg_temp._report_v6314 where section = 'محجور';

insert into pg_temp._report_v6314(section, item, detail)
select 'ملخص', 'الإعلانات المنشورة (active) المتبقية بعد الحجر', count(*)::text
from public.listings where status = 'active';

commit;

select section as "القسم",
       item as "البند / العنوان",
       detail as "التفاصيل / السبب",
       listing_id as "معرّف الإعلان",
       category as "التصنيف",
       status_before as "الحالة قبل",
       reasons as "الأسباب",
       source_name as "المصدر",
       source_url as "رابط المصدر",
       published_at as "تاريخ النشر",
       action as "الإجراء"
from pg_temp._report_v6314
order by ordinal;
