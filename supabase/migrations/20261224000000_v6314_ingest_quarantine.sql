-- v6.31.4 (file tag v6314): stop empty/code-only listings.
-- 1) Force auto-publish OFF (quarantine mode) even if it was enabled before.
-- 2) Add honest counters to ingest_logs (published / pending / rejected).
-- 3) Make the publishing quality gate self-contained (works even if the
--    20261223000000 quality migration was not applied yet).
-- Idempotent: safe to run more than once.

create extension if not exists pgcrypto;

-- 1) Quality gate columns + per-source rejected paths (idempotent)
alter table public.listings add column if not exists quality_override boolean not null default false;
alter table public.listings add column if not exists quality_override_reason text;
alter table public.listings add column if not exists archived_at timestamptz;
alter table public.listings add column if not exists admin_note text;
alter table public.ingest_sources add column if not exists rejected_paths text[];
alter table public.ingest_sources add column if not exists is_active boolean not null default true;
alter table public.ingest_sources add column if not exists inactive_reason text;

-- 2) ingest_logs counters: inserted = all new rows; published/pending/rejected split.
alter table public.ingest_logs add column if not exists pending integer not null default 0;
alter table public.ingest_logs add column if not exists rejected integer not null default 0;
alter table public.ingest_logs add column if not exists published integer not null default 0;

-- 3) Force quarantine mode: direct auto-publish is OFF.
update public.app_config
   set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end)
               || jsonb_build_object(
                    'auto_publish_paused', true,
                    'ingest_quarantine_mode', true,
                    'paused_at', now(),
                    'paused_by', 'v6314_ingest_quarantine',
                    'reason', 'إيقاف النشر التلقائي المباشر مؤقتاً — كل عنصر جديد يدخل المراجعة أو المرفوضات'
                  ),
       updated_at = now()
 where key = 'automation_control';

do $$
declare
  v_value jsonb := jsonb_build_object(
    'auto_publish_paused', true,
    'ingest_quarantine_mode', true,
    'paused_by', 'v6314_ingest_quarantine',
    'reason', 'إيقاف النشر التلقائي المباشر مؤقتاً — كل عنصر جديد يدخل المراجعة أو المرفوضات'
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
end $$;

-- 4) Shared SQL quality gate (mirrors JS/TS listingQualityMissing)
create or replace function public.listing_quality_missing(p jsonb)
returns text[]
language plpgsql immutable
as $$
declare
  title text := btrim(coalesce(p->>'title', ''));
  descr text := btrim(coalesce(p->>'description', ''));
  cat text := coalesce(p->>'category', '');
  f jsonb := case when jsonb_typeof(p->'fields') = 'object' then p->'fields' else '{}'::jsonb end;
  city text := lower(btrim(coalesce(p->>'city', '')));
  price_num numeric := null;
  has_price boolean := false;
  explicit_contact boolean := false;
  has_img boolean := false;
  has_city boolean := false;
  ptype text := btrim(coalesce(f->>'propertyType', ''));
  area_txt text := btrim(coalesce(f->>'area', ''));
  missing text[] := array[]::text[];
begin
  if price_num is null and coalesce(p->>'price', '') ~ '^[0-9]+(\.[0-9]+)?$' then
    price_num := (p->>'price')::numeric;
  end if;
  has_price := coalesce(price_num, 0) > 0;
  explicit_contact := (coalesce(descr, '') || ' ' || coalesce(f::text, '')) ~ '(عند\s*التواصل|بالتواصل|على\s*التواصل|السعر\s*عند|حسب\s*التواصل|التفاوض|contact\s*for\s*price|price\s*on\s*request)';

  has_img := coalesce(p->>'image_url', '') ~* '^https?://'
    or coalesce(f->>'imageUrl', '') ~* '^https?://'
    or exists (
      select 1 from jsonb_array_elements_text(case when jsonb_typeof(f->'images') = 'array' then f->'images' else '[]'::jsonb end) e
      where e ~* '^https?://'
    )
    or exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(f->'attachments') = 'array' then f->'attachments' else '[]'::jsonb end) a
      where coalesce(a->>'url', '') ~* '^https?://' and coalesce(a->>'kind', 'image') = 'image'
    );

  has_city := (city <> '' and city not in ('اليمن', 'yemen', 'الجمهورية اليمنية'))
    or btrim(coalesce(f->>'district', '')) <> ''
    or btrim(coalesce(f->>'neighborhood', '')) <> '';

  -- Title
  if title !~ '[ء-ي]' then
    missing := array_append(missing, 'عنوان عربي وصفي');
  elsif length(title) < 5
     or lower(title) in ('yemen real estate','real estate','properties','property','jobs','job','عقارات','عقار','وظائف','وظيفة','إعلان','اعلان','عروض','عرض','منتجات','منتج','سيارات','سيارة','حراج','للبيع')
     or (title || ' ' || descr) ~* '(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)'
     or (title || ' ' || descr) ~* '(^|[^a-z])(test|tests|testing)([^a-z]|$)' then
    missing := array_append(missing, 'عنوان عربي وصفي غير تجريبي');
  end if;

  -- Description
  if descr = '' then
    missing := array_append(missing, 'وصف الإعلان');
  elsif descr ~* '(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)'
     or descr ~* '(^|[^a-z])(test|tests|testing)([^a-z]|$)' then
    missing := array_append(missing, 'وصف غير تجريبي');
  elsif length(title) >= 4 and position(lower(title) in lower(descr)) > 0 then
    missing := array_append(missing, 'وصف غير مكرر لعنوان الإعلان');
  elsif length(descr) < 10 then
    missing := array_append(missing, 'وصف كافٍ (10 أحرف على الأقل)');
  elsif descr !~ '[ء-ي]' and descr ~ '[A-Za-z]{4,}' then
    missing := array_append(missing, 'وصف بالعربية');
  end if;

  -- Per-category rules
  if cat in ('real_estate', 'realestate') then
    if not has_img then missing := array_append(missing, 'صورة واحدة على الأقل'); end if;
    if not has_price and not explicit_contact then missing := array_append(missing, 'السعر أو عبارة «عند التواصل» صراحة'); end if;
    if not has_city then missing := array_append(missing, 'المدينة (وليس اليمن فقط)'); end if;
    if ptype = '' and title !~ '(أرض|ارض|شقة|فيلا|منزل|بيت|عمارة|محل|مزرعة|مكتب|عقار|سكن|شقق|أراضي|اراضي)' then
      missing := array_append(missing, 'نوع العقار');
    end if;
    if area_txt !~ '[0-9]' then missing := array_append(missing, 'المساحة'); end if;
  elsif cat = 'jobs' then
    if not has_city then missing := array_append(missing, 'المدينة'); end if;
    if length(descr) < 20 then missing := array_append(missing, 'وصف وظيفي كافٍ (20 حرفاً على الأقل)'); end if;
    if btrim(coalesce(f->>'profession', '') || coalesce(f->>'company', '') || coalesce(f->>'jobTitle', '')) = '' and title !~ '[ء-ي]' then
      missing := array_append(missing, 'المسمى الوظيفي');
    end if;
  elsif cat in ('e_marketing', 'emarket') then
    if not has_img then missing := array_append(missing, 'صورة واحدة على الأقل'); end if;
    if not has_price and not explicit_contact then missing := array_append(missing, 'السعر أو عبارة «عند التواصل» صراحة'); end if;
    if not has_city then missing := array_append(missing, 'المدينة'); end if;
  elsif cat = 'software' then
    if not has_img then missing := array_append(missing, 'صورة واحدة على الأقل'); end if;
  end if;

  return missing;
end $$;

grant execute on function public.listing_quality_missing(jsonb) to anon, authenticated, service_role;

-- 5) BEFORE INSERT/UPDATE trigger: blocks transition INTO active when incomplete.
create or replace function public.enforce_listing_quality()
returns trigger
language plpgsql
as $$
declare
  missing text[];
  becoming_active boolean;
begin
  if NEW.status is distinct from 'active' then
    return NEW;
  end if;
  if coalesce(NEW.quality_override, false) then
    return NEW;
  end if;
  becoming_active := TG_OP = 'INSERT' or OLD.status is distinct from 'active';
  if not becoming_active then
    return NEW;
  end if;
  missing := public.listing_quality_missing(to_jsonb(NEW));
  if coalesce(array_length(missing, 1), 0) > 0 then
    raise exception 'QUALITY_GATE: %', array_to_string(missing, '، ')
      using errcode = '23514';
  end if;
  return NEW;
end $$;

drop trigger if exists trg_enforce_listing_quality on public.listings;
create trigger trg_enforce_listing_quality
  before insert or update on public.listings
  for each row execute function public.enforce_listing_quality();

-- 6) Storage bucket for re-hosted listing images.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('listing-images', 'listing-images', true)
    on conflict (id) do update set public = true;
  end if;
end $$;

notify pgrst, 'reload schema';
