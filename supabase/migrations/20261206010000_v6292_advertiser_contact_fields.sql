-- V6.29.2: advertiser/merchant contact fields for ads & offers (admin-only visibility by policy)
alter table public.ads add column if not exists advertiser_name text;
alter table public.ads add column if not exists advertiser_phone text;
alter table public.ads add column if not exists advertiser_whatsapp text;
alter table public.ads add column if not exists advertiser_email text;
alter table public.ads add column if not exists advertiser_address text;
alter table public.ads add column if not exists advertiser_url text;
alter table public.ads add column if not exists advertiser_notes text;

alter table public.offers add column if not exists advertiser_name text;
alter table public.offers add column if not exists advertiser_phone text;
alter table public.offers add column if not exists advertiser_whatsapp text;
alter table public.offers add column if not exists advertiser_email text;
alter table public.offers add column if not exists advertiser_address text;
alter table public.offers add column if not exists advertiser_url text;
alter table public.offers add column if not exists advertiser_notes text;

notify pgrst, 'reload schema';
