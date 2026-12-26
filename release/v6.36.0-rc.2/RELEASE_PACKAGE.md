# ViP Yemen v6.36.0-rc.2 — Release Package

Single version: **6.36.0-rc.2** (core 6.36.0) · versionCode: **6360000**
Tag: `v6.36.0-rc.2` · Date: 2026-12-26
Packages: user `com.vip.yemen` · admin `com.vipyemen.admin` · desktop `com.vipyemen.desktop`

## Status

- This is a **release candidate** (rc.2), not the golden v7.0.0.
- v7.0.0 remains blocked (owner decision).
- Binaries (APK, AAB, EXE) are built by GitHub Actions when the owner pushes tag `v6.36.0-rc.2`.
- This folder holds the documentation, store copy, signing fingerprint, and blocker report.

## What is ready in the repo

- Expo/EAS project exists at `native/` (user) and `apps/admin-app/` (admin).
- Windows Electron project exists at `apps/windows-app/`.
- Signing key fingerprint (Android) is fixed and documented in `SIGNING_FINGERPRINT.md`.
- Privacy policy and terms are published (links in `PRIVACY_TERMS_LINKS.md`).
- Store graphics exist in `store-graphics/` (icon-512, feature-graphic, 4 screenshots).
- Store listing copy (AR/EN) is in `store-listing.json` and mirrored in `STORE_LISTING_AR_EN.md`.

## What is NOT ready (needs owner action)

- iOS: no Apple Developer account, no signing cert, no provisioning profile. See `BLOCKERS.md`.
- Windows signing: optional; if desired, owner must provide a code-signing certificate. See `REQUIRED_FROM_OWNER.md`.
- Android signing secrets in GitHub: must be present (see `REQUIRED_FROM_OWNER.md`). This agent did not create any key or store any password.

## Files (built by CI on tag push)

See `FILE_TABLE.md` and `CHECKSUMS.txt` (filled by CI).

## Release link (after owner pushes the tag)

`https://github.com/vipyemen1/ViPYemen/releases/tag/v6.36.0-rc.2`

## Owner command to trigger the build

```bash
git fetch origin main
git tag -a v6.36.0-rc.2 "$(git rev-parse origin/main)" -m "ViP Yemen v6.36.0-rc.2"
git push origin v6.36.0-rc.2
```

Then monitor `.github/workflows/release.yml`.

## Related

- `docs/PROJECT_REFERENCE.md` — confirmed state.
- `release/v6.40.0/GUARD_FIX_LIVE_REPORT.md` — guard fix live test.
- `SIGNING-AND-OWNERSHIP.md` — signing and ownership record.
- `IOS-APPSTORE-GUIDE.md`, `PLAY-UPLOAD-GUIDE.md`, `PUBLISHING-GUIDE.md`.
