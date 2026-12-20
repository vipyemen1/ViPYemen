# Supabase migrations — v6.30.8

Run order for this release:

| Order | File | Status | What it does |
|-------|------|--------|--------------|
| 1 | `supabase/migrations/20261220010000_v6308_remove_admin_2fa.sql` | **TO APPLY MANUALLY** | Drops `public.admin_2fa` table and the 2FA-only functions (`admin_2fa_status`, `admin_2fa_setup`, `admin_2fa_enable`, `admin_2fa_verify`, `admin_2fa_disable`, `admin_totp_verify`, `admin_base32_decode`, `admin_2fa_b32_decode`, `admin_2fa_b32_encode`). Reloads PostgREST schema. Idempotent. |

- No other new migrations in v6.30.8.
- Earlier migrations (up to `20261219000000_v6304_2fa_base32_decode.sql`) were shipped in prior releases; they are not part of this release list.
- The migration deletes the 2FA table and its rows. Back up Supabase before you apply it.

Apply in Supabase SQL Editor (or `supabase db push`), then verify:

```sql
select to_regclass('public.admin_2fa'); -- expected null
select proname from pg_proc
 where proname like 'admin_2fa_%' or proname = 'admin_totp_verify'; -- expected 0 rows
```
