-- v6.30.4 — Fix missing Admin 2FA helper: public.admin_base32_decode(text).
-- Additive and idempotent. Historical migrations are never modified.
-- Scope: 2FA functions only. No table, RLS or policy changes.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1) Missing helper: base32 decode (text -> bytea)
--    Handles upper/lower case, spaces/whitespace, and '=' padding.
-- ---------------------------------------------------------------------------

create or replace function public.admin_base32_decode(p_secret text)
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
  v_len int;
begin
  if p_secret is null then
    return null;
  end if;

  -- Normalize: uppercase, remove all whitespace, drop '=' padding.
  v_b32 := regexp_replace(upper(p_secret), '\s+', '', 'g');
  v_b32 := rtrim(v_b32, '=');

  if v_b32 = '' then
    return null;
  end if;

  if v_b32 !~ '^[A-Z2-7]+$' then
    raise exception 'invalid base32 secret';
  end if;

  for i in 1..length(v_b32) loop
    v_idx := position(substr(v_b32, i, 1) in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567') - 1;
    if v_idx < 0 then
      raise exception 'invalid base32 secret';
    end if;
    v_bits := v_bits || lpad(v_idx::bit(5)::text, 5, '0');
  end loop;

  v_len := length(v_bits) / 8;
  for i in 0..(v_len - 1) loop
    v_byte := 0;
    for k in 1..8 loop
      v_byte := v_byte * 2 + substr(v_bits, i * 8 + k, 1)::int;
    end loop;
    v_out := v_out || decode(lpad(to_hex(v_byte), 2, '0'), 'hex');
  end loop;

  return v_out;
end;
$fn$;

-- Keep the historical helper name working as an alias.
create or replace function public.admin_2fa_b32_decode(p_secret text)
returns bytea
language sql
immutable
set search_path = public, extensions, pg_temp
as $fn$
  select public.admin_base32_decode(p_secret);
$fn$;

-- Keep encode helper present (idempotent) for setup.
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

-- ---------------------------------------------------------------------------
-- 2) TOTP verify (RFC 6238, SHA-1, 6 digits, 30 s, +-1 window)
--    Uses the helper above.
-- ---------------------------------------------------------------------------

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
  v_key := public.admin_base32_decode(p_secret);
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
-- 3) Permissions (helper stays internal; totp stays internal)
-- ---------------------------------------------------------------------------

revoke all on function public.admin_base32_decode(text) from public;
revoke all on function public.admin_2fa_b32_decode(text) from public;
revoke all on function public.admin_2fa_b32_encode(bytea) from public;
revoke all on function public.admin_totp_verify(text, text, int) from public;

notify pgrst, 'reload schema';

-- Verify:
-- select to_regprocedure('public.admin_base32_decode(text)');