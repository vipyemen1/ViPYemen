-- ============================================================================
-- ViP Yemen — Dual-mode parity schema (PocketBase ⇄ Supabase)
--
-- Idempotent: run it any number of times from the Supabase SQL editor.
-- It only ADDS columns/tables/indexes; it never drops or rewrites data.
--
-- What it adds:
--   1. external_id on every mirrored table  → idempotent upserts from PocketBase
--   2. ratings table (mirrors the PocketBase collection)
--   3. sync_state table                     → cursors + last-pass telemetry
--   4. updated_at triggers                  → stable incremental sync cursor
--   5. service-role policies on new objects
-- ============================================================================

create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists "pgcrypto" with schema extensions;

-- ── 1. external_id on mirrored tables ───────────────────────────────────────
alter table if exists public.submissions    add column if not exists external_id text;
alter table if exists public.ads            add column if not exists external_id text;
alter table if exists public.offers         add column if not exists external_id text;
alter table if exists public.releases       add column if not exists external_id text;
alter table if exists public.notifications  add column if not exists external_id text;
alter table if exists public.ads            add column if not exists image_url text;
alter table if exists public.settings       add column if not exists external_id text;

create unique index if not exists uq_submissions_external_id on public.submissions(external_id)
  where external_id is not null;
create unique index if not exists uq_ads_external_id on public.ads(external_id)
  where external_id is not null;
create unique index if not exists uq_offers_external_id on public.offers(external_id)
  where external_id is not null;
create unique index if not exists uq_releases_external_id on public.releases(external_id)
  where external_id is not null;
create unique index if not exists uq_notifications_external_id on public.notifications(external_id)
  where external_id is not null;

-- Incremental pull cursors (worker reads `updated_at > cursor`).
create index if not exists idx_submissions_updated on public.submissions(updated_at);
create index if not exists idx_ads_created on public.ads(created_at);
create index if not exists idx_offers_created on public.offers(created_at);

-- ── 2. ratings ──────────────────────────────────────────────────────────────
create table if not exists public.ratings (
  id uuid primary key default extensions.uuid_generate_v4(),
  external_id text,
  target_type text not null default 'platform'
    check (target_type in ('submission', 'employer', 'platform')),
  target_id text,
  phone text,
  stars integer not null default 5 check (stars between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_ratings_external_id on public.ratings(external_id)
  where external_id is not null;
create index if not exists idx_ratings_target on public.ratings(target_type, target_id);
create index if not exists idx_ratings_updated on public.ratings(updated_at);

-- ── 3. sync_state ───────────────────────────────────────────────────────────
create table if not exists public.sync_state (
  name text primary key,
  value text,
  updated_at timestamptz not null default now()
);

-- ── 4. updated_at trigger ───────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  target record;
begin
  for target in
    select c.table_name
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.column_name = 'updated_at'
      and c.table_name in ('submissions', 'ads', 'offers', 'releases', 'notifications', 'ratings')
  loop
    execute format('drop trigger if exists trg_touch_%1$s on public.%1$I', target.table_name);
    execute format(
      'create trigger trg_touch_%1$s before update on public.%1$I
       for each row execute function public.touch_updated_at()',
      target.table_name
    );
  end loop;
end;
$$;

-- ── 5. RLS + service-role access for the new table ──────────────────────────
alter table public.ratings enable row level security;

drop policy if exists "Public can read ratings" on public.ratings;
create policy "Public can read ratings" on public.ratings
  for select using (true);

drop policy if exists "Service role full access ratings" on public.ratings;
create policy "Service role full access ratings" on public.ratings
  for all using (auth.role() = 'service_role');

grant select on public.ratings to anon, authenticated;
grant all on public.ratings to service_role;

revoke all on public.sync_state from anon, authenticated;
grant all on public.sync_state to service_role;

comment on table public.sync_state is
  'ViP Yemen dual-mode sync cursors and last-pass telemetry (service role only)';

comment on column public.submissions.external_id is
  'PocketBase record id — makes upserts idempotent across the local, Render and Supabase copies';

-- ── 6. settings — الإعدادات العامة بلا Convex ───────────────────────────────
-- المصدر الوحيد للروابط العامة (منها متاجر التطبيقات) عندما يعمل النظام على
-- Supabase فقط. القراءة عامة، والكتابة لخدمة الإدارة (service_role) فقط.
create table if not exists public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.settings add column if not exists external_id text;
create unique index if not exists uq_settings_external_id on public.settings(external_id) where external_id is not null;
create index if not exists settings_updated_idx on public.settings (updated_at desc);

alter table public.settings enable row level security;

drop policy if exists "Public can read settings" on public.settings;
create policy "Public can read settings" on public.settings
  for select using (true);

drop policy if exists "Service role full access settings" on public.settings;
create policy "Service role full access settings" on public.settings
  for all using (auth.role() = 'service_role');

grant select on public.settings to anon, authenticated;
grant all on public.settings to service_role;

create or replace function public.touch_settings_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists settings_touch_updated_at on public.settings;
create trigger settings_touch_updated_at
  before update on public.settings
  for each row execute function public.touch_settings_updated_at();

insert into public.settings (key, value)
values
  ('androidDownloadUrl', '"https://apkpure.com/vipyemen/com.vip.yemen/download"'::jsonb),
  ('iosDownloadUrl', '""'::jsonb),
  ('appStores', '[{"id":"apkpure","name":"APKPure","platform":"android","url":"https://apkpure.com/vipyemen/com.vip.yemen/download","primary":true}]'::jsonb)
on conflict (key) do nothing;

comment on table public.settings is
  'ViP Yemen public settings (Convex-free source for store links and brand values)';
