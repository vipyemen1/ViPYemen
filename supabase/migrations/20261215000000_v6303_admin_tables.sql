-- v6.30.3: tables used by the web admin tabs that had no table yet.
-- Apply with `supabase db push` or the migration pipeline (not only SQL Editor).
-- Security: admin-only read/write for all admin tables; users read/insert own rows where marked.

create extension if not exists pgcrypto;

-- helper: current user is an active admin (role='admin' only; no features table)
create or replace function public.is_active_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;
revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;

-- ============ followups (already exists) : make sure RLS is admin-only ============
alter table public.followups enable row level security;
drop policy if exists "followups_admin_all" on public.followups;
create policy "followups_admin_all" on public.followups for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- ============ job_applications ============
create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete set null,
  job_title text not null default '',
  name text not null default '',
  phone text not null default '',
  email text,
  city text,
  cv_url text,
  cover_note text,
  status text not null default 'new' check (status in ('new','reviewing','shortlisted','interview','hired','rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.job_applications enable row level security;
drop policy if exists "job_applications_admin_all" on public.job_applications;
create policy "job_applications_admin_all" on public.job_applications for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "job_applications_insert_any" on public.job_applications;
create policy "job_applications_insert_any" on public.job_applications for insert to anon, authenticated
  with check (status = 'new');

-- ============ operations ============
create table if not exists public.operations (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'general',
  city text,
  phone text,
  amount numeric not null default 0,
  currency text not null default 'YER',
  status text not null default 'pending' check (status in ('pending','in_progress','completed','cancelled')),
  notes text,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists operations_status_idx on public.operations(status, created_at desc);
alter table public.operations enable row level security;
drop policy if exists "operations_admin_all" on public.operations;
create policy "operations_admin_all" on public.operations for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- ============ support requests (customer requests) ============
create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  description text not null default '',
  category text not null default 'general',
  status text not null default 'pending' check (status in ('pending','contacted','linked','closed','rejected')),
  contact_name text,
  phone text,
  email text,
  city text,
  notes jsonb not null default '[]'::jsonb,
  admin_note text,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists requests_status_idx on public.requests(status, created_at desc);
alter table public.requests enable row level security;
drop policy if exists "requests_admin_all" on public.requests;
create policy "requests_admin_all" on public.requests for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "requests_user_select_own" on public.requests;
create policy "requests_user_select_own" on public.requests for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "requests_insert_any" on public.requests;
create policy "requests_insert_any" on public.requests for insert to anon, authenticated
  with check (status = 'pending');

-- ============ contact messages (used by promotions tab) ============
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  phone text,
  email text,
  subject text,
  message text not null default '',
  status text not null default 'new' check (status in ('new','read','replied','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
drop policy if exists "contact_messages_admin_all" on public.contact_messages;
create policy "contact_messages_admin_all" on public.contact_messages for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "contact_messages_insert_any" on public.contact_messages;
create policy "contact_messages_insert_any" on public.contact_messages for insert to anon, authenticated
  with check (status = 'new');

-- ============ contracts (electronic contracts) ============
create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  phone text not null default '',
  party_a text,
  party_b text,
  national_id text,
  amount numeric not null default 0,
  currency text not null default 'YER',
  status text not null default 'draft' check (status in ('draft','signed','paid','void')),
  body text,
  voice_url text,
  notes text,
  signed_at timestamptz,
  paid_at timestamptz,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists contracts_status_idx on public.contracts(status, created_at desc);
alter table public.contracts enable row level security;
drop policy if exists "contracts_admin_all" on public.contracts;
create policy "contracts_admin_all" on public.contracts for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- ============ promotions (publishers + verification records) ============
create table if not exists public.promotion_publishers (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  activity text not null default 'offers',
  phones text[] not null default '{}',
  email text,
  address text,
  location text,
  verified_at timestamptz,
  last_contact_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.promotion_publishers enable row level security;
drop policy if exists "promotion_publishers_admin_all" on public.promotion_publishers;
create policy "promotion_publishers_admin_all" on public.promotion_publishers for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

create table if not exists public.promotion_verifications (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid,
  publisher_id uuid references public.promotion_publishers(id) on delete set null,
  kind text not null default 'offer' check (kind in ('offer','ad')),
  result text not null default 'pending' check (result in ('pending','confirmed','rejected','no_answer')),
  forwarded_at timestamptz,
  replied_at timestamptz,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.promotion_verifications enable row level security;
drop policy if exists "promotion_verifications_admin_all" on public.promotion_verifications;
create policy "promotion_verifications_admin_all" on public.promotion_verifications for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- ============ email campaigns ============
create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '',
  body text not null default '',
  target text not null default 'all',
  status text not null default 'draft' check (status in ('draft','scheduled','sending','paused','stopped','sent')),
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  sent_count int not null default 0,
  failed_count int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_campaigns enable row level security;
drop policy if exists "email_campaigns_admin_all" on public.email_campaigns;
create policy "email_campaigns_admin_all" on public.email_campaigns for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

create table if not exists public.email_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text,
  status text not null default 'subscribed' check (status in ('subscribed','unsubscribed','bounced')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.email_subscribers enable row level security;
drop policy if exists "email_subscribers_admin_all" on public.email_subscribers;
create policy "email_subscribers_admin_all" on public.email_subscribers for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "email_subscribers_insert_any" on public.email_subscribers;
create policy "email_subscribers_insert_any" on public.email_subscribers for insert to anon, authenticated
  with check (status = 'subscribed');

-- ============ notifications : admin write, everyone reads ============
alter table public.notifications enable row level security;
drop policy if exists "notifications_admin_all" on public.notifications;
create policy "notifications_admin_all" on public.notifications for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
drop policy if exists "notifications_read_all" on public.notifications;
create policy "notifications_read_all" on public.notifications for select to anon, authenticated
  using (true);
