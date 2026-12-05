# ViP Yemen V6.28.0 (Staged Supabase Migration)

## Reference
- V6.27.4 remains the last fully published reference release (golden-rule baseline).
- This V6.28.0 stage prepares and migrates the Admin app + Supabase foundation in-repo.

## What changed
- Added Supabase schema/RLS/Realtime migration (`supabase/migrations/20261205000000_v6280_init.sql`).
- Migrated Admin Expo app (`com.vipyemen.admin`) to Supabase Auth + DB (Ads/Offers/Notifications/Users/Settings/Publishing logs).
- Fixed admin startup crash root cause (root component registration) and kept ErrorBoundary/lazy screens.
- Added docs: Supabase setup, Convex->Supabase migration, QA report.
- Added docs-only GitHub Pages workflow; admin APK workflow is manual-dispatch and uses Supabase public env secrets.

## Golden rule (unchanged)
- User app package: `com.vip.yemen`
- Same keystore/signing/fingerprint as V6.27.4 reference.
- Admin app is separate and must not be published to users.

## Required before publishing signed APKs
1. Apply Supabase SQL migration and configure admin role.
2. Confirm GitHub secrets: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. Build signed APK/AAB via trusted workflow/environment.
4. Publish release only with complete signed assets.
