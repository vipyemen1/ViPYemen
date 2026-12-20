# Supabase migrations — v6.30.9

Run order for this release:

| Order | File | Status | What it does |
|-------|------|--------|--------------|
| 1 | `supabase/migrations/20261221000000_v6309_ingest_pipeline.sql` | **NOT YET APPLIED — APPLY MANUALLY** | Repairs live schema drift (missing columns on listings/offers/ads/notifications/followups/job_applications/contracts/publishing_logs/finance/releases/email_campaigns/app_config; creates `orders`); adds lifecycle/review/Telegram columns to `listings`; adds `rejected` to the status check; writes RLS policies (public reads active non-expired only, public submits `pending_review` only, admin manages, ingest logs admin-read only with write revoked from anon/authenticated); creates `cleanup_listings_lifecycle()`; seeds 12 verified sources with proof data; deactivates old bad seed URLs; sets expiry 30/45/21 days on legacy active rows; archives category-page garbage rows; adds `listings` to realtime; notifies PostgREST to reload schema. Idempotent. |

- Earlier migrations (up to `20261220010000_v6308_remove_admin_2fa.sql`) are from prior releases.
- `20261221000000_v6309_ingest_pipeline.sql` was tested locally in PGlite (Postgres) on 2026-12-20: applied twice without error, 18 checks passed (columns, seeds, RLS, lifecycle, listing path). It was **not** applied to live production here because this workspace has no service-role/SQL access.
- PGlite test omits only `create extension if not exists pgcrypto` (PGlite does not ship pgcrypto; `gen_random_uuid()` is built in). Production Supabase has pgcrypto.

Apply in Supabase SQL Editor (or `supabase db push`), then verify:

```sql
select count(*) from public.ingest_sources;                    -- expected 12
select count(*) from public.ingest_sources where is_active;     -- expected 8
select count(*) from public.ingest_sources where not is_active and inactive_reason is not null; -- expected 4
select to_regclass('public.orders');                            -- expected orders
select column_name from information_schema.columns
 where table_name = 'listings' and column_name in ('dedupe_key','expires_at','telegram_message_id','updated_at','fields'); -- 5 rows
```

## Edge functions to deploy (after applying the migration)
- `auto-ingest` — rewritten (allowlist, RSS/sitemap/API, classification, blocklist, dedupe, 20/source, expiry 30/45/21, lifecycle cleanup, Telegram once per active new listing, `ingest_logs`).
- `telegram-admin` — action normalization, `publishListing`, real `getChat`/`getChatMember` health, health recording.

Deploy workflows use GitHub secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` (`auto-ingest` workflow) / hardcoded ref `yubjinfqrrikxpcuwdum` (`telegram-admin`). Edge function environment must have `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `SUPABASE_SERVICE_ROLE_KEY` in Supabase Dashboard → Edge Functions → Secrets. Cron workflow `.github/workflows/auto-ingest-cron.yml` needs GitHub secret `SUPABASE_SERVICE_ROLE_KEY`.
