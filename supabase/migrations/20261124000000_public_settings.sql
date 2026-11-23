-- ViP Yemen — إعدادات عامة بلا Convex (settings)
-- المصدر العام لروابط متاجر التطبيقات والقيم العامة. القراءة عامة،
-- والكتابة محصورة على service_role. كل الأوامر idempotent.
create table if not exists public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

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
