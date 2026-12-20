# Install / upgrade / rollback — v6.30.8

## Install / upgrade (in order)
1. **Back up Supabase** (Database → Backups) before changes.
2. **Apply migration:** run `supabase/migrations/20261220010000_v6308_remove_admin_2fa.sql` in Supabase SQL Editor (or `supabase db push`). It drops the `admin_2fa` table and 2FA-only functions.
3. **Deploy web:** push/merge to `main`; Vercel builds and deploys `https://vi-p-yemen.vercel.app`. Check the footer shows `v6.30.8`. Check Developer → Security & Settings opens without crash.
4. **Update admin app:** download `vip-yemen-admin-v6.30.8.apk` from GitHub release `v6.30.8` and install over the old app (same package `com.vipyemen.admin`, same signing key; no uninstall needed).
   - Login with admin email + password → device biometric prompt → dashboard.
   - No 2FA/TOTP screen appears.
5. **Update user app (optional):** download `vip-yemen-native.apk` from release `v6.30.8` and install over the old app (same package `com.vip.yemen`, same signing key).
6. **Check versions:** admin app 6.30.8 (6301008), user app 6.30.8 (6301008), web footer `v6.30.8`.
7. **Publish store builds:** upload `vip-yemen-admin-v6.30.8.aab` and `vip-yemen-native-android-6.30.8.aab` from the release as needed.

## Rollback
1. **Web:** Vercel dashboard → Deployments → redeploy the previous production deployment (v6.30.5 / commit `c3d1b4c`), or revert to `main` at `c3d1b4c` and deploy.
2. **Admin app / user app:** install the previous signed APKs from GitHub release `v6.30.5`:
   - `vip-yemen-admin-v6.30.5.apk`
   - `vip-yemen-native.apk` (v6.30.5)
   - Same package names and signing key, so they install over 6.30.8. If Android blocks a downgrade, uninstall 6.30.8 first (admin local session is cleared; user local data may be lost).
3. **Database:** the migration drops `admin_2fa` (destructive). To restore 2FA data, restore the Supabase backup taken in step 1. The old app code expects `admin_2fa` to exist.
4. **GitHub release/tag:** releases are immutable; do not delete `v6.30.8`. Mark it as pre-release or add a note if needed.
