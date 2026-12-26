# What is needed from the owner — v6.36.0-rc.2

This agent did **not** create any signing key and did **not** store any password.
The items below must be provided by the owner in the places stated.

## 1. Android signing (required for signed APK + AAB)

- **Keystore file**: `android/keystore/vipyemen-release.p12` (PKCS12, alias `vipyemen`).
- **Store it as a GitHub Secret** named `VIP_KEYSTORE_BASE64` (base64 of the .p12 file).
- **Passwords as GitHub Secrets**:
  - `STOREPASSWORD` (keystore password) — or `KEYPASSWORD` if you use one password for both.
  - `KEYPASSWORD` (key password).
  - `KEYALIAS` (value: `vipyemen`).
- The release workflow (`.github/workflows/release.yml`, job `android`) reads these secrets and restores the keystore at build time. Without them the Android build fails.
- **Do not** commit the .p12 or any password to the repository.

## 2. Expo account (optional but recommended for EAS builds)

- An Expo account (https://expo.dev) if you want EAS cloud builds for iOS or Android.
- Run `eas login` locally or in Codemagic; the repo already has `native/eas.json` and `apps/admin-app/eas.json`.
- The admin app `eas.json` has a placeholder project ID (`00000000-...`); run `eas init` in `apps/admin-app/` to replace it.

## 3. Apple Developer account (required for iOS)

- Apple Developer Program membership (paid).
- Apple Distribution certificate (.p12) + password.
- App Store provisioning profile for `com.vip.yemen` (and `com.vipyemen.admin` if building the admin app).
- Team ID.
- App Store Connect API key (.p8) + Key ID + Issuer ID (for automated upload).
- These go into Codemagic environment variables or GitHub Secrets (`APPLE_CERTIFICATE_B64`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_PROVISIONING_PROFILE_B64`, `APPLE_TEAM_ID`).
- **Without these, no iOS IPA can be produced.** See `BLOCKERS.md`.

## 4. Windows code-signing certificate (optional)

- Only if you want the Windows installer and portable build to be signed.
- Provide a .pfx/.p12 certificate + password to the Windows build step (electron-builder `win.certificateFile` / `win.certificatePassword`).
- If not provided, the Windows build is unsigned (still functional, but SmartScreen warning on install).

## 5. Store accounts (for publishing, not building)

- Google Play Console account + app record for `com.vip.yemen` (and `com.vipyemen.admin` for internal use).
- App Store Connect app record for `com.vip.yemen`.

## 6. GitHub Actions secrets checklist

| Secret | Purpose | Required for |
|---|---|---|
| `VIP_KEYSTORE_BASE64` | Android signing keystore | Android APK/AAB |
| `STOREPASSWORD` | Keystore password | Android APK/AAB |
| `KEYPASSWORD` | Key password | Android APK/AAB |
| `KEYALIAS` | Key alias (`vipyemen`) | Android APK/AAB |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase URL | Web + Android |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key | Web + Android |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role | Web build |
| `GITHUB_TOKEN` | Release creation (auto) | Publish step |
| `APPLE_CERTIFICATE_B64` | iOS signing (optional) | iOS IPA |
| `APPLE_CERTIFICATE_PASSWORD` | iOS cert password | iOS IPA |
| `APPLE_PROVISIONING_PROFILE_B64` | iOS provisioning | iOS IPA |
| `APPLE_TEAM_ID` | iOS team | iOS IPA |

## Summary

The agent prepared documentation and structure only. The owner must supply the keystore, passwords, Expo account, Apple Developer account, and (optionally) a Windows signing certificate. No key was created and no password was stored by this agent.
