# QA / Audit Report — V6.28.0 (staged)

## A) Audit (completed)
- Confirmed golden-rule artifacts present: user package `com.vip.yemen` in `native/android`/`native/app.json`; release workflow uses same keystore secrets; Play data safety + store docs exist.
- Found Convex usage is widespread in web (`src/**`) and native (`native/src/**`); admin app had mixed PocketBase/Convex remnants.
- Found `auto-release.yml` not present (already absent). Workflows present: `ci.yml`, `release.yml`, `build-admin-apk.yml`.

## B) Supabase foundation (completed in repo)
- Added schema/RLS/trigger/realtime SQL migration: `supabase/migrations/20261205000000_v6280_init.sql`
- Tables: profiles, ads, offers, notifications, orders, app_config, publishing_logs (+ media bucket insert)
- RLS: admin full for admin tables; public read for active ads/published offers; own/admin for profiles/orders; app_config public read/admin write.
- Added setup/migration docs.

## C) Admin app migration (completed)
- Migrated admin app to Supabase (no WebView, no Convex, no PocketBase):
  - `apps/admin-app/lib/supabaseClient.js` (URL/ANON env only)
  - `apps/admin-app/lib/adminGuard.js` (Supabase Auth + profile role check; safe errors)
  - `apps/admin-app/lib/safeApi.js` (Supabase only)
  - Screens rewritten: AdminMaster, AdminDashboard, Ads, Offers, Publishing, Notifications, Users, Settings
  - `apps/admin-app/App.js` root registration + ErrorBoundary + lazy loading
  - `apps/admin-app/package.json` deps updated (`@supabase/supabase-js`, removed pocketbase)
  - `apps/admin-app/app.json` version bumped to 6.28.0
- Publishing/logging: admin actions write to `ads/offers/notifications/app_config` and insert `publishing_logs`.

## D) Workflows/Docs (completed partially)
- Updated `build-admin-apk.yml` to pass Supabase public env vars (manual dispatch only).
- Added `docs-pages.yml` (docs/pages only; no APK build).
- Added `docs/supabase-setup.md`, `docs/migration-convex-to-supabase.md`.

## E) Validation run (local)
- JS syntax check passed for all `apps/admin-app/screens/*.js`, `apps/admin-app/App.js`, and admin lib files (`node --check`).
- Could not run full Android/EAS/Gradle build locally (Android SDK/keystore secrets not available in this environment).
- Could not apply SQL to live Supabase project or verify secrets (no Supabase dashboard/service access here).

## Remaining / blocking (needs project access)
- Apply SQL migration in Supabase project and create admin user/profile role=admin.
- Confirm GitHub secrets names/values for `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (and service role for server-only use).
- Complete migration of web + native user app Convex hooks to Supabase (large, requires staged rollout against live Supabase schema/data).
- Build signed APKs via trusted workflow/environment and then publish release assets (do not publish empty/unsigned release).
- Vercel/Render runtime/dashboard verification requires dashboard access.
