# iOS Build — v6.30.3 (User + Admin)

iOS builds need macOS with Xcode and an Apple Developer account. They cannot
run in the Linux GitHub runner that builds Android. This folder gives the exact
steps. No iOS `.ipa` is in the repository yet.

## Files and IDs

| App | Bundle ID | Version | Build |
|---|---|---|---|
| User | `com.vip.yemen` | 6.30.3 | 6301001 |
| Admin | `com.vipyemen.admin` | 6.30.3 | 6301001 |

## Option A — EAS Build (cloud, needs Apple account + Expo account)

Run from `native/` (user app) and from `apps/admin-app/` (admin app):

```bash
npm install -g eas-cli
eas login
eas build --platform ios --profile production --auto-submit=false
```

`native/eas.json` and `apps/admin-app/eas.json` already contain the
`production` profile with bundle ID, Release configuration and
`autoIncrement: false`. EAS asks for the Apple certificate and provisioning
profile the first time.

## Option B — Xcode archive (local Mac)

```bash
cd native
npm ci --legacy-peer-deps
npx expo prebuild --platform ios --no-install --clean
cd ios && pod install && cd ..
npx expo run:ios --configuration Release --device
```

Then in Xcode: Product → Archive → Distribute App → App Store Connect.

For the admin app, run the same commands inside `apps/admin-app`.

## App Store Connect steps

1. Create the app record with bundle ID `com.vip.yemen` (user) and
   `com.vipyemen.admin` (admin — internal, not for the public).
2. Set version 6.30.3 and build 6301001.
3. Privacy Policy URL: https://vipyemen1.github.io/ViPYemen/privacy-policy.html
4. Privacy Nutrition Label: use `store/v6.30.3/data-safety.csv` and `DATA_SAFETY.md`.
5. Listing text: `store/v6.30.3/store-listing-ar.txt` and `store-listing-en.txt`.
6. Icons: `store/v6.30.3/icon-1024.png` (1024×1024).
7. Screenshots: `store/v6.30.3/screenshots/user/` and `.../admin/` (see README there).
8. Age rating: 18+.
9. Upload the archive, attach the build, submit for review.

## After the IPA is built

This is preparation only. Do not upload a fake or unsigned IPA. Do not add files to
the immutable releases `v6.30.3` or `v6.30.3-hotfix1`. Upload the real signed IPA
through App Store Connect (or EAS Submit) as described in `IOS-UPLOAD-GUIDE.md`.
