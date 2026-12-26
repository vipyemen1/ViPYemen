# Blockers — v6.36.0-rc.2

## iOS (BLOCKED — no Apple Developer data)

- **Status**: No iOS build produced. No IPA attached to the release.
- **Reason**: Missing Apple Developer account and all signing inputs.
- **Missing**:
  - Apple Developer Program membership.
  - Apple Distribution certificate (.p12) and password.
  - App Store provisioning profile for `com.vip.yemen` (and `com.vipyemen.admin` for admin).
  - Team ID.
  - App Store Connect API key (.p8) + Key ID + Issuer ID.
- **What is ready in the repo** (Expo project, no build):
  - `native/` — Expo Router app, `app.json` with bundle ID `com.vip.yemen`, buildNumber scheme.
  - `native/eas.json` — production profile with Release config.
  - `apps/admin-app/` — admin Expo app with bundle ID `com.vipyemen.admin`.
  - `codemagic.yaml` — iOS build workflow (unsigned + signed variants).
- **How to unblock** (owner action):
  1. Join Apple Developer Program.
  2. Create App ID `com.vip.yemen` in Certificates, Identifiers & Profiles.
  3. Create Apple Distribution certificate; export as .p12.
  4. Create App Store provisioning profile.
  5. Create app record in App Store Connect.
  6. Add the secrets to Codemagic or GitHub Actions (see `REQUIRED_FROM_OWNER.md`).
  7. Run `eas build --platform ios --profile production` in `native/`.
- **Expo project readiness check**: `native/app.json` version and buildNumber must match the release (6.36.0 / 6360000). They will be synced by CI via `native/scripts/set-version.mjs` when the tag is pushed.

## Android (ready, pending secrets)

- **Status**: Build pipeline ready. Requires GitHub Secrets (see `REQUIRED_FROM_OWNER.md`).
- **If secrets are missing**: the `android` job in `release.yml` fails at the "Configure official keystore" step. No APK/AAB produced.
- **No key created by this agent.**

## Windows desktop (ready, signing optional)

- **Status**: Build pipeline ready in `release.yml` (`windows` job).
- **Signing**: unsigned by default. If the owner provides a code-signing certificate, add it to the electron-builder config in `apps/windows-app/package.json`.
- **Portable version**: The build produces an NSIS installer (`.exe`). A portable (no-install) build would require adding a `portable` target in `apps/windows-app/package.json` `build.win.target`. This is documented here as a gap; the owner can add it before the tag push.

## Web / PWA (ready)

- **Status**: Built in `release.yml` `web` job. No blocker.

## Summary table

| Platform | Build ready | Signing ready | Blocked by |
|---|---|---|---|
| Android APK (direct download) | Yes (CI) | Needs secrets | GitHub Secrets |
| Android AAB (Play Store) | Yes (CI) | Needs secrets | GitHub Secrets |
| iOS IPA | Project ready | No | Apple Developer account + cert + profile |
| Windows installer (.exe) | Yes (CI) | Optional | None (unsigned OK) |
| Windows portable | Needs target config | Optional | electron-builder config update |
| Web / PWA | Yes (CI) | N/A | None |
