# Signing certificate — v6.36.0-rc.2

## Android (single fingerprint for APK and AAB)

All Android builds (user app `com.vip.yemen` and admin app `com.vipyemen.admin`) are signed with the **same** key. The fingerprint is identical for APK and AAB.

| Item | Value |
|---|---|
| Keystore file | `android/keystore/vipyemen-release.p12` |
| Store type | PKCS12 |
| Key alias | `vipyemen` |
| Key size / algorithm | RSA 3072 / SHA-256withRSA |
| Valid until | 23 Jan 2054 |
| Certificate subject | `C=YE, ST=Sanaa, L=Sanaa, O=ViP Yemen, OU=Mobile Development, CN=ViP Yemen, emailAddress=ViPYemen1@outlook.com` |
| SHA-256 fingerprint | `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B` |
| SHA-1 fingerprint | `C6F7D4A709771EDC9BB190A6CB6E5B2955BD113F` |

This is the "single fingerprint" for the whole release: APK and AAB share it.

### Verify an APK

```bash
keytool -printcert -jarfile vip-yemen-native.apk
apksigner verify --print-certs vip-yemen-native.apk
```

Expected SHA-256: `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`

### Verify an AAB

```bash
keytool -printcert -jarfile vip-yemen-native-android-6.36.0.aab
jarsigner -verify vip-yemen-native-android-6.36.0.aab
```

### CI verification

The `android` job in `release.yml` runs `apksigner verify` and compares the SHA-256 against the expected value `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`. The build fails if they differ.

## Windows desktop

- No signing certificate is configured by default (unsigned).
- If the owner provides a code-signing certificate, the SHA-256 of that certificate should be recorded here after the first signed build.

## iOS

- No signing certificate available (blocked). See `BLOCKERS.md`.

## Reference

- Full signing record: `SIGNING-AND-OWNERSHIP.md`.
- Secrets setup: `SECRETS-SETUP.md`.
- Google Play upload: `PLAY-UPLOAD-GUIDE.md`.
- iOS upload: `IOS-UPLOAD-GUIDE.md` / `IOS-APPSTORE-GUIDE.md`.
