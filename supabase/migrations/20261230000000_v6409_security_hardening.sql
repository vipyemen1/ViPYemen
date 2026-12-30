-- v6.40.9: urgent security hardening (apply BEFORE 20261231000000_v6410).
-- 1) system_health() and publish_health() are restricted to active admins and
--    trusted server roles (service_role, postgres/pg_cron). The original
--    function body is kept under *_raw; a small security-definer wrapper does
--    the check and then calls it. Re-running this file is safe.
-- 2) cleanup_ads_offers_lifecycle() execute is revoked from PUBLIC/anon/
--    authenticated and kept for service_role only (it is already called only
--    by service_role scripts and by other security-definer functions).
-- Idempotent: safe to run more than once.

-- ============================================================================
-- 1) system_health() -> admin-only wrapper
-- ============================================================================
do $$
begin
  if to_regprocedure('public.system_health_raw()') is null then
    alter function public.system_health() rename to system_health_raw;
  end if;
end $$;

revoke all on function public.system_health_raw() from public, anon, authenticated;

create or replace function public.system_health()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin')
     and not coalesce(public.is_active_admin(), false) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return public.system_health_raw();
end;
$$;

revoke all on function public.system_health() from public, anon;
grant execute on function public.system_health() to authenticated, service_role;

-- ============================================================================
-- 2) publish_health() -> admin-only wrapper
-- ============================================================================
do $$
begin
  if to_regprocedure('public.publish_health_raw()') is null then
    alter function public.publish_health() rename to publish_health_raw;
  end if;
end $$;

revoke all on function public.publish_health_raw() from public, anon, authenticated;

create or replace function public.publish_health()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin')
     and not coalesce(public.is_active_admin(), false) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return public.publish_health_raw();
end;
$$;

revoke all on function public.publish_health() from public, anon;
grant execute on function public.publish_health() to authenticated, service_role;

-- ============================================================================
-- 3) cleanup_ads_offers_lifecycle() -> service_role only
-- ============================================================================
revoke all on function public.cleanup_ads_offers_lifecycle() from public, anon, authenticated;
grant execute on function public.cleanup_ads_offers_lifecycle() to service_role;

notify pgrst, 'reload schema';
