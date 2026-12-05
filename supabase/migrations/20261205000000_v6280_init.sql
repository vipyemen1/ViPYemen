-- V6.28.0 Supabase schema (ViP Yemen)
-- Apply in Supabase SQL editor / migration pipeline.

create extension if not exists pgcrypto;

-- profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  phone text,
  role text not null default 'user' check (role in ('user','admin')),
  status text not null default 'active' check (status in ('active','blocked')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ads (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null default '',
  image_url text,
  link text,
  status text not null default 'draft' check (status in ('draft','active','scheduled','paused','archived')),
  priority int not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  platform_visible_days int,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  image_url text,
  video_url text,
  original_price numeric,
  offer_price numeric,
  discount_percent numeric,
  is_featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','scheduled','expired','archived')),
  starts_at timestamptz,
  ends_at timestamptz,
  platform_visible_days int,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null default '',
  category text not null default 'general',
  target_type text not null default 'all' check (target_type in ('all','user','group')),
  target_user_id uuid references auth.users(id),
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  service_key text,
  title text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new','reviewing','approved','rejected','completed','cancelled')),
  total_amount numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.publishing_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  entity_type text not null check (entity_type in ('ad','offer','notification','manual')),
  entity_id uuid,
  action text not null,
  channel text not null default 'app',
  status text not null default 'pending' check (status in ('pending','success','failed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists trg_ads_updated_at on public.ads;
create trigger trg_ads_updated_at before update on public.ads for each row execute function public.set_updated_at();
drop trigger if exists trg_offers_updated_at on public.offers;
create trigger trg_offers_updated_at before update on public.offers for each row execute function public.set_updated_at();
drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at before update on public.orders for each row execute function public.set_updated_at();
drop trigger if exists trg_app_config_updated_at on public.app_config;
create trigger trg_app_config_updated_at before update on public.app_config for each row execute function public.set_updated_at();

-- new auth user -> profile
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name',''), coalesce(new.raw_user_meta_data->>'role','user'))
  on conflict (id) do update set email = excluded.email;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- helper: is admin
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

-- RLS
alter table public.profiles enable row level security;
alter table public.ads enable row level security;
alter table public.offers enable row level security;
alter table public.notifications enable row level security;
alter table public.orders enable row level security;
alter table public.app_config enable row level security;
alter table public.publishing_logs enable row level security;

-- profiles
drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin" on public.profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles for update using (auth.uid() = id or public.is_admin()) with check (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles for insert with check (public.is_admin() or auth.uid() = id);

-- ads: public reads active only, admin full
drop policy if exists "ads_public_read_active" on public.ads;
create policy "ads_public_read_active" on public.ads for select using (
  status = 'active' and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
  or public.is_admin()
);
drop policy if exists "ads_admin_insert" on public.ads;
create policy "ads_admin_insert" on public.ads for insert with check (public.is_admin());
drop policy if exists "ads_admin_update" on public.ads;
create policy "ads_admin_update" on public.ads for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "ads_admin_delete" on public.ads;
create policy "ads_admin_delete" on public.ads for delete using (public.is_admin());

-- offers
drop policy if exists "offers_public_read_published" on public.offers;
create policy "offers_public_read_published" on public.offers for select using (
  status = 'published' and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
  or public.is_admin()
);
drop policy if exists "offers_admin_insert" on public.offers;
create policy "offers_admin_insert" on public.offers for insert with check (public.is_admin());
drop policy if exists "offers_admin_update" on public.offers;
create policy "offers_admin_update" on public.offers for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "offers_admin_delete" on public.offers;
create policy "offers_admin_delete" on public.offers for delete using (public.is_admin());

-- notifications
drop policy if exists "notifications_read" on public.notifications;
create policy "notifications_read" on public.notifications for select using (
  public.is_admin() or target_type = 'all' or target_user_id = auth.uid()
);
drop policy if exists "notifications_admin_insert" on public.notifications;
create policy "notifications_admin_insert" on public.notifications for insert with check (public.is_admin());
drop policy if exists "notifications_admin_update" on public.notifications;
create policy "notifications_admin_update" on public.notifications for update using (public.is_admin());
drop policy if exists "notifications_admin_delete" on public.notifications;
create policy "notifications_admin_delete" on public.notifications for delete using (public.is_admin());

-- orders
drop policy if exists "orders_read_own_or_admin" on public.orders;
create policy "orders_read_own_or_admin" on public.orders for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_insert_own" on public.orders;
create policy "orders_insert_own" on public.orders for insert with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_update_admin_or_own" on public.orders;
create policy "orders_update_admin_or_own" on public.orders for update using (user_id = auth.uid() or public.is_admin());

-- app_config (public read limited; admin write)
drop policy if exists "app_config_read_all" on public.app_config;
create policy "app_config_read_all" on public.app_config for select using (true);
drop policy if exists "app_config_admin_write" on public.app_config;
create policy "app_config_admin_write" on public.app_config for insert with check (public.is_admin());
drop policy if exists "app_config_admin_update" on public.app_config;
create policy "app_config_admin_update" on public.app_config for update using (public.is_admin());
drop policy if exists "app_config_admin_delete" on public.app_config;
create policy "app_config_admin_delete" on public.app_config for delete using (public.is_admin());

-- publishing_logs
drop policy if exists "publishing_logs_admin_read" on public.publishing_logs;
create policy "publishing_logs_admin_read" on public.publishing_logs for select using (public.is_admin());
drop policy if exists "publishing_logs_admin_insert" on public.publishing_logs;
create policy "publishing_logs_admin_insert" on public.publishing_logs for insert with check (public.is_admin());
drop policy if exists "publishing_logs_admin_update" on public.publishing_logs;
create policy "publishing_logs_admin_update" on public.publishing_logs for update using (public.is_admin());

-- Realtime publication
do $$ begin
  alter publication supabase_realtime add table public.ads;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.offers;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.app_config;
exception when duplicate_object then null; end $$;

-- Storage bucket for public media
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do nothing;
