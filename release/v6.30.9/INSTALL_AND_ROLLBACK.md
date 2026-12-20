# Install / upgrade / rollback — v6.30.9

## Install / upgrade (in order)
1. **Back up Supabase** (Database → Backups).
2. **Apply migration:** run `supabase/migrations/20261221000000_v6309_ingest_pipeline.sql` in Supabase SQL Editor (or `supabase db push`). Run the verification SQL in `SUPABASE_MIGRATIONS.md`. This migration is **NOT YET APPLIED** on production.
3. **Deploy Edge functions:** after the push to `main`, GitHub Actions deploys `auto-ingest` and `telegram-admin` when `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` secrets exist. If not, run:
   `supabase functions deploy auto-ingest --project-ref yubjinfqrrikxpcuwdum`
   `supabase functions deploy telegram-admin --project-ref yubjinfqrrikxpcuwdum`
4. **Supabase Edge Function secrets (Secrets only, never in code):** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` (numeric `-100...` or `@channel`), `SUPABASE_SERVICE_ROLE_KEY`. Add the bot as admin of the target channel: channel → Administrators → Add Admin → your bot, with Post Messages permission. If you see `chat not found`, the channel ID is wrong or the bot is not a member/admin.
5. **GitHub secret for cron:** `SUPABASE_SERVICE_ROLE_KEY` (used by `.github/workflows/auto-ingest-cron.yml`, every 6 hours). Workflow can also be run manually (Actions → Auto Ingest Cron → Run workflow).
6. **Deploy web:** push to `main`; Vercel builds `https://vi-p-yemen.vercel.app`. Check footer shows `v6.30.9`.
7. **Update admin app:** download `vip-yemen-admin-v6.30.9.apk` from GitHub release `v6.30.9`, install over old app (same package and signing key).
8. **Update user app:** download `vip-yemen-native.apk` (v6.30.9) from release `v6.30.9`, install over old app.
9. **Smoke checks:** admin → Auto Ingest screen → Telegram card shows channel name and "bot admin? yes"; run sync; check `ingest_logs` counts; check one active listing per section in user app/web; accept a user listing and check Telegram message + `telegram_message_id`.

## Rollback
1. **Web:** Vercel → Deployments → redeploy the previous production deployment (v6.30.8 / commit `66b8f9e`), or revert `main` to `66b8f9e`.
2. **Apps:** install v6.30.8 APKs from GitHub release `v6.30.8` (same signing key; uninstall v6.30.9 first only if Android blocks downgrade).
3. **Edge functions:** redeploy the v6.30.8 versions from commit `66b8f9e` if needed.
4. **Database:** the migration is additive except RLS changes, status constraint, legacy data cleanup (expiry set, category-page garbage archived), and archived/deleted old rows. To restore prior state, restore the Supabase backup from step 1. Do not delete the `v6.30.9` tag/release; releases are immutable.
