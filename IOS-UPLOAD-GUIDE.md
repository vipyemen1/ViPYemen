# iOS Upload Guide (Prepare Only) — v6.30.3-hotfix1

This guide prepares the iOS builds. It does not create or upload an IPA.
No IPA is attached to the GitHub release. Do not upload a fake or unsigned IPA.

## Fixed IDs (do not change)

| App | Bundle ID | Marketing version | Build number |
|---|---|---|---|
| User | `com.vip.yemen` | `6.30.3` | `6301001` |
| Admin | `com.vipyemen.admin` | `6.30.3` | `6301001` |

- The iOS bundle IDs are the same as before.
- `native/eas.json` and `apps/admin-app/eas.json` are prepared with the same
  `production` profile. Each profile keeps the Release configuration and the
  existing bundle ID.
- `native/app.json` and `apps/admin-app/app.json` keep `version: 6.30.3` and
  `buildNumber: 6301001`.

## Requirements

- macOS with Xcode (Expo SDK 58 needs a recent Xcode).
- CocoaPods.
- Apple Developer Program account.
- Apple Distribution certificate.
- App Store provisioning profile for `com.vip.yemen` and, for the internal
  admin app, `com.vipyemen.admin`.
- Expo account for EAS Build.

## Option A — EAS Build (cloud)

Run for the user app:

```bash
cd native
npm ci --legacy-peer-deps --no-audit --no-fund
npx expo prebuild --platform ios --no-install --clean
npm install -g eas-cli
eas login
eas build --platform ios --profile production
```

Run for the admin app:

```bash
cd apps/admin-app
npm install --legacy-peer-deps --no-audit --no-fund
npx expo prebuild --platform ios --no-install --clean
eas login
eas build --platform ios --profile production
```

Notes:
- The first EAS build asks for the Apple certificate and provisioning profile.
- The admin app in `apps/admin-app/app.json` has a placeholder EAS project ID.
  Replace it with the real project ID after `eas init` / `eas build:configure`.
- Do not change the bundle IDs.

## Option B — Xcode archive on a Mac

```bash
cd native
npm ci --legacy-peer-deps --no-audit --no-fund
npx expo prebuild --platform ios --no-install --clean
cd ios
pod install --repo-update
open *.xcworkspace
```

In Xcode:
1. Select the app target and your Team.
2. Confirm Bundle Identifier is `com.vip.yemen` (user) or
   `com.vipyemen.admin` (admin).
3. Confirm Version is `6.30.3` and Build is `6301001`.
4. Select **Any iOS Device (arm64)**.
5. Product → Archive.
6. Organizer → Distribute App → App Store Connect → Upload.

## Upload to App Store Connect

Use one of these methods. Only upload a real signed IPA or a real Xcode archive.

- EAS Submit:
  ```bash
  cd native
  npx eas-cli@latest submit --platform ios --profile production
  ```
- Apple Transporter app on macOS.
- Xcode Organizer → Distribute App → App Store Connect → Upload.

After upload, open App Store Connect and wait for processing. Set the build
number `6301001` on the `6.30.3` version before submitting for review.

## Important safety rules

- Do not create a fake IPA.
- Do not upload an unsigned IPA to App Store Connect.
- Do not upload iOS files to the immutable release `v6.30.3` or to `v6.30.3-hotfix1`.
- Do not create version `6.30.4`.
