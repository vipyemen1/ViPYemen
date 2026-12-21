# MIGRATION NOTES

Every database change is a numbered file in `supabase/migrations`. Files are applied in
name order and are never edited after they reach `main`.

## Apply order for v6.30.0

1. `20261205000000_v6280_init.sql`
2. `20261206000000_v6290_fix_profiles_schema_cache.sql`
3. `20261206010000_v6292_advertiser_contact_fields.sql`
4. `20261206020000_v6293_listing_lifecycle_dedupe.sql`
5. `20261207000000_v6294_legacy_listing_lifecycle_compat.sql`
6. `20261208000000_v6300_auto_ingest.sql`
7. `20261208000001_v6300_cleanup_listings.sql`
8. `20261209000000_v6301_listing_lifecycle.sql`
9. `20261214_v630_2fa_archive_indexes.sql`  ← new in v6.30.0

## New migration: 20261214_v630_2fa_archive_indexes.sql

Additive and idempotent: `create table if not exists`, `create or replace function`,
`drop policy if exists` before every `create policy`.

| Section | Contents |
| --- | --- |
| 1 | `admin_2fa`, `admin_audit_logs`, `admin_login_attempts`, admin-only RLS |
| 2 | base32 encode/decode, `admin_totp_verify` (RFC 6238 / SHA-1 / 6 digits / 30 s / ±1) |
| 3 | `admin_2fa_status`, `admin_2fa_setup`, `admin_2fa_enable`, `admin_2fa_verify`, `admin_2fa_disable` |
| 4 | `listings.user_id`, `idempotency_key`, owner policies, `archive_stale_listings(30)`, pg_cron 03:00 |
| 5 | Indexes and realtime publication for `listings` and `profiles` |

### Required dashboard steps

1. Enable the `pg_cron` extension once: Dashboard → Database → Extensions → `pg_cron`.
   The migration does not create it. The 03:00 job is scheduled only when it exists.
2. `pgcrypto` is created by the migration (`create extension if not exists pgcrypto`).
3. Confirm the admin account has `profiles.role = 'admin'` and `profiles.status = 'active'`.
   There is no `is_admin` column; `is_admin()` returns `role = 'admin' and status = 'active'`.

### How to apply

- Dashboard → SQL Editor: paste the file and run it, or
- Supabase CLI: `supabase db push` (or `supabase migration up` on a linked project).

### Verify after apply

```sql
select public.admin_2fa_status();
select public.archive_stale_listings(30);
select indexname from pg_indexes
 where schemaname = 'public'
   and indexname in ('listings_status_created_idx','listings_category_idx',
                     'listings_city_idx','listings_user_id_idx','profiles_role_idx');
```

## Migration: 20261220010000_v6308_remove_admin_2fa.sql (v6.30.8)

2FA/TOTP is removed from the admin app and web. This migration drops the
`admin_2fa` table and the 2FA-only functions (idempotent). The audit tables
`admin_audit_logs` and `admin_login_attempts` stay because other code uses them.

```sql
select to_regclass('public.admin_2fa'); -- expected null after apply
select proname from pg_proc
 where proname like 'admin_2fa_%' or proname = 'admin_totp_verify'; -- expected 0 rows
```

## Rules

- A fix is code + migration + test note + changelog entry. No silent fix.
- Next change gets a new file, for example `20261215_v6301_<topic>.sql`. Never overwrite.

## v6.30.9 — 20261221000000_v6309_ingest_pipeline.sql (NOT YET APPLIED to live; apply manually)

Applied locally in PGlite on 2026-12-20 (twice, idempotent; 18 checks passed). Not applied to production here.

| Section | Contents |
| --- | --- |
| 1 | Repair live drift: adds missing columns to listings, offers, ads, notifications, followups, job_applications, contracts, publishing_logs, finance, releases, email_campaigns, app_config; creates `orders`; adds `rejected` to listings status check; unique indexes on `source_url` and `dedupe_key`; `set_updated_at` trigger; `is_admin` / `is_active_admin` helpers |
| 2 | Ingest pipeline columns on `ingest_sources`, `ingest_logs`, `ingest_blocklist` |
| 3 | RLS: public reads active non-expired listings only; public inserts `pending_review` as `origin='user'` only; users read own rows; admins manage via `is_admin`/`is_active_admin`; `ingest_logs` admin read only, writes revoked from anon/authenticated, service_role all |
| 4 | `cleanup_listings_lifecycle()`: active expired -> expired; expired >7 days -> archived; archived >30 days -> deleted; rejected/blocked >7 days -> archived |
| 5 | Seeds 12 verified sources with proof fields; deactivates old base-URL seeds |
| 6 | Sets expiry 30/45/21 days on legacy active rows; archives legacy category-page garbage; adds `listings` to `supabase_realtime`; `notify pgrst, 'reload schema'` |

## v6.30.9 follow-up — 20261221010000_v6309_platform_cleanup.sql (NEW)

Consolidated periodic cleanup for free-plan protection. Idempotent.

| Section | Contents |
| --- | --- |
| 1 | `cleanup_platform_lifecycle(p_warehouse_days default 180)`: deletes `ingest_logs` older than 30 days |
| 2 | Prunes every `public_cache` generation except the newest per kind |
| 3 | Deletes `event_warehouse` rows older than `p_warehouse_days` (default 180) |
| 4 | Calls `cleanup_listings_lifecycle()` (expire -> archive -> delete) |
| 5 | Calls `cleanup_ads_offers_lifecycle()` (archived ads/offers after 7 days) |

### Scheduling

- GitHub Actions workflow `.github/workflows/auto-cleanup-platform.yml` runs daily at 02:00 UTC and on `workflow_dispatch`.
- It calls `scripts/cleanup-platform.mjs`, which invokes `public.cleanup_platform_lifecycle()` with `WAREHOUSE_RETENTION_DAYS` (default 180).
- Existing `auto-cleanup-lifecycle.yml` (every 30 min) still calls `cleanup_ads_offers_lifecycle()`.
- Existing `auto-ingest-cron.yml` (every 6 hours) runs `cleanup_listings_lifecycle()` inside auto-ingest.
- Retention is bounded to protect the free plan: ingest_logs 30 days, ads/offers archived 7 days, event_warehouse 180 days, public_cache newest generation only.

## v6.30.10 — 20261221020000_v6310_channel_anonymity.sql (apply manually after v6.30.9 migrations)

Additive and idempotent (safe to run twice).

| Section | Contents |
| --- | --- |
| 1 | `normalize_telegram_chat_id(text)`: trims, lowercases `@username`, parses `t.me` links, turns a positive id that starts with `100` into a negative id (`100441201882` → `-100441201882`) |
| 2 | Fixes existing stored rows in `app_config` for keys matching `telegram`/`channel` (`telegram_channel`, `telegram_keys`, ...): normalizes `chat_id`, `chatId`, `channel_id`, `channelId`, `chat_ids`, `chatIds` |
| 3 | Seeds `app_config` key `anonymity` with `enabled=true, hide_source_name=true, hide_source_url=true, display_label='مصدر موثوق'` (keeps existing custom values) |
| 4 | Adds `notifications.status` (default `sent`) and `notifications.updated_at` if missing |

Apply steps:
1. SQL Editor: paste `supabase/migrations/20261221020000_v6310_channel_anonymity.sql` and run.
2. Run `notify pgrst, 'reload schema';`.
3. Verify:
```sql
select public.normalize_telegram_chat_id('100441201882'); -- expected -100441201882
select key, value from public.app_config where key in ('anonymity','telegram_channel');
```
4. Redeploy edge functions: `telegram-admin` and `auto-ingest` (they normalize channel ids on read/save and add `saveTelegram` / `sendTest` checks).

Local PGlite test: `node scripts/test-v6310-db.mjs` (19 checks PASS). Telegram simulation: `node scripts/test-v6310-telegram.mjs` (19 checks PASS).

## v6.31.0 — 20261222000000_v6311_integrated_system.sql (apply manually after v6.31.0 prerequisite: v6.30.9 + v6.30.10)

Additive and idempotent (safe to run twice).

| Section | Contents |
| --- | --- |
| 1 | `system_jobs` (job queue: dedupe_key unique, attempts/max_attempts, run_at, locked_*, last_error, result) + `automation_runs` (run log). RPCs: `enqueue_system_job`, `claim_system_jobs` (atomic `FOR UPDATE SKIP LOCKED` + stale reclaim), `complete_system_job`, `fail_system_job` (backoff, dead-letter), `record_automation_run`, `run_cleanup_now` |
| 2 | Lifecycle trigger `trg_listing_lifecycle` on `listings`: pending_review insert -> admin notification; active -> «تم نشر إعلانك» notification (once) + one `telegram_publish` job (dedupe `telegram:listing:<id>`); rejected/blocked -> user notification with the reason |
| 3 | Audit trigger `trg_audit_*` on listings, offers, ads, contracts, requests, operations, app_config, ingest_sources, notifications, email_campaigns, profiles -> `admin_audit_logs` |
| 4 | Notifications RLS: read for `target_type='all'` or `target_user_id = auth.uid()` or admin; insert/update/delete admin only |
| 5 | Realtime publication + `replica identity full` for 17 key tables (per-table exception handling if the publication is absent) |
| 6 | `system_health()` returns components array (database, realtime, telegram, sources, automation) with green/amber/red, queue counts, failed jobs, per-run latest rows, errors feed, audit list |
| 7 | Grants: queue RPCs to service_role only; `system_health()` / `run_cleanup_now()` to authenticated + service_role; pg_cron cleanup every 10 minutes when pg_cron exists |

Apply steps:
1. SQL Editor: paste `supabase/migrations/20261222000000_v6311_integrated_system.sql` and run.
2. Run `notify pgrst, 'reload schema';`.
3. Deploy `automation-worker` and redeploy `auto-ingest` and `telegram-admin` (`--no-verify-jwt`).
4. Verify `select public.system_health();` and run `.github/workflows/automation-worker.yml` once manually.

Local tests: `node scripts/test-v6311-db.mjs` (35 PASS), `node scripts/test-v6311-integration.mjs` (18 PASS).

## Apply order for v6.31.x (pending from v6.30.8)

Apply the following files in this exact order (all idempotent):

1. `20261221000000_v6309_ingest_pipeline.sql`
2. `20261221010000_v6309_platform_cleanup.sql`
3. `20261221020000_v6310_channel_anonymity.sql`
4. `20261222000000_v6311_integrated_system.sql`  (tag v6311 = release series 6.31, shipped in 6.31.0)
5. `20261223000000_v6311_quality_gate.sql`       (tag v6311, new in 6.31.1)

The `v6311` tag is the 6.31 series tag, not "6.31.0 only". Apply by filename order.
Unified runbook: `release/v6.31.1/RUNBOOK_V6.31.1.md`.
