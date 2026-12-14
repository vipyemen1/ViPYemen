-- v6.30.3 GROUP A tables (web admin tabs with no table yet).
-- Apply through the migration pipeline (`supabase db push`); never SQL Editor alone.
-- All tables are admin-only (RLS via public.is_active_admin()).

create extension if not exists pgcrypto;

-- employer ratings (tab: employers / developer)
create table if not exists public.employer_ratings (
  id uuid primary key default gen_random_uuid(),
  employer_key text not null,
  employer_name text,
  rating int not null check (rating between 1 and 5),
  note text,
  rated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists employer_ratings_key_idx on public.employer_ratings(employer_key);
alter table public.employer_ratings enable row level security;
drop policy if exists "employer_ratings_admin_all" on public.employer_ratings;
create policy "employer_ratings_admin_all" on public.employer_ratings for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- match suggestions (tab: matching)
create table if not exists public.match_suggestions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete cascade,
  candidate_id uuid,
  kind text not null default 'job' check (kind in ('job','property','product')),
  score numeric not null default 0,
  status text not null default 'suggested' check (status in ('suggested','notified','accepted','rejected')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.match_suggestions enable row level security;
drop policy if exists "match_suggestions_admin_all" on public.match_suggestions;
create policy "match_suggestions_admin_all" on public.match_suggestions for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- payments (tab: payments)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text,
  payer_name text,
  phone text,
  amount numeric not null default 0,
  currency text not null default 'YER',
  method text not null default 'manual' check (method in ('manual','bank','wallet')),
  status text not null default 'pending' check (status in ('pending','reviewing','settled','rejected')),
  proof_url text,
  note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all" on public.payments for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- secure docs (metadata only; the value is encrypted at rest in the bucket)
create table if not exists public.secure_docs (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text,
  value_cipher text,
  file_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.secure_docs enable row level security;
drop policy if exists "secure_docs_admin_all" on public.secure_docs;
create policy "secure_docs_admin_all" on public.secure_docs for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- usage metrics snapshots
create table if not exists public.usage_metrics (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null default now(),
  listings int not null default 0,
  archived_listings int not null default 0,
  storage_files int not null default 0,
  details jsonb not null default '{}'::jsonb
);
alter table public.usage_metrics enable row level security;
drop policy if exists "usage_metrics_admin_all" on public.usage_metrics;
create policy "usage_metrics_admin_all" on public.usage_metrics for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- promotion replies (tab: promotions)
create table if not exists public.promotion_replies (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid,
  publisher_id uuid references public.promotion_publishers(id) on delete set null,
  channel text not null default 'whatsapp',
  message text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.promotion_replies enable row level security;
drop policy if exists "promotion_replies_admin_all" on public.promotion_replies;
create policy "promotion_replies_admin_all" on public.promotion_replies for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

-- finance table exists; make sure RLS is admin-only
alter table public.finance enable row level security;
drop policy if exists "finance_admin_all" on public.finance;
create policy "finance_admin_all" on public.finance for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());
