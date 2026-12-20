-- v6.30.9 (follow-up): consolidated periodic cleanup to protect the free plan.
-- Combines ingest_logs (30 days), expired public_cache generations,
-- event_warehouse (configurable, default 180 days) and archived ads/offers
-- (7 days) plus the listing lifecycle. Idempotent.
-- Apply after 20261221000000_v6309_ingest_pipeline.sql.

create or replace function public.cleanup_platform_lifecycle(p_warehouse_days int default 180)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ingest_logs int := 0;
  v_cache int := 0;
  v_warehouse int := 0;
  v_listings jsonb := '{}'::jsonb;
  v_ads_offers jsonb := '{}'::jsonb;
  v_cutoff_ms double precision;
  v_days int;
begin
  v_days := least(greatest(coalesce(p_warehouse_days, 180), 30), 730);

  -- 1) ingest_logs older than 30 days
  with d as (
    delete from public.ingest_logs
    where run_at < now() - interval '30 days'
    returning 1
  ) select count(*) into v_ingest_logs from d;

  -- 2) public_cache: drop every generation except the newest for each kind
  with ranked as (
    select cache_key, generation,
      max(generation) over (partition by kind) as max_gen
    from public.public_cache
  ),
  d as (
    delete from public.public_cache c
    using ranked r
    where c.cache_key = r.cache_key and r.generation < r.max_gen
    returning 1
  ) select count(*) into v_cache from d;

  -- 3) event_warehouse older than v_days
  v_cutoff_ms := (extract(epoch from now()) - v_days * 86400.0) * 1000.0;
  with d as (
    delete from public.event_warehouse
    where created_at < v_cutoff_ms
    returning 1
  ) select count(*) into v_warehouse from d;

  -- 4) listing lifecycle (expire -> archive -> delete)
  begin
    v_listings := public.cleanup_listings_lifecycle();
  exception when others then
    v_listings := jsonb_build_object('error', sqlerrm);
  end;

  -- 5) ads / offers lifecycle (archived after 7 days)
  begin
    v_ads_offers := public.cleanup_ads_offers_lifecycle();
  exception when others then
    v_ads_offers := jsonb_build_object('error', sqlerrm);
  end;

  return jsonb_build_object(
    'ingest_logs_deleted', v_ingest_logs,
    'public_cache_pruned', v_cache,
    'event_warehouse_pruned', v_warehouse,
    'warehouse_retention_days', v_days,
    'listings', v_listings,
    'ads_offers', v_ads_offers,
    'ran_at', now()
  );
end;
$$;

revoke all on function public.cleanup_platform_lifecycle(int) from anon, authenticated;
grant execute on function public.cleanup_platform_lifecycle(int) to service_role;
