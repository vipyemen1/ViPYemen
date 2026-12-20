# ViP Yemen v6.30.8 — Release Package

Single version: **6.30.8** · versionCode: **6301008**
Date: 2026-12-20
Packages: admin `com.vipyemen.admin` · user `com.vip.yemen`

| # | Item | Status / location |
|---|------|-------------------|
| 1 | Admin app APK (signed) | Built by `.github/workflows/release.yml` (signed with official keystore, certificate verified in CI): `vip-yemen-admin-v6.30.8.apk` + `.aab` on GitHub release `v6.30.8` |
| 2 | User app APK | Built in the same release (same version 6.30.8 / 6301008): `vip-yemen-native.apk` + `.aab` on release `v6.30.8` |
| 3 | Web build deployed | Vercel production `https://vi-p-yemen.vercel.app` from `main`; build also packaged as `vip-yemen-web-pwa-v6.30.8.zip` on the release |
| 4 | Supabase migrations | `release/v6.30.8/SUPABASE_MIGRATIONS.md` |
| 5 | CHANGELOG + MIGRATION_NOTES | `CHANGELOG.md`, `MIGRATION_NOTES.md` updated for 6.30.8 |
| 6 | Release notes | `release/v6.30.8/RELEASE_NOTES_V6.30.8.md` (changed, removed 2FA, open known issues) |
| 7 | Install/upgrade + rollback | `release/v6.30.8/INSTALL_AND_ROLLBACK.md` |
| 8 | Test checklist with pass/fail | `release/v6.30.8/TEST_RESULTS_V6.30.8.md` |
| 9 | Commit hash | Recorded in GitHub release notes (appended by release workflow) and in local `BUILD-COMMIT.txt` generated after the release commit |

GitHub release: <https://github.com/vipyemen1/ViPYemen/releases/tag/v6.30.8>
