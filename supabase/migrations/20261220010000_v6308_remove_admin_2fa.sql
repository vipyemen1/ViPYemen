-- v6.30.8 — Remove 2FA/TOTP completely from the admin app and web.
-- Admin access = account password + device biometric lock in the admin app.
-- Idempotent. Drops the 2FA table and 2FA-only functions. Other audit tables
-- (admin_audit_logs, admin_login_attempts) stay because other code uses them.

drop table if exists public.admin_2fa cascade;

drop function if exists public.admin_2fa_status();
drop function if exists public.admin_2fa_setup();
drop function if exists public.admin_2fa_enable(text);
drop function if exists public.admin_2fa_verify(text);
drop function if exists public.admin_2fa_disable(text);
drop function if exists public.admin_totp_verify(text, text, int);
drop function if exists public.admin_base32_decode(text);
drop function if exists public.admin_2fa_b32_decode(text);
drop function if exists public.admin_2fa_b32_encode(bytea);

notify pgrst, 'reload schema';

-- Verify (should return 0 rows):
-- select to_regclass('public.admin_2fa');
-- select proname from pg_proc where proname like 'admin_2fa_%' or proname = 'admin_totp_verify';
