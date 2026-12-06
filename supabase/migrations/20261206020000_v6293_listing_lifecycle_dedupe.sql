-- V6.29.3: listing lifecycle + dedupe + auto-cleanup helpers
-- Safe/idempotent. Protects free plan by using indexed columns and small batches.

alter table public.ads add column if not exists source_key text;
alter table public.ads add column if not exists external_id text;
alter table public.ads add column if not exists dedupe_key text;
alter table public.ads add column if not exists sold_at timestamptz;
alter table public.ads add column if not exists archived_at timestamptz;
alter table public.ads add column if not exists expires_at timestamptz;
alter table public.ads add column if not exists last_seen_at timestamptz;

alter table public.offers add column if not exists source_key text;
alter table public.offers add column if not exists external_id text;
alter table public.offers add column if not exists dedupe_key text;
alter table public.offers add column if not exists sold_at timestamptz;
alter table public.offers add column if not exists archived_at timestamptz;
alter table public.offers add column if not exists expires_at timestamptz;
alter table public.offers add column if not exists last_seen_at timestamptz;

create unique index if not exists ads_dedupe_key_uidx on public.ads(dedupe_key) where dedupe_key is not null;
create unique index if not exists offers_dedupe_key_uidx on public.offers(dedupe_key) where dedupe_key is not null;
create index if not exists ads_status_expires_idx on public.ads(status, expires_at);
create index if not exists offers_status_expires_idx on public.offers(status, expires_at);

-- Lifecycle function: expire/sold/archive old items, then delete archived older than 7 days.
create or replace function public.cleanup_ads_offers_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired_ads int := 0;
  v_expired_offers int := 0;
  v_archived_ads int := 0;
  v_archived_offers int := 0;
  v_deleted_ads int := 0;
  v_deleted_offers int := 0;
begin
  -- 1) mark expired
  with u as (
    update public.ads
    set status='expired', archived_at = coalesce(archived_at, now()), updated_at=now()
    where status in ('active','scheduled') and ends_at is not null and ends_at < now()
    returning 1
  ) select count(*) into v_expired_ads from u;

  with u as (
    update public.offers
    set status='expired', archived_at = coalesce(archived_at, now()), updated_at=now()
    where status in ('published','scheduled') and ends_at is not null and ends_at < now()
    returning 1
  ) select count(*) into v_expired_offers from u;

  -- 2) sold items: keep visible briefly then archive (sold_at + 2 days grace)
  with u as (
    update public.ads
    set status='archived', archived_at = coalesce(archived_at, now()), updated_at=now()
    where status <> 'archived' and sold_at is not null and sold_at < now() - interval '2 days'
    returning 1
  ) select count(*) into v_archived_ads from u;

  with u as (
    update public.offers
    set status='archived', archived_at = coalesce(archived_at, now()), updated_at=now()
    where status <> 'archived' and sold_at is not null and sold_at < now() - interval '2 days'
    returning 1
  ) select count(*) into v_archived_offers from u;

  -- 3) delete archived/expired older than 7 days (from frontends; data remains in Telegram/archive logs outside DB)
  with d as (
    delete from public.ads
    where status in ('archived','expired') and coalesce(archived_at, updated_at, created_at) < now() - interval '7 days'
    returning 1
  ) select count(*) into v_deleted_ads from d;

  with d as (
    delete from public.offers
    where status in ('archived','expired') and coalesce(archived_at, updated_at, created_at) < now() - interval '7 days'
    returning 1
  ) select count(*) into v_deleted_offers from d;

  return jsonb_build_object(
    'expired_ads', v_expired_ads,
    'expired_offers', v_expired_offers,
    'archived_sold_ads', v_archived_ads,
    'archived_sold_offers', v_archived_offers,
    'deleted_ads', v_deleted_ads,
    'deleted_offers', v_deleted_offers,
    'ran_at', now()
  );
end;
$$;

notify pgrst, 'reload schema';
