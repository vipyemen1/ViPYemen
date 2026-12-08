-- v6300_auto_ingest.sql
-- Auto-ingest (Supabase-only, free-plan safe). Does NOT modify 6280/6290/6292/6293.
create extension if not exists pgcrypto;

-- 1) sources allowlist
create table if not exists public.ingest_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null unique,
  category text not null check (category in ('jobs','e_marketing','real_estate')),
  type text not null check (type in ('rss','sitemap','api')),
  is_active boolean not null default true,
  last_run_at timestamptz,
  last_status text,
  fail_count int not null default 0,
  created_at timestamptz not null default now()
);

-- 2) listings (create if missing; else extend)
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.ingest_sources(id) on delete set null,
  source_url text unique,
  source_name text,
  dedupe_key text unique,
  origin text not null default 'auto_ingest',
  status text not null default 'active' check (status in ('active','expired','sold','archived','blocked','pending_review')),
  category text not null check (category in ('jobs','e_marketing','real_estate')),
  title text not null,
  description text,
  price numeric,
  currency text default 'YER',
  city text,
  image_url text,
  contact_name text,
  contact_phone text,
  contact_whatsapp text,
  expires_at timestamptz,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.listings add column if not exists source_id uuid references public.ingest_sources(id) on delete set null;
alter table public.listings add column if not exists source_url text;
alter table public.listings add column if not exists source_name text;
alter table public.listings add column if not exists dedupe_key text;
alter table public.listings add column if not exists origin text default 'auto_ingest';
alter table public.listings add column if not exists status text default 'active';
alter table public.listings add column if not exists category text;
alter table public.listings add column if not exists title text;
alter table public.listings add column if not exists description text;
alter table public.listings add column if not exists price numeric;
alter table public.listings add column if not exists currency text default 'YER';
alter table public.listings add column if not exists city text;
alter table public.listings add column if not exists image_url text;
alter table public.listings add column if not exists contact_name text;
alter table public.listings add column if not exists contact_phone text;
alter table public.listings add column if not exists contact_whatsapp text;
alter table public.listings add column if not exists expires_at timestamptz;
alter table public.listings add column if not exists published_at timestamptz default now();
alter table public.listings add column if not exists created_at timestamptz default now();

-- constraints/indexes (safe)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_source_url_key') then
    alter table public.listings add constraint listings_source_url_key unique (source_url);
  end if;
exception when others then null; end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_dedupe_key_key') then
    alter table public.listings add constraint listings_dedupe_key_key unique (dedupe_key);
  end if;
exception when others then null; end $$;

create index if not exists listings_category_status_published_idx on public.listings(category, status, published_at desc);
create index if not exists listings_expires_at_idx on public.listings(expires_at);

-- 3) logs
create table if not exists public.ingest_logs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.ingest_sources(id) on delete set null,
  run_at timestamptz not null default now(),
  fetched int not null default 0,
  inserted int not null default 0,
  skipped_duplicate int not null default 0,
  blocked int not null default 0,
  error text
);

-- 4) blocklist
create table if not exists public.ingest_blocklist (
  keyword text primary key,
  reason text
);

insert into public.ingest_blocklist(keyword, reason) values
('قرض','مالي محظور'),
('ربا','مالي محظور'),
('بيتكوين','عملات رقمية محظورة'),
('كريبتو','عملات رقمية محظورة'),
('قمار','مقامرة محظورة'),
('رهان','مقامرة محظورة'),
('سلاح','سلاح محظور'),
('مسدس','سلاح محظور'),
('فياجرا','دواء/محتوى محظور'),
('ادفع رسوم','احتيال محتمل'),
('حوّل لي','احتيال محتمل'),
('اربح مجاناً','مضلل/محظور')
on conflict (keyword) do nothing;

-- allowlist seed (only approved sources)
insert into public.ingest_sources(name,url,category,type,is_active) values
('Yemen HR','https://yemenhr.com/','jobs','sitemap',true),
('YemenHRPortal','http://yemenhrportal.com','jobs','sitemap',false),
('منصة فرص','https://www.cpfyemen.com','jobs','sitemap',false),
('باب اليمن','https://al-yemen.com/','jobs','sitemap',true),
('حراج اليمن','https://hrajye.com','e_marketing','sitemap',false),
('الحراج اليمني','https://alharajyemen.com','e_marketing','sitemap',false),
('السوق المفتوح اليمن','https://ye.opensooq.com','e_marketing','sitemap',false),
('سكنك','https://sakank.com/','real_estate','sitemap',true),
('العقارية.كوم','https://ye.alaqarya.com/ar/offers','real_estate','sitemap',false),
('عقار اليمن','https://aqaralyemen.com','real_estate','sitemap',false),
('صنعاء اونلاين','http://www.sanaaonline.net','real_estate','sitemap',false),
('ماز العقارية','https://mazyemen.com/','real_estate','sitemap',false)
on conflict (url) do nothing;

-- RLS
alter table public.ingest_sources enable row level security;
alter table public.ingest_logs enable row level security;
alter table public.ingest_blocklist enable row level security;
alter table public.listings enable row level security;

-- public can read only active listings
drop policy if exists "public_read_active_listings" on public.listings;
create policy "public_read_active_listings" on public.listings for select using (status='active' and (expires_at is null or expires_at > now()));

-- admin read ingest tables
drop policy if exists "admin_read_ingest_sources" on public.ingest_sources;
create policy "admin_read_ingest_sources" on public.ingest_sources for select using (public.is_admin());
drop policy if exists "admin_manage_ingest_sources" on public.ingest_sources;
create policy "admin_manage_ingest_sources" on public.ingest_sources for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin_read_ingest_logs" on public.ingest_logs;
create policy "admin_read_ingest_logs" on public.ingest_logs for select using (public.is_admin());
drop policy if exists "admin_manage_ingest_logs" on public.ingest_logs;
create policy "admin_manage_ingest_logs" on public.ingest_logs for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin_read_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_read_ingest_blocklist" on public.ingest_blocklist for select using (public.is_admin());
drop policy if exists "admin_manage_ingest_blocklist" on public.ingest_blocklist;
create policy "admin_manage_ingest_blocklist" on public.ingest_blocklist for all using (public.is_admin()) with check (public.is_admin());

-- listings admin management (manual review)
drop policy if exists "admin_manage_listings" on public.listings;
create policy "admin_manage_listings" on public.listings for all using (public.is_admin()) with check (public.is_admin());

-- no public write policies for ingest tables/listings (service_role bypasses RLS)

-- lifecycle helper for listings
create or replace function public.cleanup_listings_lifecycle()
returns jsonb language plpgsql security definer set search_path = public as $$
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
end; $$;

notify pgrst, 'reload schema';
