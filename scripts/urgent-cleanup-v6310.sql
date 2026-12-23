-- ============================================================================
-- ViP Yemen — تنظيف عاجل للإعلانات المنشورة الناقصة/التجريبية (v6.31.0/v6.31.1)
-- الصق هذا الملف كاملاً في Supabase SQL Editor ثم اضغط Run مرة واحدة.
--
-- ماذا يفعل:
--   1) تصنيف كل إعلان منشور (active/sold/hired/vacant) بمسار رابط المصدر:
--      أ) صفحات الموقع غير الإعلانية (وسوم، شركات، عن الموقع، بحث/تصنيفات،
--         مقالات، فهارس، منح/مناقصات) → status = 'rejected' بسبب «ليست إعلاناً».
--      ب) الإعلانات الحقيقية الناقصة حسب معايير القسم (كما في بوابة الجودة:
--         الوظائف لا تشترط صورة ولا سعراً) → status = 'pending_review'
--         لتُستكمل بالـbackfill.
--      ج) الإعلانات السليمة تبقى كما هي.
--      لا حذف نهائي إطلاقاً.
--   2) يوقف النشر التلقائي من المصادر فوراً (is_active=false لكل المصادر
--      النشطة) ويحفظ قائمتها في app_config/automation_control لإرجاعها لاحقاً.
--   3) يضيف مهام telegram_delete لكل ما عُدّل وأُرسل للقناة، ولكل إعلان مخفي/
--      مرفوض سابقاً ما يزال له telegram_message_id (إن كان جدول system_jobs
--      موجوداً — يُنفَّذ عند نشر automation-worker المحدّث).
--
-- موضعه في Runbook: بعد الهجرات الخمس (لأن جدول system_jobs يُنشأ في الهجرة
-- الرابعة). إعادة تشغيله بعد الهجرات آمنة وتجدول الحذف للمخفي/المرفوض سابقاً.
--   4) يعيد جدولاً واحداً: ملخص الأعداد + تفاصيل حسب التصنيف/النطاق/نوع الرابط
--      ثم قائمة الصفوف المعدّلة مع سبب كل صف وإجرائه الجديد.
--
-- آمن عند إعادة التشغيل: التشغيل الثاني لا يعدّل شيئاً جديداً ولا يحذف شيئاً
-- ولا يعيد جدولة مهام القناة (dedupe).
-- كل من pending_review وrejected خارج RLS العامة ومن الويب وتطبيق المستخدم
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
  telegram_message_id bigint,
  action text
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

-- 2) تصنيف كل صف: مسار الرابط أولاً (غير إعلان) ثم معايير القسم (ناقص)
drop table if exists pg_temp._cleanup_classified;
create temp table _cleanup_classified as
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
)
select
  c.*,
  case when c.nl is not null then 'rejected'
       when c.lang_dup then 'rejected'
       when cardinality(c.reasons) > 0 then 'pending_review'
       else 'keep' end as action
from deduped c;

-- 2أ) تفاصيل المعاينة/التقرير: حسب التصنيف، النطاق، نوع الرابط، وقابلية الـbackfill
insert into pg_temp._cleanup_report(section, item, detail)
select 'حسب التصنيف', coalesce(category, '(بلا تصنيف)'),
       'الإجمالي: ' || count(*)::text
         || ' — إعلانات حقيقية ناقصة: ' || count(*) filter (where action = 'pending_review')::text
         || ' — ليست إعلاناً: ' || count(*) filter (where action = 'rejected')::text
         || ' — سليم: ' || count(*) filter (where action = 'keep')::text
from pg_temp._cleanup_classified group by category;

insert into pg_temp._cleanup_report(section, item, detail)
select 'حسب المصدر/النطاق', coalesce(nullif(host, ''), '(بلا رابط مصدر)'),
       'الإجمالي: ' || count(*)::text
         || ' — إعلانات حقيقية ناقصة: ' || count(*) filter (where action = 'pending_review')::text
         || ' — ليست إعلاناً: ' || count(*) filter (where action = 'rejected')::text
         || ' — سليم: ' || count(*) filter (where action = 'keep')::text
from pg_temp._cleanup_classified group by host;

insert into pg_temp._cleanup_report(section, item, detail)
select 'حسب نوع الرابط',
       case when nl is not null then 'غير إعلان — ' || nl
            when lang_dup then 'مكرر لغة (نسخة إنجليزية)'
            else 'إعلان (رابط إعلان)' end,
       count(*)::text
from pg_temp._cleanup_classified where action <> 'keep'
group by case when nl is not null then 'غير إعلان — ' || nl
              when lang_dup then 'مكرر لغة (نسخة إنجليزية)'
              else 'إعلان (رابط إعلان)' end;

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'إعلانات حقيقية ناقصة لها source_url صالح للـbackfill',
       count(*)::text
from pg_temp._cleanup_classified
where action = 'pending_review'
  and coalesce(source_url, '') ~* '^https?://'
  and host in (
    'yemenhr.com','www.yemenhr.com','yemenhrportal.com','www.yemenhrportal.com',
    'cpfyemen.com','www.cpfyemen.com','al-yemen.com','www.al-yemen.com',
    'hrajye.com','www.hrajye.com','alharajyemen.com','www.alharajyemen.com',
    'ye.opensooq.com','sakank.com','www.sakank.com','ye.alaqarya.com',
    'aqaralyemen.com','www.aqaralyemen.com','sanaaonline.net','www.sanaaonline.net',
    'mazyemen.com','www.mazyemen.com'
  );

-- 2ب) التنفيذ: غير إعلان → rejected، إعلان حقيقي ناقص → pending_review
with updated as (
  update public.listings l
     set status = c.action,
         admin_note = left(
           concat_ws(' | ',
             nullif(btrim(coalesce(l.admin_note, '')), ''),
             case when c.nl is not null
                  then 'إخفاء عاجل v6.31.1 — ليست إعلاناً: ' || c.nl
                  when c.lang_dup
                  then 'إخفاء عاجل v6.31.1 — مكرر لغة: نسخة إنجليزية مكررة لكود ' || c.code
                  else 'إخفاء عاجل v6.31.1 — ناقص: ' || array_to_string(c.reasons, '، ') end
           ), 1000),
         updated_at = now()
    from pg_temp._cleanup_classified c
   where l.id = c.id
     and c.action <> 'keep'
  returning l.id, c.title, c.category, c.status as status_before, c.nl, c.reasons, c.lang_dup, c.code,
            c.source_url, c.telegram_message_id, c.action
)
insert into pg_temp._cleanup_report(section, item, detail, listing_id, category, status_before, reasons, source_url, telegram_message_id, action)
select 'مخفي', title,
       case when nl is not null then 'ليست إعلاناً: ' || nl
            when lang_dup then 'مكرر لغة: نسخة إنجليزية مكررة لكود ' || code
            else 'ناقص: ' || array_to_string(reasons, '، ') end,
       id, category, status_before,
       case when lang_dup then 'مكرر لغة' else array_to_string(reasons, '، ') end,
       source_url, telegram_message_id, action
from updated;

-- 3) إيقاف النشر التلقائي: علم عام + إيقاف المصادر النشطة مع حفظ قائمتها
-- app_config has its own primary key on id and key has no unique constraint on
-- live, so avoid ON CONFLICT (key) and choose a safe id when inserting.
update public.app_config
   set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end)
               || jsonb_build_object(
                    'auto_publish_paused', true,
                    'paused_at', now(),
                    'paused_by', 'urgent_cleanup_v6310',
                    'reason', 'إيقاف النشر التلقائي من المصادر مؤقتاً حتى تفعيل بوابة الجودة'
                  ),
       updated_at = now()
 where key = 'automation_control';

do $$
declare
  v_value jsonb := jsonb_build_object(
    'auto_publish_paused', true,
    'paused_at', now(),
    'paused_by', 'urgent_cleanup_v6310',
    'reason', 'إيقاف النشر التلقائي من المصادر مؤقتاً حتى تفعيل بوابة الجودة'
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
    insert into public.app_config (key, value, updated_at)
    values ('automation_control', v_value, now());
    return;
  end if;

  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'app_config' and column_name = 'id';

  if v_id_type = 'uuid' then
    insert into public.app_config (id, key, value, updated_at)
    values (gen_random_uuid(), 'automation_control', v_value, now());
  elsif v_id_type in ('text', 'character varying') then
    insert into public.app_config (id, key, value, updated_at)
    values (gen_random_uuid()::text, 'automation_control', v_value, now());
  else
    execute 'select coalesce(max(id), 0) + 1 from public.app_config' into v_id;
    execute 'insert into public.app_config (id, key, value, updated_at) values ($1, $2, $3, $4)'
      using v_id, 'automation_control', v_value, now();
  end if;
end;
$$;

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

-- 4) جدولة حذف رسالة القناة لكل صف عُدّل وسبق إرساله إلى تيليجرام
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
           -- إعادة تشغيل بعد أن صار المخفي pending_review/rejected: جدوِل الحذف له أيضاً
           or (l.status in ('pending_review', 'rejected')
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
select 'ملخص', 'عدد الإعلانات الحقيقية الناقصة المحوّلة إلى pending_review',
       count(*)::text
from pg_temp._cleanup_report
where section = 'مخفي' and action = 'pending_review';

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'عدد الصفوف المحوّلة إلى rejected (ليست إعلاناً أو مكرر لغة)',
       count(*)::text
from pg_temp._cleanup_report
where section = 'مخفي' and action = 'rejected';

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'منها نسخ إنجليزية مكررة (مكرر لغة)',
       count(*)::text
from pg_temp._cleanup_report
where section = 'مخفي' and detail like 'مكرر لغة%';

insert into pg_temp._cleanup_report(section, item, detail)
select 'ملخص', 'إجمالي الصفوف المعدّلة في هذا التشغيل',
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

-- 6) النتيجة: الملخص والتفاصيل أولاً ثم قائمة المعدّلين مع سبب كل صف
select section as "القسم",
       item as "البند / العنوان",
       detail as "التفاصيل / السبب",
       listing_id as "معرّف الإعلان",
       category as "التصنيف",
       status_before as "الحالة قبل الإجراء",
       source_url as "رابط المصدر",
       telegram_message_id as "رسالة تيليجرام",
       action as "الإجراء الجديد"
from pg_temp._cleanup_report
order by ordinal;
