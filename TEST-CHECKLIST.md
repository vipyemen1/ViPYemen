# TEST CHECKLIST — v6.30.0

Run this list before the tag. If one item fails, stop and fix it.

## A. User app (com.vip.yemen, v6.30.0, versionCode 6300000)

1. Cold start: splash, then Home with data (or cached data offline, no infinite spinner).
2. Register a new account, confirm the email, log in.
3. Forgot password sends a reset email.
4. Browse a category; pagination loads 20 rows per page.
5. Search by text, then filter by category, city and price.
6. Open a listing: gallery, seller contact, share link, report listing.
7. Add and remove a favorite; the list survives an app restart.
8. Create a listing with 2 images: it saves as `pending_review` and is visible in "my listings".
9. Edit that listing: it returns to `pending_review`; the old data is not visible publicly.
10. Delete that listing: it disappears from the list and from the admin app.
11. Turn off the network: cached screens open, the retry button works, the Arabic error is clear.
12. No admin screen or admin action is reachable from the user app.

## B. Admin app (com.vipyemen.admin, v6.30.0, versionCode 6300000)

13. Login with a non-admin account: rejected and signed out.
14. Login with an admin account: the app opens the device biometric prompt, then the dashboard. No 2FA/TOTP screen appears.
15. Cancel the biometric prompt: the app stays locked and shows a retry button.
16. Leave the app idle for 2 minutes: the biometric prompt appears again.
17. Background and reopen the app: the biometric prompt appears again.
18. Dashboard shows counts; Pending / Active / Archived lists are not empty or broken.
19. Approve a pending listing: the user app shows it as active (realtime, no manual refresh).
20. Reject, archive, delete: the user app reflects each change at once.
21. Users, categories, reports, settings, profile and logs screens open without error.
22. The audit log has one row for each admin action.

## C. Security and backend

23. `public.admin_2fa` is removed; no 2FA screen or menu exists in the admin app or web.
24. RLS: a normal user cannot update another user's listing.
25. RLS: `admin_audit_logs` is readable only by an admin.
26. Duplicate guard: two rapid identical create calls with the same `idempotency_key`
    make one row.
27. `select public.archive_stale_listings(30);` returns counts and does not affect fresh rows.
28. The pg_cron job `vip_archive_stale_listings` exists (only when pg_cron is enabled).

## D. Release

29. `ci.yml` green on the release commit.
30. User APK and Admin APK: `scripts/verify-release.sh <apk> user|admin` prints PASS.
31. Signature SHA-256 matches the previous release for each app.
32. `SHA256SUMS.txt` in the release matches the uploaded files.
33. GitHub Pages loads; the user and admin download links return HTTP 200.
34. Both APKs install over the previous version without uninstall (same package, same key).
