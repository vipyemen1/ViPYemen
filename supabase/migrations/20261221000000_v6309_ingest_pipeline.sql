-- v6.30.9: repair live schema drift, complete the listing review path and the
-- auto-ingest pipeline. Idempotent: safe to run more than once.
-- Apply order: after 20261220010000_v6308_remove_admin_2fa.sql.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1) Repair tables that exist on production with an older column set.
--    (Migrations v6.30.1 / v6.30.3 used CREATE TABLE IF NOT EXISTS, so the old
--    live tables were kept and the new columns were never added.)
-- ============================================================================

-- listings: lifecycle + review columns from v6.30.1, plus Telegram tracking.
alter table public.listings add column if not exists origin text not null default 'auto_ingest';
alter table public.listings add column if not exists type text;
alter table public.listings add column if not exists fields jsonb not null default '{}'::jsonb;
alter table public.listings add column if not exists contact_email text;
alter table public.listings add column if not exists phone_verified boolean not null default false;
alter table public.listings add column if not exists admin_note text;
alter table public.listings add column if not exists updated_at timestamptz not null default now();
alter table public.listings add column if not exists archived_at timestamptz;
alter table public.listings add column if not exists platform_visible_days integer not null default 30;
alter table public.listings add column if not exists expires_at timestamptz;
alter table public.listings add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.listings add column if not exists telegram_message_id bigint;
alter table public.listings add column if not exists telegram_published_at timestamptz;
alter table public.listings add column if not exists review_status text;
alter table public.listings add column if not exists dedupe_key text;
alter table public.listings add column if not exists published_at timestamptz;
alter table public.listings add column if not exists city text;
alter table public.listings add column if not exists description text;
alter table public.listings add column if not exists source_url text;
alter table public.listings add column if not exists source_name text;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- helper functions (idempotent; live may not have received v6.30.3)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.status = 'active');
$$;
grant execute on function public.is_admin() to authenticated, anon;

create or replace function public.is_active_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.status = 'active');
$$;
grant execute on function public.is_active_admin() to authenticated;


alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings drop constraint if exists listings_status_lifecycle_v6301_check;
alter table public.listings drop constraint if exists listings_status_lifecycle_v6309_check;
alter table public.listings add constraint listings_status_lifecycle_v6309_check
  check (status in ('active','pending_review','expired','sold','hired','vacant','archived','blocked','rejected'));

create unique index if not exists listings_source_url_uidx on public.listings(source_url) where source_url is not null;
create unique index if not exists listings_dedupe_key_uidx on public.listings(dedupe_key) where dedupe_key is not null;
create index if not exists listings_category_status_published_idx on public.listings(category, status, published_at desc);
create index if not exists listings_expires_at_idx on public.listings(expires_at);
create index if not exists listings_origin_status_created_idx on public.listings(origin, status, created_at desc);

drop trigger if exists trg_listings_updated_at on public.listings;
create trigger trg_listings_updated_at before update on public.listings
  for each row execute function public.set_updated_at();

-- offers / ads
alter table public.offers add column if not exists published_at timestamptz;
alter table public.offers add column if not exists updated_at timestamptz not null default now();
alter table public.ads add column if not exists image_url text;
alter table public.ads add column if not exists platform_visible_days integer;
alter table public.ads add column if not exists updated_at timestamptz not null default now();

-- notifications
alter table public.notifications add column if not exists target_type text not null default 'all';
alter table public.notifications add column if not exists target_user_id uuid references auth.users(id) on delete set null;
alter table public.notifications add column if not exists payload jsonb not null default '{}'::jsonb;
alter table public.notifications add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.notifications add column if not exists updated_at timestamptz not null default now();

-- followups (live keeps full_name from the old schema)
alter table public.followups add column if not exists name text;
update public.followups set name = full_name where (name is null or name = '') and full_name is not null;

-- job_applications (live has applicant_name/job_id only)
alter table public.job_applications add column if not exists listing_id uuid references public.listings(id) on delete set null;
alter table public.job_applications add column if not exists job_title text not null default '';
alter table public.job_applications add column if not exists name text not null default '';
alter table public.job_applications add column if not exists city text;
alter table public.job_applications add column if not exists cover_note text;
alter table public.job_applications add column if not exists admin_note text;
update public.job_applications set name = applicant_name where (name is null or name = '') and applicant_name is not null;
update public.job_applications set job_title = coalesce(job_title, '') where job_title is null;

-- contracts (live has a reduced column set)
alter table public.contracts add column if not exists phone text not null default '';
alter table public.contracts add column if not exists party_a text;
alter table public.contracts add column if not exists party_b text;
alter table public.contracts add column if not exists national_id text;
alter table public.contracts add column if not exists amount numeric not null default 0;
alter table public.contracts add column if not exists currency text not null default 'YER';
alter table public.contracts add column if not exists body text;
alter table public.contracts add column if not exists voice_url text;
alter table public.contracts add column if not exists signed_at timestamptz;
alter table public.contracts add column if not exists paid_at timestamptz;
alter table public.contracts add column if not exists archived_at timestamptz;

-- publishing_logs (live has a reduced column set)
alter table public.publishing_logs add column if not exists actor_id uuid references auth.users(id) on delete set null;
alter table public.publishing_logs add column if not exists entity_type text not null default 'manual';
alter table public.publishing_logs add column if not exists entity_id uuid;
alter table public.publishing_logs add column if not exists action text not null default 'publish';
alter table public.publishing_logs add column if not exists channel text not null default 'app';
alter table public.publishing_logs add column if not exists details jsonb not null default '{}'::jsonb;

-- finance
alter table public.finance add column if not exists kind text;
alter table public.finance add column if not exists title text;
alter table public.finance add column if not exists currency text not null default 'YER';
alter table public.finance add column if not exists note text;
-- legacy finance rows keep kind null until an admin sets it (live table has no legacy type column).
-- legacy finance rows keep title null until an admin sets it (live table has no legacy description column).

-- releases
alter table public.releases add column if not exists url text;
alter table public.releases add column if not exists published_at timestamptz;

-- email_campaigns
alter table public.email_campaigns add column if not exists target text not null default 'all';
alter table public.email_campaigns add column if not exists scheduled_at timestamptz;

-- app_config
alter table public.app_config add column if not exists updated_by uuid references auth.users(id) on delete set null;

-- orders (missing on live; used by the control panel counters)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  service_key text,
  title text not null default '',
  details jsonb not null default '{}'::jsonb,
  status text not null default 'new',
  total_amount numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.orders enable row level security;
drop policy if exists "orders_admin_all" on public.orders;
create policy "orders_admin_all" on public.orders for all to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin())) with check (coalesce(public.is_active_admin(), public.is_admin()));

-- ============================================================================
-- 2) Ingest pipeline columns (sources, logs, blocklist)
-- ============================================================================
alter table public.ingest_sources add column if not exists feed_items integer;
alter table public.ingest_sources add column if not exists http_status integer;
alter table public.ingest_sources add column if not exists inactive_reason text;
alter table public.ingest_sources add column if not exists mixed boolean not null default false;
alter table public.ingest_sources add column if not exists last_checked_at timestamptz;
alter table public.ingest_sources add column if not exists proof_note text;

alter table public.ingest_logs add column if not exists run_id uuid;
alter table public.ingest_logs add column if not exists telegram_posted integer not null default 0;
alter table public.ingest_logs add column if not exists telegram_errors integer not null default 0;

alter table public.ingest_blocklist add column if not exists created_at timestamptz not null default now();

-- ============================================================================
-- 3) RLS: public reads only active non-expired listings; public may submit for
--    review only; admin manages; ingest logs are written by service_role only.
-- ============================================================================
alter table public.listings enable row level security;

drop policy if exists "public_read_active_listings" on public.listings;
create policy "public_read_active_listings" on public.listings for select to anon, authenticated
  using (status = 'active' and (expires_at is null or expires_at > now()));

drop policy if exists "public_submit_listing_for_review" on public.listings;
create policy "public_submit_listing_for_review" on public.listings for insert to anon, authenticated
  with check (
    origin = 'user'
    and status = 'pending_review'
    and category in ('jobs','real_estate','e_marketing','software')
  );

drop policy if exists "users_read_own_listings" on public.listings;
create policy "users_read_own_listings" on public.listings for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "admin_manage_listings" on public.listings;
create policy "admin_manage_listings" on public.listings for all to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()))
  with check (coalesce(public.is_active_admin(), public.is_admin()));

-- ingest sources / blocklist: admin read+write; logs: admin read only.
alter table public.ingest_sources enable row level security;
alter table public.ingest_logs enable row level security;
alter table public.ingest_blocklist enable row level security;

drop policy if exists "admin_read_ingest_sources" on public.ingest_sources;
create policy "admin_read_ingest_sources" on public.ingest_sources for select to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()));
drop policy if exists "admin_manage_ingest_sources" on public.ingest_sources;
create policy "admin_manage_ingest_sources" on public.ingest_sources for all to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()))
  with check (coalesce(public.is_active_admin(), public.is_admin()));

drop policy if exists "admin_read_ingest_logs" on public.ingest_logs;
create policy "admin_read_ingest_logs" on public.ingest_logs for select to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()));
drop policy if exists "admin_manage_ingest_logs" on public.ingest_logs;

drop policy if exists "admin_read_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_read_ingest_blocklist" on public.ingest_blocklist for select to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()));
drop policy if exists "admin_manage_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_manage_ingest_blocklist" on public.ingest_blocklist for all to authenticated
  using (coalesce(public.is_active_admin(), public.is_admin()))
  with check (coalesce(public.is_active_admin(), public.is_admin()));

revoke all on public.ingest_logs from anon, authenticated;
grant select on public.ingest_logs to authenticated;
grant all on public.ingest_logs to service_role;

-- ============================================================================
-- 4) Lifecycle function: expire -> archive -> delete (30/45/21 day window set
--    by auto-ingest). Daily cleanup also runs inside auto-ingest.
-- ============================================================================
create or replace function public.cleanup_listings_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired int := 0;
  v_archived int := 0;
  v_deleted int := 0;
  v_arch2 int := 0;
begin
  with u as (
    update public.listings
    set status = 'expired', updated_at = now()
    where status = 'active' and expires_at is not null and expires_at < now()
    returning 1
  ) select count(*) into v_expired from u;

  with u as (
    update public.listings
    set status = 'archived', archived_at = coalesce(archived_at, now()), updated_at = now()
    where status in ('expired','active','sold','hired','vacant') and expires_at is not null and expires_at < now() - interval '7 days'
    returning 1
  ) select count(*) into v_archived from u;

  with u as (
    update public.listings
    set status = 'archived', archived_at = coalesce(archived_at, now()), updated_at = now()
    where status in ('rejected','blocked') and updated_at < now() - interval '7 days'
    returning 1
  ) select count(*) into v_arch2 from u;

  with d as (
    delete from public.listings
    where status = 'archived' and coalesce(archived_at, updated_at, created_at) < now() - interval '30 days'
    returning 1
  ) select count(*) into v_deleted from d;

  return jsonb_build_object('expired', v_expired, 'archived', v_archived + v_arch2, 'deleted', v_deleted, 'ran_at', now());
end;
$$;
revoke all on function public.cleanup_listings_lifecycle() from anon, authenticated;
grant execute on function public.cleanup_listings_lifecycle() to service_role;

-- ============================================================================
-- 5) Approved source allowlist seed. Proof table (checked 2026-12-20):
--    url = actual feed/sitemap URL, HTTP status and item count measured before
--    the build. Sources without an official feed/sitemap stay inactive with a
--    written reason. Mixed marketplaces are flagged mixed=true: auto-ingest
--    classifies by keywords and URL path, unclear items go to pending_review.
-- ============================================================================
update public.ingest_sources set is_active = false,
  inactive_reason = coalesce(inactive_reason, 'superseded by v6.30.9 verified feed URL')
where url in (
  'https://yemenhr.com/', 'http://yemenhrportal.com', 'https://www.cpfyemen.com',
  'https://al-yemen.com/', 'https://hrajye.com', 'https://alharajyemen.com',
  'https://ye.opensooq.com', 'https://sakank.com/', 'https://ye.alaqarya.com/ar/offers',
  'https://aqaralyemen.com', 'http://www.sanaaonline.net', 'https://mazyemen.com/'
);

insert into public.ingest_sources
  (name, url, category, type, is_active, mixed, http_status, feed_items, proof_note, inactive_reason, last_checked_at)
values
  ('Yemen HR', 'https://yemenhr.com/', 'jobs', 'sitemap', false, false, 500, 0,
   'robots.txt lists /sitemap.xml; HTTP 500 on 2026-12-20; no official RSS.', 'لا يوجد feed رسمي: sitemap.xml يعيد HTTP 500 ولا يوجد RSS.', now()),
  ('البوابة اليمنية للموارد البشرية', 'https://yemenhrportal.com/feed', 'jobs', 'rss', true, false, 200, 6,
   'official RSS link on homepage; 6 items on 2026-12-20', null, now()),
  ('منصة فرص', 'https://www.cpfyemen.com/', 'jobs', 'sitemap', false, false, 404, 0,
   '/feed, /sitemap.xml, /robots.txt: no official feed/sitemap (HTTP 404).', 'لا يوجد feed أو sitemap رسمي (HTTP 404).', now()),
  ('باب اليمن', 'https://al-yemen.com/index.xml', 'jobs', 'rss', true, false, 200, 11,
   'official RSS link on homepage; 11 items on 2026-12-20', null, now()),
  ('حراجية', 'https://hrajye.com/sitemap_opportunities.xml', 'e_marketing', 'sitemap', true, true, 200, 35,
   'official sitemap_index lists sitemap_opportunities.xml; 35 URLs on 2026-12-20', null, now()),
  ('الحراج اليمني', 'https://alharajyemen.com/sitemap.xml', 'e_marketing', 'sitemap', true, true, 200, 5,
   'robots.txt lists /sitemap.xml; 5 URLs on 2026-12-20', null, now()),
  ('السوق المفتوح اليمن', 'https://ye.opensooq.com/sitemap/ye/ar-posts1.xml', 'e_marketing', 'sitemap', true, true, 200, 11013,
   'country sitemap index -> ar-posts1.xml; 11013 URLs on 2026-12-20', null, now()),
  ('سكنك', 'https://sakank.com/sitemap-properties.xml', 'real_estate', 'sitemap', true, false, 200, 190,
   'robots.txt lists /sitemap.xml -> sitemap-properties.xml; 190 URLs on 2026-12-20', null, now()),
  ('العقارية.كوم', 'https://ye.alaqarya.com/sitemap.xml', 'real_estate', 'sitemap', true, false, 200, 16,
   '/sitemap.xml HTTP 200; 16 URLs on 2026-12-20', null, now()),
  ('عقار اليمن', 'https://aqaralyemen.com/', 'real_estate', 'sitemap', false, false, 404, 0,
   'no robots.txt and no official RSS/sitemap (HTTP 404) on 2026-12-20', 'لا يوجد feed أو sitemap رسمي (HTTP 404).', now()),
  ('صنعاء اونلاين', 'https://sanaaonline.net/rss.xml', 'real_estate', 'rss', true, false, 200, 25,
   'official RSS/Atom link on homepage; 25 items on 2026-12-20', null, now()),
  ('ماز العقارية', 'https://mazyemen.com/', 'real_estate', 'sitemap', false, false, 404, 0,
   '/feed, /rss.xml, /sitemap.xml: no official feed/sitemap (HTTP 404).', 'لا يوجد feed أو sitemap رسمي (HTTP 404).', now())
on conflict (url) do update set
  name = excluded.name,
  category = excluded.category,
  type = excluded.type,
  is_active = excluded.is_active,
  mixed = excluded.mixed,
  http_status = excluded.http_status,
  feed_items = excluded.feed_items,
  proof_note = excluded.proof_note,
  inactive_reason = excluded.inactive_reason,
  last_checked_at = excluded.last_checked_at;

-- ============================================================================
-- 6) Complete the existing listings data without recreating the table:
--    - active rows without expiry get the section window (30/45/21 days)
--    - legacy sitemap category pages (title = "jobs", URL ends with "/") are
--      archived so they never show as empty listings.
-- ============================================================================
update public.listings
set expires_at = now() + case
  when category = 'jobs' then interval '30 days'
  when category = 'real_estate' then interval '45 days'
  else interval '21 days' end,
  platform_visible_days = case when category = 'jobs' then 30 when category = 'real_estate' then 45 else 21 end
where status = 'active' and expires_at is null;

update public.listings
set status = 'archived', archived_at = now(), updated_at = now()
where status = 'active' and origin = 'auto_ingest' and (
  source_url ~ '/$'
  or lower(title) in ('jobs','jobtypes','عقد','دوام كامل','عمل حر')
  or description = 'jobs'
);

-- Realtime for public listing updates (ignore if already a member).
do $$
begin
  alter publication supabase_realtime add table public.listings;
exception when others then null;
end $$;

notify pgrst, 'reload schema';
