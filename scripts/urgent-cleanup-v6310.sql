-- ============================================================================
-- ViP Yemen — تنظيف عاجل للإعلانات المنشورة الناقصة/التجريبية (v6.31.0)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run مرة واحدة.
--
-- ماذا يفعل:
--   1) يخفي الإعلان "yemen real estate" وكل إعلان منشور ينطبق عليه أي معيار:
--      عنوان/وصف تجريبي أو إنجليزي خام، بلا صورة، بلا سعر، موقع عام فقط،
--      أو عنوان مكرر داخل الوصف.
--      الإخفاء = إعادة الحالة إلى pending_review (لا حذف نهائي إطلاقاً).
--   2) يوقف النشر التلقائي من المصادر فوراً (is_active=false لكل المصادر
--      النشطة) ويحفظ قائمتها في app_config/automation_control لإرجاعها لاحقاً.
--   3) يضيف مهام telegram_delete لكل إخفاء أُرسل للقناة، ولكل إعلان مخفي
--      سابقاً ما يزال له telegram_message_id (إن كان جدول system_jobs
--      موجوداً — يُنفَّذ عند نشر automation-worker المحدّث).
--
-- موضعه في Runbook: بعد الهجرات الخمس (لأن جدول system_jobs يُنشأ في
-- الهجرة الرابعة). إعادة تشغيله بعد الهجرات آمنة وتجدول الحذف للمخفي سابقاً.
--   4) يعيد جدولاً واحداً: ملخص الأعداد أولاً ثم قائمة المخفي مع سبب كل إعلان.
--
-- آمن عند إعادة التشغيل: التشغيل الثاني لا يخفي شيئاً جديداً ولا يحذف شيئاً
-- ولا يعيد جدولة مهام القناة (dedupe).
-- إخفاء pending_review يُخرجه فوراً من RLS العامة ومن الويب وتطبيق المستخدم
-- لأنهما يعرضان status='active' فقط.
-- ============================================================================

begin;

-- 0) أعمدة احتياطية حتى لو كانت قاعدة البيانات أقدم من بعض الترحيلات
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
alter table public.listings add column if not exists origin text not null default 'auto_ingest';
alter table public.listings add column if not exists admin_note text;
alter table public.listings add column if not exists telegram_message_id bigint;
alter table public.listings add column if not exists updated_at timestamptz not null default now();
alter table public.listings add column if not exists expires_at timestamptz;
alter table public.listings add column if not exists contact_phone text;
alter table public.ingest_sources add column if not exists is_active boolean not null default true;
alter table public.ingest_sources add column if not exists inactive_reason text;

drop table if exists pg_temp._paused_sources;
create temp table _paused_sources as
select id from public.ingest_sources where is_active = true;

drop table if exists pg_temp._cleanup_report;
create temp table _cleanup_report (
  ordinal integer generated always as identity,
  section text not null,
  item text,
  detail text,
  listing_id uuid,
  category text,
  status_before text,
  reasons text,
  source_url text,
  telegram_message_id bigint
);

-- 1) خط الأساس: كم إعلاناً منشوراً/public قبل التنظيف
insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'إجمالي الإعلانات المنشورة قبل التنظيف',
       (count(*)::text || ' (active=' ||
        count(*) filter (where status = 'active')::text || '، sold/hired/vacant=' ||
        count(*) filter (where status in ('sold','hired','vacant'))::text || ')')
from public.listings
where status in ('active','sold','hired','vacant')
   or (status = 'active' and (expires_at is null or expires_at > now()));

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'منها ظاهرة للجمهور فعلياً (active وغير منتهية)',
       count(*)::text
from public.listings
where status = 'active' and (expires_at is null or expires_at > now());

-- 2) تصنيف المنشور حالياً + الإخفاء إلى pending_review
with candidates as (
  select
    l.id,
    l.title,
    l.category,
    l.status,
    l.source_url,
    l.telegram_message_id,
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
             coalesce(l.image_url, '') ~* '^https?://'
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
      case when (l.price is null or l.price <= 0)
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
  join public.listings l on l.id = c.id
),
to_hide as (
  select * from classified where cardinality(reasons) > 0
),
updated as (
  update public.listings l
     set status = 'pending_review',
         admin_note = left(
           concat_ws(' | ',
             nullif(btrim(coalesce(l.admin_note, '')), ''),
             'إخفاء عاجل v6.31.0: ' || array_to_string(th.reasons, '، ')
           ), 1000),
         updated_at = now()
    from to_hide th
   where l.id = th.id
  returning l.id, th.title, th.category, th.status as status_before, th.reasons,
            th.source_url, th.telegram_message_id
)
insert into pg_temp._cleanup_report(section, item, detail, listing_id, category, status_before, reasons, source_url, telegram_message_id)
select 'مخفي', title, array_to_string(reasons, '، '), id, category, status_before,
       array_to_string(reasons, '، '), source_url, telegram_message_id
from updated;

-- 3) إيقاف النشر التلقائي: علم عام + إيقاف المصادر النشطة مع حفظ قائمتها
insert into public.app_config(key, value, updated_at)
values (
  'automation_control',
  jsonb_build_object(
    'auto_publish_paused', true,
    'paused_at', now(),
    'paused_by', 'urgent_cleanup_v6310',
    'reason', 'إيقاف النشر التلقائي من المصادر مؤقتاً حتى تفعيل بوابة الجودة'
  ),
  now()
)
on conflict (key) do update
set value = (case when jsonb_typeof(public.app_config.value) = 'object' then public.app_config.value else '{}'::jsonb end)
            || excluded.value,
    updated_at = now();

with paused as (
  update public.ingest_sources
     set is_active = false,
         inactive_reason = 'متوقف مؤقتاً: تنظيف عاجل قبل بوابة الجودة'
   where is_active = true
  returning id
)
insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'مصادر تلقائية أُوقفت مؤقتاً', count(*)::text from paused;

update public.app_config
   set value = value || jsonb_build_object(
         'paused_source_ids',
         (select coalesce(jsonb_agg(id), '[]'::jsonb) from pg_temp._paused_sources)
       ),
       updated_at = now()
 where key = 'automation_control'
   and not (value ? 'paused_source_ids');

-- 4) جدولة حذف رسالة القناة لكل إخفاء سبق إرساله إلى تيليجرام
do $$
declare
  r record;
  n integer := 0;
begin
  if to_regclass('public.system_jobs') is not null then
    for r in
      select distinct l.id, l.telegram_message_id
        from public.listings l
       where l.telegram_message_id is not null
         and (
           exists (
             select 1 from pg_temp._cleanup_report cr
              where cr.section = 'مخفي' and cr.listing_id = l.id
           )
           or lower(coalesce(l.title, '')) like '%yemen real estate%'
           -- إعادة تشغيل بعد أن صار المخفي pending_review: جدوِل الحذف له أيضاً
           or (l.status = 'pending_review'
               and coalesce(l.admin_note, '') like '%إخفاء عاجل%')
         )
    loop
      if to_regprocedure('public.enqueue_system_job(text,jsonb,text,timestamptz)') is not null then
        perform public.enqueue_system_job(
          'telegram_delete',
          jsonb_build_object('listing_id', r.id, 'message_id', r.telegram_message_id),
          'telegram_delete:listing:' || r.id::text
        );
      else
        insert into public.system_jobs(job_type, payload, dedupe_key)
        values (
          'telegram_delete',
          jsonb_build_object('listing_id', r.id, 'message_id', r.telegram_message_id),
          'telegram_delete:listing:' || r.id::text
        )
        on conflict (dedupe_key) where dedupe_key is not null do nothing;
      end if;
      n := n + 1;
    end loop;
  end if;
  insert into pg_temp._cleanup_report(section, item, detail)
  values (
    'ملخص',
    'رسائل قناة مجدولة للحذف (تُنفَّذ عند نشر automation-worker المحدّث)',
    n::text
  );
end $$;

-- 5) أعداد ما بعد التنظيف
insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'عدد ما أُخفي في هذا التشغيل',
       count(*)::text
from pg_temp._cleanup_report
where section = 'مخفي';

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'عدد السليم الباقي منشوراً (active)',
       count(*)::text
from public.listings
where status = 'active' and (expires_at is null or expires_at > now());

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'عدد السليم من غير active (sold/hired/vacant) الذي بقي كما هو',
       count(*)::text
from public.listings
where status in ('sold','hired','vacant') and (expires_at is null or expires_at > now());

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'حالة الإيقاف التلقائي',
       coalesce((select value::text from public.app_config where key = 'automation_control'), 'غير مضبوطة');

commit;

-- 6) النتيجة: الملخص أولاً ثم قائمة المخفي مع سبب كل إعلان
select section as "القسم",
       item as "البند / العنوان",
       detail as "التفاصيل / سبب الإخفاء",
       listing_id as "معرّف الإعلان",
       category as "التصنيف",
       status_before as "الحالة قبل الإخفاء",
       source_url as "رابط المصدر",
       telegram_message_id as "رسالة تيليجرام"
from pg_temp._cleanup_report
order by ordinal;
