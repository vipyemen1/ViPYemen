# Android Signing — ViP Yemen

This folder is the local home of the **stable project signing keystore** used for
every release. The keystore file is **not tracked in git** and is listed in
`.gitignore`; it must never be committed.

## Why this matters
When every build is signed with a different key, Android refuses to install a
new version over an old one ("app not installed" / signature mismatch) and the
user is forced to uninstall first. One stable key enables **seamless automatic
upgrades** and keeps APKPure uploads compatible. The key is intentionally **not
rotated** (owner decision): same package, same fingerprint, same signature.

## Files
| File | Purpose |
|---|---|
| `vipyemen-release.p12` | PKCS12 keystore (RSA 3072, self-signed, valid until 2054) — local only, never tracked |
| `../keystore.properties` | Local build config — ignored by git, never tracked |
| subject | `C=YE, ST=Sanaa, L=Sanaa, O=ViP Yemen, OU=Mobile Development, CN=ViP Yemen` |
| alias | `vipyemen` |
| SHA-256 fingerprint | `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B` |
| SHA-256 fingerprint (colon form) | `FD:AE:0D:25:93:F7:96:46:DD:07:7C:23:52:D1:68:2C:BE:9F:CC:3D:27:17:2A:6D:8E:F9:15:3E:A7:65:F4:8B` |

## How CI signs
1. CI restores the keystore **only** from GitHub Secrets (`ANDROID_KEYSTORE_B64`).
2. Passwords and alias come from Secrets (`STOREPASSWORD` / `KEYPASSWORD`, `KEYALIAS`).
3. There is **no fallback to a file in the repository**.
4. The pre-publish gate (`verify-apk.sh`) fails the build if the APK certificate
   SHA-256 differs from the pinned fingerprint above (main app and admin app).

## Security note
The signing secret should exist only in GitHub Secrets and the owner's vault.
Verify any build's signature locally:
```bash
apksigner verify --print-certs app-release.apk   # must show FDAE0D25...F48B
```
