# Test results — v6.30.9

Status: **PASS** (ran here), **FAIL** (ran and failed), **NOT TESTED** (cannot run here / needs live credentials or real device).
All local runs: 2026-12-20, workspace `/workspace/chats/48894e5c3a6fdbac4c654364`.

## A. Local automated checks
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 1 | Contract check: `node scripts/check-admin-contracts.mjs` | PASS | 137 used, 137 in registry, 0 missing, 0 dead, response keys present, exit 0 |
| 2 | Coverage/dead buttons: `node scripts/check-admin-api-coverage.mjs --strict` | PASS | 137 used / 137 handled / 0 missing / 0 dead, exit 0 |
| 3 | Web build: `npm run build` (runs contract + coverage + tsc -b + vite build + routes) | PASS | exit 0, dist built, 17 routes + 404 generated |
| 4 | Store check: `npm run store:check` | PASS | 6.30.9 / 6301009 matches |
| 5 | Anonymity guard: `npm run guard:anonymity` | PASS | exit 0 (script skips: legacy Convex files removed) |
| 6 | Trusted sources guard: `npm run sources:check` | PASS | exit 0 (script skips: migrated to Supabase) |
| 7 | Edge function syntax: esbuild bundle of `telegram-admin/index.ts` and `auto-ingest/index.ts` | PASS | bundles built (18.3 kB / 23.1 kB); Deno runtime itself NOT TESTED |
| 8 | Admin app JS syntax: esbuild on all `apps/admin-app/screens/*.js` + `App.js` | PASS | all parse |
| 9 | Admin app TypeScript | NOT TESTED | `apps/admin-app` has no local tsconfig/deps installed; JS syntax checked only |
| 10 | User app TypeScript: `cd native && npx tsc --noEmit` | FAIL (environment) | native deps not installed (`expo/tsconfig.base`, react-native, etc. missing). Not a code failure. Native TS compiler not run here. |
| 11 | Migration DB test: `node scripts/test-v6309-db.mjs` (PGlite) | PASS | 18/18 checks: migration twice, 12 sources (8 active / 4 inactive with reason), missing columns, orders table, expiry on legacy rows, garbage archived, lifecycle expire/archive/delete, anon submit pending, anon cannot insert active, anon cannot read pending or ingest_logs, admin sees pending immediately, admin reads sources, accepted visible to anon, rejected disappears, deleted removed, non-admin cannot read pending. PGlite run replaces `create extension pgcrypto` with a comment (built-in `gen_random_uuid`); production has pgcrypto. |
| 12 | Version consistency (package/lock/native/admin app/store/version.ts) | PASS | 6.30.9 / 6301009 |

## B. Source proof (probed 2026-12-20)
| Source | Section | Feed / sitemap URL used | HTTP | Items | Status | Reason / note |
|--------|---------|-------------------------|------|-------|--------|---------------|
| yemenhr.com | jobs | `https://yemenhr.com/sitemap.xml` | 500 | 0 | INACTIVE | No official RSS; sitemap HTTP 500. |
| yemenhrportal.com | jobs | `https://yemenhrportal.com/feed` | 200 | 6 | ACTIVE | Official RSS link on homepage. |
| cpfyemen.com | jobs | `https://www.cpfyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |
| al-yemen.com | jobs | `https://al-yemen.com/index.xml` | 200 | 11 | ACTIVE | Official RSS link on homepage. |
| hrajye.com | e_marketing | `https://hrajye.com/sitemap_opportunities.xml` | 200 | 35 | ACTIVE (mixed) | Official sitemap index. |
| alharajyemen.com | e_marketing | `https://alharajyemen.com/sitemap.xml` | 200 | 5 | ACTIVE (mixed) | robots.txt lists sitemap. |
| ye.opensooq.com | e_marketing | `https://ye.opensooq.com/sitemap/ye/ar-posts1.xml` | 200 | 11013 | ACTIVE (mixed) | Country sitemap index -> ar-posts1.xml. |
| sakank.com | real_estate | `https://sakank.com/sitemap-properties.xml` | 200 | 190 | ACTIVE | robots.txt -> sitemap.xml -> sitemap-properties.xml. |
| ye.alaqarya.com | real_estate | `https://ye.alaqarya.com/sitemap.xml` | 200 | 16 | ACTIVE | Sitemap HTTP 200. |
| aqaralyemen.com | real_estate | `https://aqaralyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |
| sanaaonline.net | real_estate | `https://sanaaonline.net/rss.xml` | 200 | 25 | ACTIVE | Official RSS/Atom link on homepage. |
| mazyemen.com | real_estate | `https://mazyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |

## C. Phase 1 acceptance — live / admin / Telegram / ingest / device
These require live Supabase SQL/service access, admin login, Telegram token and a real Android device. This workspace has none of them (only the public anon key). They were **NOT TESTED** here.

| # | Acceptance item | Result | Why / how to test |
|---|-----------------|--------|-------------------|
| 1 | Apply `20261221000000_v6309_ingest_pipeline.sql` on live Supabase | **NOT TESTED — TO APPLY MANUALLY** | no live SQL access here; live check on 2026-12-20: REST `/rest/v1/orders` returns HTTP 404 PGRST205, so the migration is not applied yet. |
| 2 | Deploy `auto-ingest` + `telegram-admin` to live Supabase | **PASS (deployed)** | GitHub Actions runs 50671188936 and 50671188948 completed `success`; live endpoints return HTTP 401 for anon (not 404). Runtime with real Telegram token still NOT TESTED. |
| 3 | Web deploy shows v6.30.9 | **FAIL (Vercel still serves v6.30.8)** | `https://vi-p-yemen.vercel.app` still returned `assets/index-eLSOHUPj.js` with `6.30.8` (age ~19h) after the push; Vercel did not build `8b9071b` during this run. The 6.30.9 web build is in the release asset `vip-yemen-web-pwa-v6.30.9.zip`. Redeploy Vercel from `main` in the dashboard or with the Vercel CLI. |
| 4 | Full action inventory tested one by one with written result | **NOT TESTED (live)** | static contract check PASS; live test needs admin login. Inventory table in `PHASE1_INVENTORY.md` is the checklist. |
| 5 | Every admin task works on web | **NOT TESTED** | needs live admin login |
| 6 | Every admin task works on admin app | **NOT TESTED** | needs signed APK + real device + admin login |
| 7 | User submit -> `pending_review` row -> appears in admin review (web+app) | **NOT TESTED (live)** | logic PASS in PGlite test; live needs web/admin app |
| 8 | Accept -> publishes in user section + Telegram -> Telegram message ID saved | **NOT TESTED (live)** | Telegram must be configured (bot admin in channel); PGlite test covers accept visibility in DB only |
| 9 | Second listing rejected -> disappears; third deleted -> gone | **PASS in PGlite / NOT TESTED live** | DB path PASS locally |
| 10 | Listing edit reflects in admin + user screen | **NOT TESTED** | needs live login |
| 11 | Telegram `getChat`/`getChatMember`: real channel name, bot admin?, last success, last error | **NOT TESTED** | needs real `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHANNEL_ID`; code path present in `telegram-admin` |
| 12 | Telegram config fixed in Secrets only | **NOT TESTED** | user must set secrets in Supabase Dashboard (not in code, not in this repo) |
| 13 | Ingest real run: `ingest_logs` counts, one listing per section placed correctly, sent to Telegram | **NOT TESTED** | needs migration applied + functions deployed + service role + Telegram; source URLs confirmed by HTTP probe only |
| 14 | Rerun ingest: no duplicates | **NOT TESTED (live)** | dedupe logic in code + unique indexes in migration; needs live run |
| 15 | Blocked keyword -> `blocked`, not published | **PASS in code / NOT TESTED live** | blocklist logic present; live run needed |
| 16 | Mixed markets: classified by words + path; unclear -> `pending_review` | **PASS in code / NOT TESTED live** | logic present; live run needed |
| 17 | User section shows only own category active+unexpired, search, governorate filter, Pull-to-Refresh, Realtime | **NOT TESTED** | web build passes; UI not viewed in browser here; native tsc not run |
| 18 | «عرض المصدر الأصلي» button on cards/web and native | **NOT TESTED** | code present, UI not viewed |
| 19 | Signed admin APK v6.30.9 installed and opened | **NOT TESTED (APK built)** | release workflow run 50671322568 success, signature verified in CI; asset `vip-yemen-admin-v6.30.9.apk` (66.4 MB) downloaded to `release-package/v6.30.9`; needs device |
| 20 | Signed user APK v6.30.9 installed and opened | **NOT TESTED (APK built)** | release workflow run 50671322568 success, signature verified in CI; asset `vip-yemen-native.apk` (55.1 MB) downloaded to `release-package/v6.30.9`; needs device |
| 21 | No 2FA/TOTP added; biometric lock unchanged | PASS (source) | no new 2FA code; native biometric code untouched |

## D. Known open issues
- Live verification of all section C items is pending.
- Real estate ads, e-marketing, and Telegram delivery need live confirmation.

## E. Release and deployment facts observed
- GitHub release `v6.30.9` published 2026-12-20T19:57:42Z from commit `8b9071b4ef6a69573ea56b402e2c0aeceed78e01`, 51 assets.
- SHA256 verification of downloaded assets: 49/49 present files OK against release `SHA256SUMS.txt`; the manifest line for `README-تشغيل.md` has no matching asset in the release (not uploaded) — all binaries, APKs, AABs, web zip, source zip passed.
- `auto-ingest` and `telegram-admin` deploy workflows: success. Edge endpoints answer HTTP 401 to anon requests (deployed and protected).
- Vercel production `https://vi-p-yemen.vercel.app`: still `6.30.8` at time of test — needs manual redeploy/project check.
