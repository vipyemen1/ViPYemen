# Google Play Upload Guide — v6.30.3-FULL

Use this guide to upload the Android App Bundle (AAB) files to Google Play.
This release does not create a new app version.

## Apps and fixed IDs

| App | Package name | AAB file | versionName | versionCode |
|---|---|---|---|---|
| User | `com.vip.yemen` | `ViPYemen-User-v6.30.3.aab` | `6.30.3` | `6301001` |
| Admin | `com.vipyemen.admin` | `ViPYemen-Admin-v6.30.3.aab` | `6.30.3` | `6301001` |

Signing certificate (same for both AABs and both old APKs):

- SHA1: `C6F7D4A709771EDC9BB190A6CB6E5B2955BD113F`
- SHA256: `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`
- Keystore alias: `vipyemen`

Do not change the package names, versionName, versionCode, or signing key.

## Before upload

1. Download the AAB from release `v6.30.3-FULL`.
2. Check the file SHA256 against `CHECKSUMS.txt`.
3. Optional: inspect the AAB before upload:

```bash
keytool -printcert -jarfile ViPYemen-User-v6.30.3.aab
jarsigner -verify ViPYemen-User-v6.30.3.aab
java -jar bundletool-all.jar dump manifest --bundle=ViPYemen-User-v6.30.3.aab
```

Confirm package `com.vip.yemen`, versionName `6.30.3`, versionCode `6301001`,
and fingerprint `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`.

Do the same checks for `ViPYemen-Admin-v6.30.3.aab` with package
`com.vipyemen.admin`.

## Upload to Google Play Console

1. Open Google Play Console and select the app.
   - User app: `com.vip.yemen`
   - Admin app: `com.vipyemen.admin` (internal use only)
2. Go to **Testing → Internal testing** and create a new release.
3. Upload the AAB:
   - User app: `ViPYemen-User-v6.30.3.aab`
   - Admin app: `ViPYemen-Admin-v6.30.3.aab`
4. Check that Play Console shows versionCode `6301001`.
5. Add release notes if needed, save, review, and roll out to internal testing.
6. Test the install from the Play internal testing link before wider rollout.

## Important rules

- Upload the AAB only when Play Console asks for an Android App Bundle.
- Keep the APK files as backup. Do not upload APKs when the console requires an AAB.
- Do not create a new keystore. This AAB uses the existing official key.
- If Play App Signing is enabled, the upload key must be the same official key
  with the fingerprint above.
- Do not create version `6.30.4`.
- Do not delete or change the old releases `v6.30.3-hotfix1` and
  `v6.30.3-hotfix1-aab`.
