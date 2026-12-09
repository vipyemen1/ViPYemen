-- v6301: unify user submissions and public listings in one Supabase source of truth.
-- This migration is additive; historical migrations are not modified.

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

alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_lifecycle_v6301_check
  check (status in ('active','pending_review','expired','sold','hired','vacant','archived','blocked'));

create index if not exists listings_origin_status_created_idx
  on public.listings(origin, status, created_at desc);

drop trigger if exists trg_listings_updated_at on public.listings;
create trigger trg_listings_updated_at before update on public.listings
  for each row execute function public.set_updated_at();

-- Public users can submit a listing for review only; they cannot publish or alter existing rows.
drop policy if exists "public_submit_listing_for_review" on public.listings;
create policy "public_submit_listing_for_review" on public.listings
  for insert to anon, authenticated
  with check (
    origin = 'user'
    and status = 'pending_review'
    and category in ('jobs','real_estate','e_marketing')
  );

-- Extend the existing administrator policy to include the new lifecycle statuses.
drop policy if exists "admin_manage_listings" on public.listings;
create policy "admin_manage_listings" on public.listings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

notify pgrst, 'reload schema';
