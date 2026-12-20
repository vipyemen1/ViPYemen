# ViP Yemen v6.30.9 — Release Package

Single version: **6.30.9** · versionCode: **6301009**
Date: 2026-12-20
Packages: admin `com.vipyemen.admin` · user `com.vip.yemen`

| # | Item | Status / location |
|---|------|-------------------|
| 1 | Admin app APK (signed) | Built by `.github/workflows/release.yml` (signed with official keystore, certificate verified in CI): `vip-yemen-admin-v6.30.9.apk` + `.aab` on GitHub release `v6.30.9` |
| 2 | User app APK | Built in the same release (same version 6.30.9 / 6301009): `vip-yemen-native.apk` + `.aab` on release `v6.30.9` |
| 3 | Web build deployed | Vercel production `https://vi-p-yemen.vercel.app` from `main`; build also packaged as `vip-yemen-web-pwa-v6.30.9.zip` on the release |
| 4 | Supabase migrations | `release/v6.30.9/SUPABASE_MIGRATIONS.md` — `20261221000000_v6309_ingest_pipeline.sql` **NOT YET APPLIED, apply manually** |
| 5 | CHANGELOG + MIGRATION_NOTES | `CHANGELOG.md`, `CHANGELOG-v6.30.9.md`, `MIGRATION_NOTES.md` updated for 6.30.9 |
| 6 | Release notes | `release/v6.30.9/RELEASE_NOTES_V6.30.9.md` |
| 7 | Install/upgrade + rollback | `release/v6.30.9/INSTALL_AND_ROLLBACK.md` |
| 8 | Test results | `release/v6.30.9/TEST_RESULTS_V6.30.9.md` (PASS / FAIL / NOT TESTED, honest list) |
| 9 | Commit hash | Recorded in GitHub release notes (appended by release workflow) and in `release-package/v6.30.9/BUILD-COMMIT.txt` generated after the release commit |

Extra proof documents:
- Phase 1 action inventory: `release/v6.30.9/PHASE1_INVENTORY.md` (137 web actions, 0 unsupported, 0 dead, plus admin app actions).
- Source proof table: in `RELEASE_NOTES_V6.30.9.md` and `TEST_RESULTS_V6.30.9.md`.

GitHub release: <https://github.com/vipyemen1/ViPYemen/releases/tag/v6.30.9>
