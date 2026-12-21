# ViP Yemen v6.31.0 — Release Notes

Date: 2026-12-22
Version: 6.31.0 / versionCode 6310000 (user + admin)
Migration: `supabase/migrations/20261222000000_v6311_integrated_system.sql`
Edge functions: `automation-worker` (new), `auto-ingest` (updated), `telegram-admin` (from v6.30.10)

## What changed

1. **One integrated system.** The database is the source of truth for cross-party flow:
   - user submits (pending_review) -> admin notification (trigger).
   - admin approves (active) -> user notification «تم نشر إعلانك» + one `telegram_publish` job (trigger).
   - admin rejects/blocks -> user notification with the admin note (trigger).
2. **Reliable automation queue** (`system_jobs`): atomic claim with `FOR UPDATE SKIP LOCKED`, exponential backoff retry, dead-letter after 5 attempts, unique dedupe key per listing so nothing is lost and nothing is posted twice. `automation-worker` edge function processes the queue; `auto-ingest` records every run in `automation_runs` and enqueues a retry job when Telegram fails.
3. **Scheduling:** `.github/workflows/automation-worker.yml` (every 5 min), `auto-ingest-cron.yml` (every 30 min), existing cleanup workflows, plus pg_cron cleanup every 10 min when the extension exists.
4. **Monitoring screen:** «المراقبة والصحة» (21st section) in web admin and admin app. Green/amber/red per component: database, realtime, bot & channel, sources, automation & queue. Shows last run per automation, last errors, queue jobs, audit trail, and buttons: refresh, process queue now, run cleanup now. Auto refresh every 15s + realtime.
5. **Realtime everywhere:** publication + replica identity for key tables; live refresh hook in 18 admin app screens; debounced realtime + 20s polling fallback in web admin shim.
6. **User notifications:** new `/notifications` page in web and native app (all-audience + own notifications, realtime, pull-to-refresh / load more, loading/empty/error states).
7. **Audit trail:** generic trigger writes `admin_audit_logs` for sensitive inserts/updates/deletes on 11 tables.
8. **Security:** notifications RLS (public sees `all` or own, admin manages all); `system_jobs` / `automation_runs` admin-read only, RPCs granted to service_role only; `run_cleanup_now` and `system_health` admin-only.
9. **Efficiency:** server-side pagination in the admin app listings (100 per page, load more + total count) and user notifications (50 per page).

## Manual steps (in order)

1. Apply `supabase/migrations/20261222000000_v6311_integrated_system.sql` in Supabase SQL Editor (after v6.30.9 and v6.30.10 migrations), then run `notify pgrst, 'reload schema';`.
2. Verify:
   ```sql
   select public.system_health();  -- components: database, realtime, telegram, sources, automation
   select * from public.system_jobs limit 5;
   ```
3. Deploy edge functions:
   ```
   supabase functions deploy automation-worker --no-verify-jwt
   supabase functions deploy auto-ingest --no-verify-jwt
   supabase functions deploy telegram-admin --no-verify-jwt
   ```
4. Make sure GitHub secrets `SUPABASE_SERVICE_ROLE_KEY` (or `INGEST_SECRET`) exist so the scheduled workflows can call the functions. Run `automation-worker.yml` once manually via workflow_dispatch to confirm `"ok":true`.
5. Build/release the admin APK and user APK (version 6.31.0 / 6310000) via GitHub Actions (`build-admin-apk.yml` / `release.yml`), and deploy the web build (Vercel picks up `main`).
6. Open the admin app/web -> «المراقبة والصحة». Expected: database green, realtime green, Telegram green if the bot/channel are configured, sources green when active sources succeed, automation turns green after the first auto-ingest run.
7. End-to-end live test: submit a listing from the user app/web -> it appears in admin review instantly -> accept -> it appears in the user app/web instantly, the notification «تم نشر إعلانك» appears in `/notifications`, and the Telegram channel gets one message. Approve/re-save again: no duplicate message or notification.
8. Reject another listing: it disappears from public and the user notification shows the rejection reason.

## Not verified here

- No live Supabase / Telegram / GitHub Actions / Android device access in this environment.
- All checks below are local simulations and builds. See `TEST_RESULTS_V6.31.0.md`.
