# Install guide — v6.36.0-rc.2

## Android (direct download APK)

1. Download `vip-yemen-native.apk` from the release page.
2. Enable "Install from unknown sources" in Android settings (if prompted).
3. Open the APK and install.
4. The app will update over previous versions automatically (same signing key).
5. Verify signature: SHA-256 `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`.

### Admin app (internal)
- `vip-yemen-admin-v6.36.0-rc.2.apk` — for admin use only. Same signing key.

## Android (Google Play — AAB)

1. Upload `vip-yemen-native-android-6.36.0.aab` to Play Console (Internal testing first).
2. Play Console verifies versionCode 6360000 and package `com.vip.yemen`.
3. Test install from the internal testing link before wider rollout.
4. Use `vip-yemen-admin-v6.36.0-rc.2.aab` for the admin app (`com.vipyemen.admin`, internal use only).

## iOS

- **Not available in this release.** See `BLOCKERS.md`.
- When available: install via App Store (TestFlight for beta, App Store for production).
- Bundle ID: `com.vip.yemen`. Build number: 6360000.

## Windows desktop (installer)

1. Download `vip-yemen-desktop-v6.36.0-rc.2.exe`.
2. Run the installer (NSIS, x64).
3. Choose installation directory (optional).
4. Desktop shortcut is created automatically.
5. The installer is unsigned by default; Windows SmartScreen may warn. Click "More info" → "Run anyway" if you trust the source.

## Windows desktop (portable)

- **Not produced by default.** To enable, add a `portable` target to `apps/windows-app/package.json` `build.win.target` before the tag push:
  ```json
  "win": { "target": [{ "target": "nsis", "arch": ["x64"] }, { "target": "portable", "arch": ["x64"] }] }
  ```
- Then the build produces `vip-yemen-desktop-6.36.0-rc.2-portable.exe`.

## Web / PWA

- No install needed. Open https://vi-p-yemen.vercel.app.
- The PWA can be added to the home screen from the browser.

## Rollback

- Android: install the previous APK over this one (same signing key allows downgrade only if versionCode is lower; otherwise uninstall first).
- Windows: uninstall via "Add or Remove Programs" then install the previous version.
- Web: Vercel keeps previous deployments; redeploy the prior commit.
- No database migration in this release; no SQL rollback needed.

## Verification after install

- Android: check version in app settings (should show 6.36.0) and verify signature SHA-256.
- Windows: check app version in "About".
- Web: check footer / version display.
- All platforms: confirm privacy policy loads (https://vi-p-yemen.vercel.app/privacy).
