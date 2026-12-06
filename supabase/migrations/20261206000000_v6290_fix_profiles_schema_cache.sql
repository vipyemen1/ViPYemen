-- V6.29.0 hotfix: ensure profiles exists + reload PostgREST schema cache (fixes PGRST205)
-- Safe to run multiple times.

create extension if not exists pgcrypto;

-- helper function (idempotent)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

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

-- compatibility column (some checks/queries may reference is_active)
alter table public.profiles add column if not exists is_active boolean;
update public.profiles set is_active = (status = 'active') where is_active is null;
alter table public.profiles alter column is_active set default true;

-- ensure RLS/policies exist (idempotent)
alter table public.profiles enable row level security;
drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin" on public.profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles for update using (auth.uid() = id or public.is_admin()) with check (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles for insert with check (public.is_admin() or auth.uid() = id);

-- grants
grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;

-- force PostgREST to reload schema cache (fixes: Could not find the table 'public.profiles' in the schema cache)
notify pgrst, 'reload schema';
