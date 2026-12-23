-- ============================================================================
-- ViP Yemen — إخفاء عاجل للإعلانات الفارغة/الخاطئة المنشورة (v6.31.4)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run مرة واحدة.
--
-- ماذا يفعل:
--   1) يوقف النشر التلقائي المباشر فوراً (auto_publish_paused=true) ويوقف
--      المصادر النشطة مؤقتاً مع حفظ قائمتها.
--   2) يحوّل كل إعلان منشور فارغ/خاطئ (عنوان كودي مثل SA BFA56A، عنوان=وصف،
--      بلا صورة وسعر ووصف، أو مقال/خبر ليس إعلاناً) إلى status='rejected'
--      مع سبب واضح في admin_note وفي fields.rejectionReasons.
--      لا حذف نهائي إطلاقاً — الإخفاء عن المستخدمين فوري (RLS يعرض active فقط).
--   3) يجدول telegram_delete لأي إعلان مخفي سبق إرساله للقناة (إن وجد).
--   4) يعيد جدولاً واحداً: الملخص + قوائم الإعلانات المخفية مع أسبابها.
--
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
alter table public.listings add column if not exists origin text not null default 'auto_ingest';
alter table public.listings add column if not exists admin_note text;
alter table public.listings add column if not exists archived_at timestamptz;
alter table public.listings add column if not exists telegram_message_id bigint;
alter table public.listings add column if not exists updated_at timestamptz not null default now();
alter table public.listings add column if not exists expires_at timestamptz;
alter table public.ingest_sources add column if not exists is_active boolean not null default true;
alter table public.ingest_sources add column if not exists inactive_reason text;

drop table if exists pg_temp._bad_v6314;
create temp table _bad_v6314 as
with candidates as (
  select
    l.id, l.title, l.description, l.category, l.status, l.price, l.city,
    l.image_url, l.source_url, l.source_name, l.telegram_message_id, l.created_at,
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

delete from pg_temp._bad_v6314 where cardinality(reasons) = 0;

drop table if exists pg_temp._cleanup_report_v6314;
create temp table _cleanup_report_v6314 (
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
  telegram_message_id bigint,
  action text
);

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'إجمالي الإعلانات المنشورة قبل التنظيف',
       count(*)::text
from public.listings
where status in ('active', 'sold', 'hired', 'vacant');

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'الإعلانات الفارغة/الخاطئة التي ستُخفى الآن', count(*)::text
from pg_temp._bad_v6314;

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'منها لها رسالة في تيليجرام', count(*)::text
from pg_temp._bad_v6314 where telegram_message_id is not null;

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'حسب المصدر', coalesce(source_name, '(بلا مصدر)'), count(*)::text
from pg_temp._bad_v6314 group by source_name;

-- إخفاء فوري: rejected مع سبب واضح (لا حذف)
with updated as (
  update public.listings l
     set status = 'rejected',
         archived_at = coalesce(l.archived_at, now()),
         admin_note = left(concat_ws(' | ',
           nullif(btrim(coalesce(l.admin_note, '')), ''),
           'إخفاء عاجل v6.31.4 — إعلان فارغ/خاطئ: ' || array_to_string(c.reasons, '، ')
         ), 1000),
         fields = coalesce(l.fields, '{}'::jsonb) || jsonb_build_object('rejectionReasons', to_jsonb(c.reasons)),
         updated_at = now()
    from pg_temp._bad_v6314 c
   where l.id = c.id
     and l.status in ('active', 'sold', 'hired', 'vacant')
  returning l.id, c.title, c.category, c.status as status_before, c.reasons,
            c.source_name, c.source_url, c.telegram_message_id
)
insert into pg_temp._cleanup_report_v6314(section, item, detail, listing_id, category, status_before, reasons, source_name, source_url, telegram_message_id, action)
select 'مخفي', item_title, 'rejected: ' || array_to_string(reasons_txt, '، '),
       id, category, status_before, array_to_string(reasons_txt, '، '), source_name, source_url, telegram_message_id, 'rejected (مخفي عن المستخدمين)'
from (
  select id, title as item_title, category, status_before, reasons as reasons_txt, source_name, source_url, telegram_message_id
  from updated
) u;

-- إيقاف النشر التلقائي المباشر فوراً (حتى لو كانت القيمة false سابقاً)
update public.app_config
   set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end)
               || jsonb_build_object(
                    'auto_publish_paused', true,
                    'ingest_quarantine_mode', true,
                    'paused_at', now(),
                    'paused_by', 'urgent_cleanup_empty_v6314',
                    'reason', 'إيقاف النشر التلقائي المباشر مؤقتاً — وضع الحجر والمراجعة'
                  ),
       updated_at = now()
 where key = 'automation_control';

do $$
declare
  v_value jsonb := jsonb_build_object(
    'auto_publish_paused', true,
    'ingest_quarantine_mode', true,
    'paused_at', now(),
    'paused_by', 'urgent_cleanup_empty_v6314',
    'reason', 'إيقاف النشر التلقائي المباشر مؤقتاً — وضع الحجر والمراجعة'
  );
  v_has_id boolean;
  v_id_type text;
  v_id bigint;
begin
  if exists (select 1 from public.app_config where key = 'automation_control') then
    return;
  end if;
  select exists(
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_config' and column_name = 'id'
  ) into v_has_id;
  if not v_has_id then
    insert into public.app_config (key, value, updated_at) values ('automation_control', v_value, now());
    return;
  end if;
  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'app_config' and column_name = 'id';
  if v_id_type = 'uuid' then
    insert into public.app_config (id, key, value, updated_at) values (gen_random_uuid(), 'automation_control', v_value, now());
  elsif v_id_type in ('text', 'character varying') then
    insert into public.app_config (id, key, value, updated_at) values (gen_random_uuid()::text, 'automation_control', v_value, now());
  else
    execute 'select coalesce(max(id), 0) + 1 from public.app_config' into v_id;
    execute 'insert into public.app_config (id, key, value, updated_at) values ($1, $2, $3, $4)'
      using v_id, 'automation_control', v_value, now();
  end if;
end $$;

-- إيقاف المصادر النشطة مؤقتاً وحفظ قائمتها
drop table if exists pg_temp._paused_sources_v6314;
create temp table _paused_sources_v6314 as
select id from public.ingest_sources where is_active = true;

with paused as (
  update public.ingest_sources
     set is_active = false,
         inactive_reason = 'متوقف مؤقتاً: إيقاف النشر التلقائي حتى إثبات الإصلاح v6.31.4'
   where is_active = true
  returning id
)
insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'مصادر تلقائية أُوقفت مؤقتاً', count(*)::text from paused;

update public.app_config
   set value = value || jsonb_build_object(
         'paused_source_ids',
         (select coalesce(jsonb_agg(id), '[]'::jsonb) from pg_temp._paused_sources_v6314)
       ),
       updated_at = now()
 where key = 'automation_control'
   and not (value ? 'paused_source_ids');

-- جدولة حذف رسالة القناة لكل إعلان مخفي سبق إرساله إلى تيليجرام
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
         and l.status = 'rejected'
         and coalesce(l.admin_note, '') like '%إخفاء عاجل v6.31.4%'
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
  insert into pg_temp._cleanup_report_v6314(section, item, detail)
  values ('ملخص', 'رسائل قناة مجدولة للحذف', n::text);
end $$;

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'عدد الصفوف المخفية في هذا التشغيل', count(*)::text
from pg_temp._cleanup_report_v6314 where section = 'مخفي';

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'الإعلانات المنشورة (active) المتبقية بعد التنظيف', count(*)::text
from public.listings where status = 'active';

insert into pg_temp._cleanup_report_v6314(section, item, detail)
select 'ملخص', 'حالة النشر التلقائي بعد التنظيف',
       coalesce((select value::text from public.app_config where key = 'automation_control'), 'غير مضبوطة');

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
       telegram_message_id as "رسالة تيليجرام",
       action as "الإجراء"
from pg_temp._cleanup_report_v6314
order by ordinal;
