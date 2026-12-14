# CHANGELOG v6.30.0 — User + Admin integrated release

Date: 2026-12-14
Base: User `untagged-e5791bc9092390996a3b` · Admin `v6.29.6-admin-130bc89`

## Admin app

- Mandatory TOTP second factor for every admin session.
  - New screen `apps/admin-app/screens/TwoFactorScreen.js`: setup (secret + otpauth URL),
    first-code confirmation, later-code verification, lockout message.
  - New module `apps/admin-app/lib/twoFactor.js`: calls `admin_2fa_status`, `admin_2fa_setup`,
    `admin_2fa_enable`, `admin_2fa_verify`, `admin_2fa_disable`; keeps a verified marker per admin id.
  - `lib/adminGuard.js`: `checkIsAdmin()` now also requires an enabled and verified second factor.
    It returns `NEED_2FA_SETUP` or `NEED_2FA` instead of granting access.
  - `App.js`: new `TwoFactor` route. Protected screens go to `TwoFactor`, not to a login loop.
  - `screens/AdminLogin.js`: after a correct password the app moves to the second factor.
- Kept v6.29.6 fixes: Supabase-only admin guard (`role = 'admin'`, allowlisted email,
  `status = 'active'`), live Supabase reads, no silent crash (error boundary).
- Version 6.30.0, versionCode 6300000, package `com.vipyemen.admin`.

## User app

- Version 6.30.0, versionCode 6300000, package `com.vip.yemen`. Same keystore and fingerprint.
- Listing ownership prepared in the database: `listings.user_id`, user read/update/delete
  policies, `idempotency_key` with a partial unique index (no duplicate on double tap).
- All previous fixes kept.

## Backend

- New migration `supabase/migrations/20261214_v630_2fa_archive_indexes.sql`:
  - `admin_2fa`, `admin_audit_logs`, `admin_login_attempts` tables with admin-only RLS.
  - `admin_2fa_b32_encode` / `admin_2fa_b32_decode` / `admin_totp_verify` (RFC 6238,
    SHA-1, 6 digits, 30 s, ±1 window, correct dynamic truncation offset).
  - `admin_2fa_status/setup/enable/verify/disable`, 5 failures -> 15-minute lock, audited.
  - `archive_stale_listings(p_days default 30)` plus a daily 03:00 pg_cron job
    (scheduled only when pg_cron is enabled).
  - Indexes: `listings(status, created_at)`, `listings(category)`, `listings(city)`,
    `listings(user_id)`, `listings(price)`, `profiles(role)`, audit/attempt tables.
  - Realtime publication for `listings` and `profiles`.

## Workflows

- New `build-user.yml`, `build-admin.yml`, `deploy-pages.yml` entry points with the requested
  names. Each one dispatches the proven signed pipeline; there is one signing path only.
- Fixed invalid `actions/upload-artifact@v7` in `build-admin-apk.yml` (now `@v4`).
- `release.yml` now also publishes `SHA256SUMS.txt` for every release asset.
- `scripts/build-app.mjs` backs `npm run build:user`, `build:admin`, `release`.

## Not changed

- No new keystore. No new package name. No migration was overwritten.
