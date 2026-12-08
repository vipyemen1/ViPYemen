-- v6300 cleanup helper (single function block only; SQL Editor friendly)
create or replace function public.cleanup_listings_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare v_expired int:=0; v_deleted int:=0;
begin
  with u as (
    update public.listings set status='archived'
    where status='active' and expires_at is not null and expires_at <= now()
    returning 1
  ) select count(*) into v_expired from u;
  with d as (
    delete from public.listings
    where status in ('archived','expired') and coalesce(expires_at, created_at) < now() - interval '7 days'
    returning 1
  ) select count(*) into v_deleted from d;
  return jsonb_build_object('expired_archived', v_expired, 'deleted_old', v_deleted, 'ran_at', now());
end;
$fn$;

notify pgrst, 'reload schema';
