# ViP Yemen v6.36.0-rc.2 — Release Notes

**Tag**: `v6.36.0-rc.2` (release candidate — not the golden v7.0.0)
**Date**: 2026-12-26
**Core version**: 6.36.0 · versionCode 6360000
**Packages**: `com.vip.yemen` (user) · `com.vipyemen.admin` (admin) · `com.vipyemen.desktop`

## Summary

This release candidate packages the v6.36.0 work (quality-gate calibration, moderation migration draft, v6.37.0–v6.40.1 improvements) into a signed, documented release bundle. It is an rc; v7.0.0 remains blocked.

## Included since v6.32.0

- Quality gate (v6.33.0–v6.36.0): mandatory 5-condition gate for auto-ingest; Arabic descriptive title check; per-category price ranges; real-estate strict 8-criteria standard.
- v6.34.1: applied gate to Sana'a Online (20 published) and Sakank (1 published).
- v6.36.0: calibrated price ranges (furniture, cars, electronics, services, real estate rent/sale); currency set to null when price is missing.
- v6.37.0: near-duplicate detection (same phone + price within 5% + title/description similarity); new Telegram message format.
- v6.38.0: sitemap auto-generation; Sakank extraction fixes (area, phone, date, currency).
- v6.39.0: jobs sources (HR Yemen, Bab Al-Yemen) and report.
- v6.40.0: Alaqarya sync (10 fetched, 2 published, 8 pending_review for missing images); moderation SQL executed (HTTP 201); cleanup dry-run.
- v6.40.1: moderation guard fix (admin fields blocked for users, HTTP 400; title update HTTP 200; service_role HTTP 200).

## What is in this release

- Android: signed APK (direct download) + signed AAB (Play Store) for user and admin apps.
- Windows: NSIS installer (x64). Portable build available on request.
- Web / PWA: built and deployed to Vercel.
- Source archive and store screenshots.

## What is NOT in this release

- iOS IPA (blocked — no Apple Developer data). See `BLOCKERS.md`.
- Windows portable build (optional, not configured by default). See `INSTALL_GUIDE.md`.
- No new SQL migration in this release package (moderation migration already executed in v6.40.0/v6.40.1).

## Signing

- Android APK and AAB share one fingerprint: `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`.
- Windows: unsigned by default.
- iOS: not applicable (blocked).

## Privacy and terms

- Privacy policy: https://vi-p-yemen.vercel.app/privacy
- Terms: https://vi-p-yemen.vercel.app/terms
- Data deletion: https://vi-p-yemen.vercel.app/data-deletion

## Known limitations

- iOS app not available.
- Windows installer unsigned (SmartScreen warning).
- Windows portable not built by default.
- v7.0.0 not released (blocked by owner decision).

## Verification

- Android: verify APK signature SHA-256 against `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`.
- All files: check `SHA256SUMS.txt`.
- Web: confirm privacy policy loads (HTTP 200).

## Credits

- Owner: Eng. Ali Al-Dahan — VIP Yemen.
- Contact: ViPYemen1@outlook.com · WhatsApp +967 711 780 999.
- License: SEE LICENSE IN LICENSE.
