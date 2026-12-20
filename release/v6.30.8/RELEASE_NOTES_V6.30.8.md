# Release Notes — v6.30.8 (2026-12-20)

Version name: **6.30.8** · versionCode: **6301008**
Admin package: `com.vipyemen.admin` · User package: `com.vip.yemen`

## What changed
- **2FA/TOTP removed completely** from the admin app and the web.
  - Admin app: removed `TwoFactorScreen.js`, `twoFactor.js`, the `NEED_2FA` gate, the route, and all `admin_2fa` queries. Login now needs only the account password.
  - Web: removed the 2FA card from `AdminControl.tsx`, the 2FA code screen from `AuthPage.tsx`, and all `twoFactor` handlers/RPCs from `adminModules.ts` and `backendShim.ts`.
- **Admin security:** account password + real OS biometric lock (`expo-local-authentication`) through `AppLockGate`.
  - Locks on cold start, on return from background, and after 2 minutes without touch.
  - Skips the lock if the device has no enrolled biometric.
  - No fake in-app PIN screen.
- **Web Security & Settings crash fixed:** `Cannot read properties of undefined (reading 'map')` in Developer → Security & Settings.
  - Safe defaults and `Array.isArray` guards around all `.map()` calls in `AdminSettings`, `FreePlanUsageCard`, `SupabaseMirrorCard`, `ChannelKeysCard`, `ChannelPublishCard`, and `AdminDeveloper`.
- **Version alignment:** 6.30.8 / 6301008 across web, admin app, user app, lock files, anti-tamper, and store listing.
- **Store sync fix:** `store-listing.json` `versionCode` follows `native/app.json` when the version matches.

## What was removed
- 2FA setup screen, 2FA login code screen, 2FA menu cards (admin app and web).
- 2FA secret/recovery code logic.
- `public.admin_2fa` table and 2FA-only SQL functions (via migration).
- `docs/two-factor.md`.

## Known issues still open (not fixed in this release)
- Real estate ads: open issues remain.
- Telegram: open issues remain.
- E-marketing: open issues remain.

## Migrations
- `20261220010000_v6308_remove_admin_2fa.sql` — **to apply manually**. Drops `admin_2fa` and 2FA-only functions. Idempotent.

## Verification status
- Local checks passed (typecheck, build, guards, store check, admin syntax, migration dry-run, 2FA grep).
- Not tested: real device fingerprint flow, real Android install, live Supabase migration, live admin web screen.
- See `TEST_RESULTS_V6.30.8.md` for item-by-item pass/fail.
