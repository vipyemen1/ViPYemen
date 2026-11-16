# ViP Yemen — Signing, Ownership & Store Submission Record

**Package / Bundle ID:** `com.vip.yemen`  
**App name:** ViP Yemen  
**Owner / rights holder (as confirmed by repository owner):** Engineer Ali Darham Al-Dahan  
**Official contact:** ViPYemen1@outlook.com · WhatsApp +967711780999

---

## 1. App signing (Android)

Release signing must use a private, controlled key. Never commit signing passwords or private keystore material. Store and rotate credentials using protected CI secrets and verify every release signature before distribution.

## 2. iOS signing

iOS distribution requires an Apple Developer account, a valid distribution certificate, provisioning profile, and App Store Connect configuration. These credentials must remain private and be configured in Codemagic or GitHub Actions secrets.

## 3. Ownership / intellectual property

- Platform, brand, logo, copy, and source code rights are attributed to Engineer Ali Darham Al-Dahan, as confirmed by the repository owner.
- Third-party libraries, fonts, and assets remain subject to their own licenses; see `LICENSE` and package metadata.
- Privacy policies are published in `PRIVACY-POLICY.md` and `PRIVACY-POLICY-APP.md`; the public page is `/privacy-policy`.
- This repository statement records the owner's instruction and is not an independent legal verification or substitute for registration or store-account ownership records.

## 4. Store assets

| File | Used for |
|---|---|
| `store-graphics/feature-graphic-1024x500.png` | Google Play feature graphic |
| `store-graphics/icon-512.png` | Store listing icon |
| `store-graphics/screenshots/*.png` | Store screenshots |
| `public/icons/apple-touch-icon.png` | iOS/PWA touch icon |
| `store-listing.json` | Store listing copy (AR/EN) |
| `PRIVACY-POLICY-APP.md` | Store privacy policy text |
| `PUBLISHING-GUIDE.md` / `RELEASE-GUIDE.md` | Publishing guides |

## 5. Updates and release verification

- PWA updates are delivered through its service worker when a new build is deployed.
- Android updates must retain the app's established signing identity and use a valid increasing version code.
- iOS builds must be signed and submitted through the authorized Apple Developer account before App Store distribution.
- Every release should pass type checking, build checks, signature verification, and the relevant store policy review. A successful build alone does not guarantee store acceptance.
