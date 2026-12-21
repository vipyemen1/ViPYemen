# v6.31.0 — Test Results (local / simulation)

Date: 2026-12-22

| # | Check | Command | Result |
| --- | --- | --- | --- |
| 1 | DB migration applies twice (idempotent), triggers, RLS, queue, audit, health | `node scripts/test-v6311-db.mjs` | **PASS 35/35** |
| 2 | Worker flow simulation: approve -> one job; publish once; already published skipped; failure retry/backoff; dead-letter after 5; paused channel retries; inactive listing skipped; static auth gate + workflow | `node scripts/test-v6311-integration.mjs` | **PASS 18/18** |
| 3 | Admin app 21 sections wired (20 original + health), unique labels, real screens | `node scripts/check-admin-app-sections.mjs` | **PASS** (21/21) |
| 4 | Admin action contracts (web) | `npm run contracts:check` | **PASS** 145/145, 0 dead, 0 missing |
| 5 | Web production build (tsc + vite + routes) | `npm run build` | **PASS** |
| 6 | Admin app JSX compile (all lib/screens/App) | esbuild `--loader:.js=jsx` | **PASS** 0 failures |
| 7 | Edge functions bundle | esbuild bundle of `automation-worker`, `auto-ingest`, `telegram-admin` | **PASS** |
| 8 | v6.30.10 regressions | `node scripts/test-v6310-db.mjs`, `node scripts/test-v6310-telegram.mjs` | **PASS** 19/19 + 19/19 |
| 9 | Store listing / version sync | `npm run store:check` | **PASS** 6.31.0 / 6310000 |
| 10 | Live Supabase migration + edge deploy | — | **NOT TESTED** (no live access) |
| 11 | Realtime cross-device live flow (user -> admin -> user/web + Telegram) | — | **NOT TESTED** (needs live deploy + device) |
| 12 | Health screen visual check in browser / device | — | **NOT TESTED** (UI not viewed) |
| 13 | Admin/user APK build | — | **NOT RUN** (no gh auth in sandbox) |

## Notes

- The DB test uses PGlite with the real migration files (v6.30.9, v6.30.10, v6.31.0). It verifies triggers create exactly one notification and one telegram job, no duplicates on re-save, atomic single-claim, retry/backoff, dead-letter, audit rows, notification RLS (owner vs anon vs other user), admin-only cleanup, and the `system_health` component colors.
- The worker test uses the real shared chat-id normalizer and models the claim/complete/fail semantics that the migration implements; static checks confirm the edge function uses those RPCs, the auth gate and the dedupe check.
- `supabase_realtime` publication cannot be created in PGlite; the migration wraps it in exception handling per table. Production Supabase already has the publication; the health screen reports whether `listings` is a member.
