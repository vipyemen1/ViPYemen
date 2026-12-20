## ViP Yemen v6.30.8 — release notes (2026-12-20)

Version name: **6.30.8** · versionCode: **6301008** (both Android apps + web)
Packages: `com.vipyemen.admin` (admin), `com.vip.yemen` (user)

### What changed
- Removed 2FA/TOTP completely from the admin app and the web.
  - Deleted the admin app setup screen (`TwoFactorScreen.js`), the 2FA library (`twoFactor.js`), the 2FA login gate (`NEED_2FA`), and every `admin_2fa` call.
  - Deleted the web 2FA card (`AdminControl.tsx`) and 2FA code screen (`AuthPage.tsx`).
  - Removed `twoFactor` handlers and TOTP code from `adminModules.ts` and `backendShim.ts`.
- Admin security is now: account password + real device biometric lock (`expo-local-authentication`).
  - Lock on every app open, on return from background, and after 2 minutes without touch.
  - If the device has no enrolled biometric, the app does not lock.
  - There is no fake in-app PIN screen.
- Fixed the web Developer → Security & Settings crash (`Cannot read properties of undefined (reading 'map')`).
  - Added safe response shapes and `Array.isArray` guards around all `.map()` calls in `AdminSettings`, `FreePlanUsageCard`, `SupabaseMirrorCard`, `ChannelKeysCard`, `ChannelPublishCard`, and `AdminDeveloper`.
- Version is now aligned to **6.30.8 / 6301008** in `package.json`, lock files, `native/app.json`, `apps/admin-app/app.json`, `src/lib/version.ts`, `native/src/lib/antiTamper.ts`, and `store-listing.json`.
- Store-listing scripts now keep `versionCode` equal to `native/app.json` when the version matches.

### What was removed
- All 2FA/TOTP screens, routes, hooks, RPC calls, and the `admin_2fa` database table plus its 2FA-only functions.
- `docs/two-factor.md`.

### Supabase migration (run order)
1. `supabase/migrations/20261220010000_v6308_remove_admin_2fa.sql` — **TO APPLY MANUALLY** (run in Supabase SQL Editor or `supabase db push`). Drops `public.admin_2fa` and the 2FA-only functions. Idempotent.
- No other new migrations in this release. Earlier migrations are from prior releases.

### Known issues still open (not fixed in this release)
- Real estate ads: open issues remain.
- Telegram: open issues remain.
- E-marketing: open issues remain.

### Install / upgrade (in order)
1. Back up the Supabase database.
2. Apply `20261220010000_v6308_remove_admin_2fa.sql` in Supabase.
3. Deploy web from this commit (Vercel auto-build on `main`), then verify the footer shows `v6.30.8` and Developer → Security & Settings opens.
4. Install `vip-yemen-admin-v6.30.8.apk` over the old admin app (same signing key).
5. Install `vip-yemen-native.apk` / user APK 6.30.8 if you upgrade the user app.
6. Admin test: login with password → device biometric prompt → dashboard. No 2FA screen.

### Rollback
1. Web: roll back the Vercel deployment to the previous build (v6.30.5 / `c3d1b4c`).
2. Apps: install the previous signed APKs from GitHub release `v6.30.5` (same package names, same signing key).
3. Database: the 2FA removal migration is destructive for `admin_2fa`. To restore 2FA data, restore the Supabase backup taken before step 2. Do not re-enable 2FA in code.

### Test results (short)
- Passed locally: `tsc -b --noEmit`, `npm run build`, native `tsc --noEmit`, `guard:anonymity`, `sources:check`, `store:check`, admin JS esbuild syntax checks, local Postgres test of the removal migration, code grep for 2FA leftovers.
- Not tested on a real device: fresh admin login + fingerprint prompt, biometric lock on background/inactivity, real Android install, signed APK install.
- Not tested with live DB/admin account: live migration application, live web Security & Settings screen.
- Open known issues: real estate ads, Telegram, e-marketing.

Full details: `release/v6.30.8/`.
