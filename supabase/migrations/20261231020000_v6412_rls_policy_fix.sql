-- v6.42.1: RLS policy correction for live drift (ads, offers, app_settings,
-- features, listings, orders, ingest_blocklist, ingest_logs, ingest_sources).
-- One transaction. Idempotent: safe to run more than once.
-- RLS stays enabled on every table. No public write access is added.
-- Public read policies for active listings/ads/offers/config are not changed.
--
-- HOW TO APPLY: paste this whole file into Supabase SQL Editor and run it.
--
-- Special note on is_admin() / is_active_admin():
-- Both helpers are defined in migration 20261221000000_v6309_ingest_pipeline.sql
-- with the same body: role = 'admin' and status = 'active' for auth.uid().
-- The corrected policies below use an explicit OR with false so a NULL result
-- from either helper can never make the policy condition NULL.

begin;

-- ============================================================================
-- 0) Document removed policies (for reference / rollback)
-- ============================================================================
-- These four policies were open to role public with USING (true) and
-- WITH CHECK (true) for ALL commands. They were removed because any visitor
-- could read, insert, update and delete every row.
--
-- REMOVED: public.ads
--   CREATE POLICY "admin all ads" ON public.ads FOR ALL TO public
--     USING (true) WITH CHECK (true);
-- REMOVED: public.offers
--   CREATE POLICY "admin all offers" ON public.offers FOR ALL TO public
--     USING (true) WITH CHECK (true);
-- REMOVED: public.app_settings
--   CREATE POLICY "admin all app_settings" ON public.app_settings FOR ALL TO public
--     USING (true) WITH CHECK (true);
-- REMOVED: public.features
--   CREATE POLICY "admin all features" ON public.features FOR ALL TO public
--     USING (true) WITH CHECK (true);
--
-- Old COALESCE conditions replaced below (all on table ... for all/select to authenticated):
--   listings.admin_manage_listings
--   orders.orders_admin_all
--   ingest_blocklist.admin_manage_ingest_blocklist
--   ingest_blocklist.admin_read_ingest_blocklist
--   ingest_logs.admin_read_ingest_logs
--   ingest_sources.admin_manage_ingest_sources
--   ingest_sources.admin_read_ingest_sources
--   old condition: coalesce(public.is_active_admin(), public.is_admin())
--   new condition: (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false))

-- ============================================================================
-- 1) Ensure every table has an admin policy before the open policies are dropped
-- ============================================================================

-- app_settings had no admin policy at all: create one with is_admin().
drop policy if exists "app_settings_admin_all" on public.app_settings;
create policy "app_settings_admin_all" on public.app_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Preflight check: stop before dropping anything if a replacement is missing.
do $$
declare
  v_missing text;
begin
  select string_agg(t, ', ') into v_missing
  from (
    select 'ads' as t
    where not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ads' and policyname = 'ads_admin_insert')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ads' and policyname = 'ads_admin_update')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ads' and policyname = 'ads_admin_delete')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ads' and policyname = 'ads_public_read_active')
    union all
    select 'offers'
    where not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'offers' and policyname = 'offers_admin_insert')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'offers' and policyname = 'offers_admin_update')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'offers' and policyname = 'offers_admin_delete')
       or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'offers' and policyname = 'offers_public_read_published')
    union all
    select 'app_settings'
    where not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'app_settings' and policyname = 'app_settings_admin_all')
    union all
    select 'features'
    where not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'features' and policyname = 'features_admin_all')
  ) s;

  if v_missing is not null then
    raise exception 'RLS fix aborted: missing replacement admin policy for table(s): %', v_missing;
  end if;
end $$;

-- Drop the open "true" policies for role public.
drop policy if exists "admin all ads" on public.ads;
drop policy if exists "admin all offers" on public.offers;
drop policy if exists "admin all app_settings" on public.app_settings;
drop policy if exists "admin all features" on public.features;

-- ============================================================================
-- 2) Replace COALESCE(is_active_admin(), is_admin()) policy conditions
-- ============================================================================

-- listings
drop policy if exists "admin_manage_listings" on public.listings;
create policy "admin_manage_listings" on public.listings
  for all to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false))
  with check (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

-- orders
drop policy if exists "orders_admin_all" on public.orders;
create policy "orders_admin_all" on public.orders
  for all to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false))
  with check (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

-- ingest_blocklist
drop policy if exists "admin_read_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_read_ingest_blocklist" on public.ingest_blocklist
  for select to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

drop policy if exists "admin_manage_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_manage_ingest_blocklist" on public.ingest_blocklist
  for all to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false))
  with check (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

-- ingest_logs
drop policy if exists "admin_read_ingest_logs" on public.ingest_logs;
create policy "admin_read_ingest_logs" on public.ingest_logs
  for select to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

-- ingest_sources
drop policy if exists "admin_read_ingest_sources" on public.ingest_sources;
create policy "admin_read_ingest_sources" on public.ingest_sources
  for select to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

drop policy if exists "admin_manage_ingest_sources" on public.ingest_sources;
create policy "admin_manage_ingest_sources" on public.ingest_sources
  for all to authenticated
  using (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false))
  with check (coalesce(public.is_active_admin(), false) or coalesce(public.is_admin(), false));

commit;
