# Migration: Convex -> Supabase (V6.28.0)

## Goal
Replace Convex usage with Supabase (Auth + Postgres + RLS + Realtime + Storage + Edge Functions).

## What was migrated in this repo
- Added Supabase SQL schema/RLS/Realtime publication: `supabase/migrations/20261205000000_v6280_init.sql`
- Admin Expo app migrated to Supabase:
  - `apps/admin-app/lib/supabaseClient.js`
  - `apps/admin-app/lib/adminGuard.js` (Supabase Auth + role check)
  - `apps/admin-app/lib/safeApi.js` (Supabase CRUD helper)
  - Screens: Dashboard/Ads/Offers/Publishing/Notifications/Users/Settings use Supabase tables
  - Removed old Convex/PocketBase admin helpers
- Admin build workflow updated to pass Supabase env vars (`.github/workflows/build-admin-apk.yml`)
- Added docs workflow (no APK build): `.github/workflows/docs-pages.yml`

## Data model mapping (core)
- Convex ads/offers/notifications concepts -> Supabase tables `ads`, `offers`, `notifications`
- Admin publishing actions -> `publishing_logs`
- App runtime settings (maintenance/store links/update message) -> `app_config`
- User/admin roles -> `profiles.role` (`user`/`admin`) linked to `auth.users`

## Manual steps required in Supabase project
1. Apply SQL migration.
2. Create admin auth user and set `profiles.role='admin'`.
3. Verify RLS policies with a normal user and admin user.
4. Enable Realtime for tables (ads/offers/notifications/app_config).
5. Configure Storage bucket policies if needed for admin uploads.

## Remaining code migration (must be completed before claiming Convex fully removed)
The web app and native user app still contain Convex imports/modules in many files (legacy). They must be migrated screen-by-screen to Supabase queries/realtime and then Convex deps/workflows removed. Do this after Supabase project schema/data is live to avoid production breakage.

## Safety
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in Expo/web client.
- Keep user app package/signing unchanged (`com.vip.yemen`, same keystore/fingerprint).
