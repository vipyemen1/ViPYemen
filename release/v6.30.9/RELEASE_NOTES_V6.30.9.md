# ViP Yemen v6.30.9 — Release Notes (2026-12-20)

Version name: **6.30.9** · versionCode: **6301009** (web, admin app, user app)
Packages: `com.vipyemen.admin` (admin) · `com.vip.yemen` (user)

## What changed

### Phase 1 — admin contracts, listing path, Telegram
- **Admin actions fixed on web and admin app.** Root cause: `api.ts` returned `"module:fn"` but the shim dispatch split only on `.`, so every module handler returned `NOT_HANDLED`. Fixed in `src/lib/backendShim.ts` and `supabase/functions/telegram-admin/index.ts` (split on `[.:]`).
- **One contract per action, automated check.** Added `config/admin-contracts.json` and `scripts/check-admin-contracts.mjs`. It fails the build if a used admin action has no contract, no real handler, a stub, or a missing response key. Result: 137 used / 137 handled / 0 missing / 0 dead buttons. Full table: `release/v6.30.9/PHASE1_INVENTORY.md`.
- **Dead buttons removed** (no backend existed): Team access card, Video publish card, resend email, notify buttons, start campaign, send email test, cleanup orphans, YouTube key save, Facebook/WhatsApp connect.
- **User listing path fixed.** Root cause: `submissions.submit` used `.insert().select()` but public users have no SELECT policy for their pending row, so INSERT RETURNING failed under RLS. Now the client generates the UUID and inserts without `.select()`. Row goes in as `pending_review`; admin review lists it immediately; accept publishes it in its section and sends it to Telegram; reject sets `rejected` (removed from public); delete removes it.
- **Admin app parity.** `ListingsScreen` accepts with 30/45/21-day expiry and calls `telegram-admin.publishListing`; `AutoIngestScreen` shows Telegram health (channel name, bot admin?, last success, last error), approves/rejects/deletes pending items (approve also publishes to Telegram), and blocklist add/remove works.
- **Telegram health is real.** `getChannelHealth` calls `getChat` and `getChatMember` and shows real channel name, bot admin status, last success and last error text. `publishListing` sends the unified Arabic message with the mandatory «عرض المصدر الأصلي» button, saves `telegram_message_id`, and never sends twice.
- **Control panel shape.** `controlPanel.getControlPanel` now returns `totals`, `rates`, `notices`, `automation` (with `recentEvents`), `policy`, `timeline`, `byCategory`, `generatedAt`. Legacy admin sources UI rewritten for the real `ingest.status` contract.

### Phase 2 — approved ingest sources (RSS / sitemap / official API only)
- `supabase/functions/auto-ingest/index.ts` rewritten: 12-host allowlist, banned hosts rejected, RSS/sitemap/sitemap-index/API JSON only (no scraping), blocklist -> `blocked`, mixed markets classified by words + URL path (unclear -> `pending_review`), title max 120, reworded summary max 280, phone numbers stripped, no images imported, expiry 30/45/21 days by section, max 20 new per source per run, strict dedupe (`dedupe_key` unique + `source_url` unique), `ingest_logs` with counts and `telegram_posted`/`telegram_errors`, lifecycle cleanup (expire -> archive -> delete), Telegram once per active new listing.
- Cron: `.github/workflows/auto-ingest-cron.yml` runs every 6 hours (`0 */6 * * *`). Needs GitHub secret `SUPABASE_SERVICE_ROLE_KEY`.
- Source proof table (probed 2026-12-20):

| Source | Section | Feed / sitemap URL used | HTTP | Items | Status | Reason / note |
|--------|---------|-------------------------|------|-------|--------|---------------|
| yemenhr.com | jobs | `https://yemenhr.com/sitemap.xml` | 500 | 0 | INACTIVE | No official RSS; sitemap returns HTTP 500. |
| yemenhrportal.com | jobs | `https://yemenhrportal.com/feed` | 200 | 6 | ACTIVE | Official RSS link on homepage. |
| cpfyemen.com | jobs | `https://www.cpfyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |
| al-yemen.com | jobs | `https://al-yemen.com/index.xml` | 200 | 11 | ACTIVE | Official RSS link on homepage. |
| hrajye.com | e_marketing | `https://hrajye.com/sitemap_opportunities.xml` | 200 | 35 | ACTIVE (mixed) | Official sitemap index. Classified by words + URL path; unclear -> `pending_review`. |
| alharajyemen.com | e_marketing | `https://alharajyemen.com/sitemap.xml` | 200 | 5 | ACTIVE (mixed) | robots.txt lists sitemap. |
| ye.opensooq.com | e_marketing | `https://ye.opensooq.com/sitemap/ye/ar-posts1.xml` | 200 | 11013 | ACTIVE (mixed) | Country sitemap index -> ar-posts1.xml. |
| sakank.com | real_estate | `https://sakank.com/sitemap-properties.xml` | 200 | 190 | ACTIVE | robots.txt -> sitemap.xml -> sitemap-properties.xml. |
| ye.alaqarya.com | real_estate | `https://ye.alaqarya.com/sitemap.xml` | 200 | 16 | ACTIVE | Sitemap HTTP 200. |
| aqaralyemen.com | real_estate | `https://aqaralyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |
| sanaaonline.net | real_estate | `https://sanaaonline.net/rss.xml` | 200 | 25 | ACTIVE | Official RSS/Atom link on homepage. |
| mazyemen.com | real_estate | `https://mazyemen.com/` | 404 | 0 | INACTIVE | No official feed/sitemap (HTTP 404). |

Probe date: 2026-12-20. Blocked hosts: Facebook, Instagram, WhatsApp, Telegram, facebook.com, play.google.com, apps.apple.com, linktr.ee. No scraping; RSS/sitemap/API only.

### Phase 3 — sections and admin
- User sections (web `SectionPage.tsx`, native `CategoryScreen.tsx`) show only active, non-expired listings for their own category, with text search, governorate filter, Pull-to-Refresh (native) and Realtime. Every listing with `source_url` shows «عرض المصدر الأصلي» (`SubmissionCard`, `RealEstateCard`, `JobCard`, native `ListingCard`).
- Admin web and admin app use the same tables and the same Edge actions. New migration repairs schema drift, adds RLS, seeds the 12 sources and cleans legacy garbage rows (title `jobs`, category pages with URL ending `/`, etc.).

### Database migration
- `supabase/migrations/20261221000000_v6309_ingest_pipeline.sql` — **NOT YET APPLIED to production. Apply manually** (see `SUPABASE_MIGRATIONS.md`). Tested locally in PGlite: applied twice, 18 checks passed.

### Not changed
- No 2FA/TOTP was added. Real OS biometric lock is unchanged.
- Migration `20261220010000_v6308_remove_admin_2fa.sql` from v6.30.8: per v6.30.8 release status it was applied. If it is not applied on live, apply it before the v6.30.9 migration.

## Known issues / not verified here
- Live production was **not** changed from this workspace: no Supabase service-role/admin login, no Telegram token, no Android device. Live apply, deploy, admin flows, real ingest run, Telegram message IDs and APK install are **NOT TESTED** here and must be verified after applying the migration and pushing.
- Real estate ads, Telegram delivery to the real channel, and e-marketing still need a live check with real credentials (see `TEST_RESULTS_V6.30.9.md`).

## Install / upgrade
See `INSTALL_AND_ROLLBACK.md`. Order: back up Supabase -> apply migration -> deploy Edge functions -> push web -> install APKs -> check Telegram health in admin -> run manual ingest -> verify.
