-- v6.36.4: admin app speed — indexes for search/sort + one bundled dashboard call.
-- Safe to run more than once (IF NOT EXISTS / CREATE OR REPLACE).

create extension if not exists pg_trgm;

-- listings: filters + newest-first pages + text search (title/city/phone/name).
create index if not exists idx_listings_origin_created_at on public.listings (origin, created_at desc);
create index if not exists idx_listings_origin_status_created_at on public.listings (origin, status, created_at desc);
create index if not exists idx_listings_status_category_created_at on public.listings (status, category, created_at desc);
create index if not exists idx_listings_origin_updated_at on public.listings (origin, updated_at desc);
create index if not exists idx_listings_published_at on public.listings (published_at desc);
create index if not exists idx_listings_title_trgm on public.listings using gin (title gin_trgm_ops);
create index if not exists idx_listings_city_trgm on public.listings using gin (city gin_trgm_ops);
create index if not exists idx_listings_contact_phone_trgm on public.listings using gin (contact_phone gin_trgm_ops);
create index if not exists idx_listings_contact_name_trgm on public.listings using gin (contact_name gin_trgm_ops);

-- followups (clients ledger).
create index if not exists idx_followups_updated_at on public.followups (updated_at desc);
create index if not exists idx_followups_status_updated_at on public.followups (status, updated_at desc);
create index if not exists idx_followups_full_name_trgm on public.followups using gin (full_name gin_trgm_ops);
create index if not exists idx_followups_phone_trgm on public.followups using gin (phone gin_trgm_ops);

-- notifications, ads, offers.
create index if not exists idx_notifications_created_at on public.notifications (created_at desc);
create index if not exists idx_notifications_status_created_at on public.notifications (status, created_at desc);
create index if not exists idx_ads_status_created_at on public.ads (status, created_at desc);
create index if not exists idx_ads_created_at on public.ads (created_at desc);
create index if not exists idx_offers_status_created_at on public.offers (status, created_at desc);
create index if not exists idx_offers_created_at on public.offers (created_at desc);

-- promotions tables.
create index if not exists idx_promotion_publishers_created_at on public.promotion_publishers (created_at desc);
create index if not exists idx_promotion_verifications_result_created_at on public.promotion_verifications (result, created_at desc);
create index if not exists idx_promotion_replies_created_at on public.promotion_replies (created_at desc);

-- logs + automation.
create index if not exists idx_publishing_logs_created_at on public.publishing_logs (created_at desc);
create index if not exists idx_automation_runs_type_started_at on public.automation_runs (run_type, started_at desc);
create index if not exists idx_ingest_logs_run_at on public.ingest_logs (run_at desc);
create index if not exists idx_admin_audit_logs_created_at on public.admin_audit_logs (created_at desc);

-- admin records screens: applications, operations, contracts.
create index if not exists idx_job_applications_status_created_at on public.job_applications (status, created_at desc);
create index if not exists idx_job_applications_created_at on public.job_applications (created_at desc);
create index if not exists idx_job_applications_name_trgm on public.job_applications using gin (name gin_trgm_ops);
create index if not exists idx_operations_status_created_at on public.operations (status, created_at desc);
create index if not exists idx_operations_created_at on public.operations (created_at desc);
create index if not exists idx_contracts_status_created_at on public.contracts (status, created_at desc);
create index if not exists idx_contracts_created_at on public.contracts (created_at desc);
create index if not exists idx_contracts_title_trgm on public.contracts using gin (title gin_trgm_ops);
create index if not exists idx_contracts_phone_trgm on public.contracts using gin (phone gin_trgm_ops);

-- One request for the dashboard instead of 6 large table downloads.
create or replace function public.admin_home_bundle()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and coalesce(status, 'active') in ('active', 'enabled')
  ) then
    raise exception 'forbidden';
  end if;

  with user_listings as (
    select category, status, created_at from public.listings where origin = 'user'
  ),
  by_status as (
    select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) as j
    from (select status, count(*)::int as n from user_listings group by status) t
  ),
  by_category as (
    select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) as j
    from (select category, count(*)::int as n from user_listings group by category) t
  ),
  recent as (
    select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) as j
    from (
      select id, title, category, status, created_at
      from public.listings where origin = 'user'
      order by created_at desc limit 10
    ) r
  ),
  logs as (
    select coalesce(jsonb_agg(l order by l.created_at desc), '[]'::jsonb) as j
    from (
      select id, action, entity_type, channel, status, created_at
      from public.publishing_logs
      order by created_at desc limit 20
    ) l
  )
  select jsonb_build_object(
    'listings_total', (select count(*)::int from public.listings where origin = 'user'),
    'listings_pending', (select count(*)::int from public.listings where origin = 'user' and status = 'pending_review'),
    'listings_archived', (select count(*)::int from public.listings where origin = 'user' and status = 'archived'),
    'by_status', (select j from by_status),
    'by_category', (select j from by_category),
    'users', (select count(*)::int from public.profiles),
    'users_new7', (select count(*)::int from public.profiles where created_at > now() - interval '7 days'),
    'ads', (select count(*)::int from public.ads),
    'ads_active', (select count(*)::int from public.ads where status = 'active'),
    'offers', (select count(*)::int from public.offers),
    'offers_published', (select count(*)::int from public.offers where status = 'published'),
    'orders', (select count(*)::int from public.orders),
    'orders_new', (select count(*)::int from public.orders where status = 'new'),
    'logs', (select j from logs),
    'recent', (select j from recent)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_home_bundle() from public, anon;
grant execute on function public.admin_home_bundle() to authenticated, service_role;

-- Aggregates for the control screen (rating average + match counts) without
-- downloading thousands of rows.
create or replace function public.admin_control_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and coalesce(status, 'active') in ('active', 'enabled')
  ) then
    raise exception 'forbidden';
  end if;

  select jsonb_build_object(
    'ratings_total', (select count(*)::int from public.employer_ratings),
    'ratings_avg', (select round(avg(rating)::numeric, 2) from public.employer_ratings),
    'matches_total', (select count(*)::int from public.match_suggestions),
    'matches_by_status', coalesce((
      select jsonb_object_agg(status, n) from (
        select coalesce(status, 'unknown') as status, count(*)::int as n
        from public.match_suggestions group by status
      ) t
    ), '{}'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.admin_control_stats() from public, anon;
grant execute on function public.admin_control_stats() to authenticated, service_role;

notify pgrst, 'reload schema';
