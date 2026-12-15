# APKPure + Uptodown upload — ViP Yemen v6.30.3

Android only. No Google Play upload and no iOS files in this package.

## Files in this folder

| File | Use |
|---|---|
| `icon-512.png` | App icon (512×512) |
| `feature-graphic-1024x500.png` | Feature graphic (1024×500) |
| `screenshots/user/` | User app screenshots |
| `screenshots/admin/` | Admin app screenshots |
| `listing-ar.txt` | Arabic store text |
| `listing-en.txt` | English store text |
| `privacy-policy.html` | Privacy policy page |
| `PRIVACY_POLICY.md` | Privacy policy source |
| `TERMS.md` | Terms of use |
| `DATA_SAFETY.md` | Data safety answers |

APKs come from the GitHub release `v6.30.3`:

- User: `vip-yemen-user-v6.30.3.apk` (package `com.vip.yemen`)
- Admin: `vip-yemen-admin-v6.30.3.apk` (package `com.vipyemen.admin`)
- Checksums: `SHA256SUMS.txt`

## Privacy URL (use it in both store forms)

https://vipyemen1.github.io/ViPYemen/privacy-policy.html

## APKPure

1. Sign in at https://apkpure.com/developer and choose **Upload APK**.
2. Upload `vip-yemen-user-v6.30.3.apk`. Wait for the package scan.
3. Version name `6.30.3`, version code `6301000`.
4. Paste the Arabic text from `listing-ar.txt` and the English text from `listing-en.txt`.
5. Upload `icon-512.png`, `feature-graphic-1024x500.png` and the user screenshots.
6. Set the privacy policy URL above.
7. Submit for review.
8. Repeat the same steps for `vip-yemen-admin-v6.30.3.apk` as a second app (`com.vipyemen.admin`), or upload it only as an internal build if APKPure asks for a public listing.

## Uptodown

1. Sign in at https://uptodown.com/developers and choose **Upload app**.
2. Upload the same APK file and fill the version fields.
3. Add the listing text, icon, feature graphic and screenshots.
4. Set the privacy policy URL above.
5. Submit.

## Checks before upload

```bash
sha256sum -c SHA256SUMS.txt
```

The two APKs must show:

- versionName `6.30.3`
- versionCode `6301000`
- the official signing certificate (user SHA-256 `FDAE0D25…5F48B`, admin SHA-256 `FAC61745…1033B9C`)
