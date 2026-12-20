# Test checklist — v6.30.8

Status values: **PASS** (ran here), **FAIL** (ran and failed), **NOT TESTED** (cannot run here / needs real device or live account).

## Local checks run before release
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 1 | Web TypeScript: `npx tsc -b --noEmit` | PASS | 0 errors |
| 2 | Web production build: `npm run build` | PASS | `dist/` built, 17 routes + 404 generated |
| 3 | Source anonymity guard: `npm run guard:anonymity` | PASS | exit 0 |
| 4 | Trusted sources guard: `npm run sources:check` | PASS | exit 0 |
| 5 | Store listing check: `npm run store:check` | PASS | version 6.30.8 / 6301008 matches |
| 6 | User app TypeScript: `cd native && npx tsc --noEmit` | PASS | 0 errors |
| 7 | Admin app JS syntax (esbuild) for changed files | PASS | App.js, adminGuard.js, appLock.js, AppLockGate.js, AdminLogin.js, SettingsScreen.js, ControlScreen.js |
| 8 | 2FA code leftovers search (admin app + web) | PASS | no `admin_2fa`, `twoFactor`, `TwoFactor`, `TOTP`, `verifyLogin` in app/web code |
| 9 | Migration dry-run in local Postgres (PGlite) | PASS | dropped table; ran twice without error |
| 10 | Version consistency: web/admin/user/store/lock files | PASS | 6.30.8 / 6301008 |

## Web deployment checks
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 11 | Web deploy from `main` succeeds | NOT TESTED HERE | Vercel deploy is automatic on `main`; verify after push |
| 12 | Footer shows `v6.30.8` on production | NOT TESTED HERE | verify `https://vi-p-yemen.vercel.app` |
| 13 | Developer → Security & Settings opens with no `.map` crash | NOT TESTED HERE | needs a real admin login on live web |
| 14 | Web login shows password only, no 2FA screen | NOT TESTED HERE | needs a real admin login |

## Admin app device checks
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 15 | Signed admin APK built with official key (v6.30.8, code 6301008) | NOT TESTED HERE | built and signature-verified in GitHub Actions; check release assets |
| 16 | Install admin APK over old app | NOT TESTED | needs a real Android device |
| 17 | Fresh login: password → device biometric prompt → dashboard | NOT TESTED | needs a real Android device with enrolled biometric and admin account |
| 18 | No 2FA/TOTP screen anywhere in admin app | NOT TESTED ON DEVICE | source removed and syntax checked; needs device walk-through |
| 19 | Cancel biometric prompt stays locked; retry works | NOT TESTED | needs a real Android device |
| 20 | Background → reopen asks for biometric | NOT TESTED | needs a real Android device |
| 21 | Idle 2 minutes → asks for biometric | NOT TESTED | needs a real Android device |
| 22 | Device with no biometric enrolled does not lock | NOT TESTED | needs a real Android device |

## User app checks
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 23 | Signed user APK built (v6.30.8, code 6301008) | NOT TESTED HERE | built and signature-verified in GitHub Actions; check release assets |
| 24 | Install user APK over old app | NOT TESTED | needs a real Android device |
| 25 | User app version shows 6.30.8 and app still opens | NOT TESTED | needs a real Android device |

## Database checks
| # | Check | Result | Notes |
|---|-------|--------|-------|
| 26 | Apply `20261220010000_v6308_remove_admin_2fa.sql` on live Supabase | NOT TESTED / TO APPLY MANUALLY | no live DB access here |
| 27 | `admin_2fa` gone and 2FA functions gone on live DB | NOT TESTED | run verification SQL in `SUPABASE_MIGRATIONS.md` |

## Known issues (not fixed in v6.30.8)
| # | Area | Result | Notes |
|---|------|--------|-------|
| 28 | Real estate ads | OPEN | known open issue, not fixed in this release |
| 29 | Telegram | OPEN | known open issue, not fixed in this release |
| 30 | E-marketing | OPEN | known open issue, not fixed in this release |
