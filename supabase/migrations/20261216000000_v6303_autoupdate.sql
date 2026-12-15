-- v6.30.3: auto-update / remote-config / cleanup / features support tables.
-- Lowercase column names only. RLS admin-only for management, public read for remote_config.

create extension if not exists pgcrypto;

-- ============ remote_config ============
create table if not exists public.remote_config (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.remote_config enable row level security;
drop policy if exists "remote_config_read_all" on public.remote_config;
create policy "remote_config_read_all" on public.remote_config for select to anon, authenticated using (is_active = true);
drop policy if exists "remote_config_admin_all" on public.remote_config;
create policy "remote_config_admin_all" on public.remote_config for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());

insert into public.remote_config (key, value_json, is_active, description) values
  ('ads_sources', '{"enabled":true,"max_per_source":20}'::jsonb, true, 'Auto-ingest source settings'),
  ('telegram_publish', '{"enabled":true}'::jsonb, true, 'Telegram publishing on/off'),
  ('maintenance', '{"enabled":false,"message":""}'::jsonb, true, 'Maintenance mode'),
  ('feature_flags', '{"ota":true,"cleanup":true}'::jsonb, true, 'Feature flags')
on conflict (key) do nothing;

-- ============ cleanup_logs ============
create table if not exists public.cleanup_logs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  freed_bytes bigint not null default 0,
  files_removed int not null default 0,
  trigger text not null default 'manual',
  detail text
);
alter table public.cleanup_logs enable row level security;
drop policy if exists "cleanup_logs_admin_read" on public.cleanup_logs;
create policy "cleanup_logs_admin_read" on public.cleanup_logs for select to authenticated using (public.is_active_admin());
drop policy if exists "cleanup_logs_admin_write" on public.cleanup_logs;
create policy "cleanup_logs_admin_write" on public.cleanup_logs for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "cleanup_logs_insert_any" on public.cleanup_logs;
create policy "cleanup_logs_insert_any" on public.cleanup_logs for insert to anon, authenticated with check (true);

-- ============ features (lowercase columns) ============
create table if not exists public.features (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null default '',
  title text not null default '',
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.features enable row level security;
drop policy if exists "features_read_all" on public.features;
create policy "features_read_all" on public.features for select to anon, authenticated using (is_active = true);
drop policy if exists "features_admin_all" on public.features;
create policy "features_admin_all" on public.features for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin());

-- ============ login_attempts (rate limit) ============
create table if not exists public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  attempted_at timestamptz not null default now(),
  success boolean not null default false,
  ip text
);
create index if not exists login_attempts_email_idx on public.login_attempts(email, attempted_at desc);
alter table public.login_attempts enable row level security;
drop policy if exists "login_attempts_admin_read" on public.login_attempts;
create policy "login_attempts_admin_read" on public.login_attempts for select to authenticated using (public.is_active_admin());
drop policy if exists "login_attempts_insert_any" on public.login_attempts;
create policy "login_attempts_insert_any" on public.login_attempts for insert to anon, authenticated with check (true);
