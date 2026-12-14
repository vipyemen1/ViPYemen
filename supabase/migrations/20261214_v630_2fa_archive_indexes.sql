-- v6.30.0 — Admin 2FA, audit logs, login rate limiting, stale listing archive, indexes.
-- Additive and idempotent. Historical migrations are never modified.
-- Profiles contract: id uuid, email text, role text in ('user','admin'). No is_admin column.
-- is_admin() = role = 'admin' and status = 'active'.

create extension if not exists pgcrypto;
-- pg_cron is not created here: enable it once from Dashboard -> Database -> Extensions.
-- Section 4 schedules the archive job only when the extension already exists.

-- ---------------------------------------------------------------------------
-- 1) Admin tables
-- ---------------------------------------------------------------------------

create table if not exists public.admin_2fa (
  user_id uuid primary key references auth.users(id) on delete cascade,
  secret text not null,
  enabled boolean not null default false,
  confirmed_at timestamptz,
  last_verified_at timestamptz,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigserial primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_login_attempts (
  id bigserial primary key,
  email text,
  action text not null default 'login',
  success boolean not null default false,
  created_at timestamptz not null default now()
);

drop trigger if exists trg_admin_2fa_updated_at on public.admin_2fa;
create trigger trg_admin_2fa_updated_at before update on public.admin_2fa
  for each row execute function public.set_updated_at();

alter table public.admin_2fa enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.admin_login_attempts enable row level security;

-- Admin-only reads. All writes go through the security-definer functions below.
drop policy if exists "admin_2fa_read_own" on public.admin_2fa;
create policy "admin_2fa_read_own" on public.admin_2fa
  for select to authenticated using (user_id = auth.uid() and public.is_admin());

drop policy if exists "admin_audit_logs_admin_read" on public.admin_audit_logs;
create policy "admin_audit_logs_admin_read" on public.admin_audit_logs
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_login_attempts_admin_read" on public.admin_login_attempts;
create policy "admin_login_attempts_admin_read" on public.admin_login_attempts
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2) TOTP helpers (RFC 6238, SHA-1, 6 digits, 30 s, base32 secret)
-- ---------------------------------------------------------------------------

create or replace function public.admin_2fa_b32_decode(p_secret text)
returns bytea
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_b32 text;
  v_bits text := '';
  v_idx int;
  v_byte int;
  v_out bytea := '\x'::bytea;
  i int;
  k int;
begin
  v_b32 := rtrim(replace(upper(coalesce(p_secret, '')), ' ', ''), '=');
  if v_b32 = '' then
    return null;
  end if;
  for i in 1..length(v_b32) loop
    v_idx := position(substr(v_b32, i, 1) in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567') - 1;
    if v_idx < 0 then
      raise exception 'invalid base32 secret';
    end if;
    v_bits := v_bits || lpad(v_idx::bit(5)::text, 5, '0');
  end loop;
  for i in 0..((length(v_bits) / 8) - 1) loop
    v_byte := 0;
    for k in 1..8 loop
      v_byte := v_byte * 2 + substr(v_bits, i * 8 + k, 1)::int;
    end loop;
    v_out := v_out || decode(lpad(to_hex(v_byte), 2, '0'), 'hex');
  end loop;
  return v_out;
end;
$fn$;

create or replace function public.admin_2fa_b32_encode(p_raw bytea)
returns text
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_bits text := '';
  v_secret text := '';
  v_idx int;
  i int;
  k int;
begin
  if p_raw is null or length(p_raw) = 0 then
    return null;
  end if;
  for i in 0..(length(p_raw) - 1) loop
    v_bits := v_bits || lpad(get_byte(p_raw, i)::bit(8)::text, 8, '0');
  end loop;
  while length(v_bits) % 5 <> 0 loop
    v_bits := v_bits || '0';
  end loop;
  for i in 0..((length(v_bits) / 5) - 1) loop
    v_idx := 0;
    for k in 1..5 loop
      v_idx := v_idx * 2 + substr(v_bits, i * 5 + k, 1)::int;
    end loop;
    v_secret := v_secret || substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', v_idx + 1, 1);
  end loop;
  return v_secret;
end;
$fn$;

create or replace function public.admin_totp_verify(p_secret text, p_code text, p_window int default 1)
returns boolean
language plpgsql
stable
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_key bytea;
  v_counter bigint;
  v_msg bytea;
  v_hash bytea;
  v_offset int;
  v_bin bigint;
  v_otp text;
  v_window int;
  v_lo int;
  v_hi int;
begin
  if p_secret is null or p_code is null or p_code !~ '^[0-9]{6}$' then
    return false;
  end if;
  v_key := public.admin_2fa_b32_decode(p_secret);
  if v_key is null or length(v_key) = 0 then
    return false;
  end if;
  v_hi := coalesce(p_window, 1);
  v_lo := 0 - v_hi;
  for v_window in v_lo..v_hi loop
    v_counter := floor(extract(epoch from now()) / 30)::bigint + v_window;
    v_msg := decode(lpad(to_hex(v_counter), 16, '0'), 'hex');
    v_hash := hmac(v_msg, v_key, 'sha1');
    v_offset := get_byte(v_hash, 19) & 15;
    v_bin := ((get_byte(v_hash, v_offset) & 127)::bigint << 24)
           | (get_byte(v_hash, v_offset + 1)::bigint << 16)
           | (get_byte(v_hash, v_offset + 2)::bigint << 8)
           | (get_byte(v_hash, v_offset + 3)::bigint);
    v_otp := lpad((v_bin % 1000000)::text, 6, '0');
    if v_otp = p_code then
      return true;
    end if;
  end loop;
  return false;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3) Admin 2FA API
-- ---------------------------------------------------------------------------

create or replace function public.admin_audit(p_action text, p_entity_type text default null,
                                              p_entity_id text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
begin
  insert into public.admin_audit_logs(actor_id, actor_email, action, entity_type, entity_id, details)
  values (auth.uid(), auth.jwt() ->> 'email', p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$fn$;

create or replace function public.admin_2fa_status()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_row public.admin_2fa;
  v_is_admin boolean;
begin
  v_is_admin := public.is_admin();
  if not v_is_admin then
    return jsonb_build_object('authorized', false, 'enabled', false, 'locked', false);
  end if;
  select * into v_row from public.admin_2fa where user_id = auth.uid();
  return jsonb_build_object(
    'authorized', true,
    'enabled', coalesce(v_row.enabled, false),
    'locked', coalesce(v_row.locked_until > now(), false),
    'locked_until', v_row.locked_until,
    'required', true
  );
end;
$fn$;

create or replace function public.admin_2fa_setup()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_secret text;
  v_email text;
  v_existing public.admin_2fa;
  v_label text;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;

  select * into v_existing from public.admin_2fa where user_id = auth.uid();
  if coalesce(v_existing.enabled, false) then
    raise exception 'TWO_FA_ALREADY_ENABLED' using errcode = 'P0001';
  end if;

  v_secret := public.admin_2fa_b32_encode(gen_random_bytes(20));
  v_email := coalesce(auth.jwt() ->> 'email', '');
  v_label := 'ViP Yemen Admin:' || v_email;

  insert into public.admin_2fa(user_id, secret, enabled, confirmed_at, failed_attempts, locked_until)
  values (auth.uid(), v_secret, false, null, 0, null)
  on conflict (user_id) do update
    set secret = excluded.secret,
        enabled = false,
        confirmed_at = null,
        failed_attempts = 0,
        locked_until = null;

  perform public.admin_audit('admin.2fa.setup', 'admin_2fa', auth.uid()::text);

  return jsonb_build_object(
    'secret', v_secret,
    'otpauth_url', 'otpauth://totp/' || replace(v_label, ' ', '%20')
      || '?secret=' || v_secret
      || '&issuer=' || replace('ViP Yemen Admin', ' ', '%20')
      || '&algorithm=SHA1&digits=6&period=30'
  );
end;
$fn$;

create or replace function public.admin_2fa_enable(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_row public.admin_2fa;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_row from public.admin_2fa where user_id = auth.uid();
  if v_row.user_id is null then
    raise exception 'TWO_FA_SETUP_REQUIRED' using errcode = 'P0001';
  end if;
  if coalesce(v_row.locked_until > now(), false) then
    return jsonb_build_object('enabled', false, 'reason', 'LOCKED', 'locked_until', v_row.locked_until);
  end if;
  if not public.admin_totp_verify(v_row.secret, p_code, 1) then
    update public.admin_2fa
      set failed_attempts = failed_attempts + 1,
          locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
      where user_id = auth.uid();
    insert into public.admin_login_attempts(email, action, success) values (auth.jwt() ->> 'email', '2fa_enable', false);
    perform public.admin_audit('admin.2fa.enable.failed', 'admin_2fa', auth.uid()::text);
    return jsonb_build_object('enabled', false, 'reason', 'INVALID_CODE');
  end if;

  update public.admin_2fa
    set enabled = true,
        confirmed_at = now(),
        last_verified_at = now(),
        failed_attempts = 0,
        locked_until = null
    where user_id = auth.uid();
  insert into public.admin_login_attempts(email, action, success) values (auth.jwt() ->> 'email', '2fa_enable', true);
  perform public.admin_audit('admin.2fa.enabled', 'admin_2fa', auth.uid()::text);
  return jsonb_build_object('enabled', true);
end;
$fn$;

create or replace function public.admin_2fa_verify(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_row public.admin_2fa;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_row from public.admin_2fa where user_id = auth.uid();
  if v_row.user_id is null or not v_row.enabled then
    return jsonb_build_object('ok', false, 'reason', 'NOT_ENABLED');
  end if;
  if coalesce(v_row.locked_until > now(), false) then
    return jsonb_build_object('ok', false, 'reason', 'LOCKED', 'locked_until', v_row.locked_until);
  end if;
  if not public.admin_totp_verify(v_row.secret, p_code, 1) then
    update public.admin_2fa
      set failed_attempts = failed_attempts + 1,
          locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
      where user_id = auth.uid();
    insert into public.admin_login_attempts(email, action, success) values (auth.jwt() ->> 'email', '2fa_verify', false);
    perform public.admin_audit('admin.2fa.verify.failed', 'admin_2fa', auth.uid()::text);
    return jsonb_build_object('ok', false, 'reason', 'INVALID_CODE');
  end if;

  update public.admin_2fa
    set last_verified_at = now(),
        failed_attempts = 0,
        locked_until = null
    where user_id = auth.uid();
  insert into public.admin_login_attempts(email, action, success) values (auth.jwt() ->> 'email', '2fa_verify', true);
  perform public.admin_audit('admin.2fa.verified', 'admin_2fa', auth.uid()::text);
  return jsonb_build_object('ok', true);
end;
$fn$;

create or replace function public.admin_2fa_disable(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_row public.admin_2fa;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_row from public.admin_2fa where user_id = auth.uid();
  if v_row.user_id is null or not v_row.enabled then
    return jsonb_build_object('enabled', false, 'reason', 'NOT_ENABLED');
  end if;
  if not public.admin_totp_verify(v_row.secret, p_code, 1) then
    perform public.admin_audit('admin.2fa.disable.failed', 'admin_2fa', auth.uid()::text);
    return jsonb_build_object('enabled', true, 'reason', 'INVALID_CODE');
  end if;
  update public.admin_2fa
    set enabled = false, confirmed_at = null, failed_attempts = 0, locked_until = null
    where user_id = auth.uid();
  perform public.admin_audit('admin.2fa.disabled', 'admin_2fa', auth.uid()::text);
  return jsonb_build_object('enabled', false);
end;
$fn$;

revoke all on function public.admin_2fa_b32_decode(text) from public;
revoke all on function public.admin_2fa_b32_encode(bytea) from public;
revoke all on function public.admin_totp_verify(text, text, int) from public;
revoke all on function public.admin_audit(text, text, text, jsonb) from public;
grant execute on function public.admin_2fa_status() to authenticated;
grant execute on function public.admin_2fa_setup() to authenticated;
grant execute on function public.admin_2fa_enable(text) to authenticated;
grant execute on function public.admin_2fa_verify(text) to authenticated;
grant execute on function public.admin_2fa_disable(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Listing ownership, idempotency, lifecycle archive
-- ---------------------------------------------------------------------------

alter table public.listings add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.listings add column if not exists idempotency_key uuid;

create unique index if not exists listings_idempotency_key_uidx
  on public.listings(idempotency_key) where idempotency_key is not null;

drop policy if exists "users_read_own_listings" on public.listings;
create policy "users_read_own_listings" on public.listings
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "users_update_own_listings" on public.listings;
create policy "users_update_own_listings" on public.listings
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status in ('pending_review', 'archived'));

drop policy if exists "users_delete_own_listings" on public.listings;
create policy "users_delete_own_listings" on public.listings
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.archive_stale_listings(p_days int default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_expired int := 0;
  v_archived int := 0;
begin
  with e as (
    update public.listings
      set status = 'expired'
      where status = 'active' and expires_at is not null and expires_at <= now()
      returning 1
  ) select count(*) into v_expired from e;

  with a as (
    update public.listings
      set status = 'archived', archived_at = now()
      where status in ('active', 'expired')
        and created_at < now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
      returning 1
  ) select count(*) into v_archived from a;

  perform public.admin_audit('listings.archive_stale', 'listings', null,
    jsonb_build_object('days', coalesce(p_days, 30), 'expired', v_expired, 'archived', v_archived));

  return jsonb_build_object(
    'expired', v_expired,
    'archived', v_archived,
    'days', coalesce(p_days, 30),
    'ran_at', now()
  );
end;
$fn$;

revoke all on function public.archive_stale_listings(int) from public;
grant execute on function public.archive_stale_listings(int) to service_role;

-- Daily 03:00 archive job. Safe when pg_cron or the job is absent.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vip_archive_stale_listings';
    perform cron.schedule('vip_archive_stale_listings', '0 3 * * *',
                          'select public.archive_stale_listings(30);');
  end if;
exception when others then
  raise notice 'pg_cron schedule skipped: %', sqlerrm;
end;
$cron$;

-- ---------------------------------------------------------------------------
-- 5) Indexes for filters, ordering and admin screens
-- ---------------------------------------------------------------------------

create index if not exists listings_status_created_idx on public.listings(status, created_at desc);
create index if not exists listings_category_idx on public.listings(category);
create index if not exists listings_city_idx on public.listings(city);
create index if not exists listings_user_id_idx on public.listings(user_id);
create index if not exists listings_price_idx on public.listings(price);
create index if not exists profiles_role_idx on public.profiles(role);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs(created_at desc);
create index if not exists admin_login_attempts_created_idx on public.admin_login_attempts(created_at desc);

-- Realtime for both apps.
do $rt$
begin
  alter publication supabase_realtime add table public.listings;
exception when duplicate_object then null;
end;
$rt$;

do $rt$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end;
$rt$;

notify pgrst, 'reload schema';
