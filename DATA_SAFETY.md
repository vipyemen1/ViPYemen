# Data Safety — ViP Yemen

**Applies to:** user app `com.vip.yemen` and admin app `com.vipyemen.admin`.
**Last updated:** 14 December 2026.
**Privacy policy:** https://vipyemen1.github.io/ViPYemen/privacy-policy.html
**Contact:** ViPYemen1@outlook.com

This file matches `store/v6.30.3/data-safety.csv` and the Google Play Data Safety form
and the Apple Privacy Nutrition Label.

## Data collected

| Data type | Collected | Shared | Optional | Purpose |
|---|---|---|---|---|
| Name | Yes | No | No | Account, contact, listing review |
| Email address | Yes | No | No | Sign-in, account, service messages |
| Phone number | Yes | No | No | Contact, WhatsApp, listing verification |
| User content (listings, photos, documents) | Yes | No | No | Publish and review listings |
| Approximate location (city only) | Yes | No | Yes | Show city in listings |
| Device or other IDs | Limited | No | No | Security, diagnostics, fraud prevention |
| App activity (in-app actions) | Yes | No | No | App functionality, publishing logs |
| Crash logs and diagnostics | Limited | No | No | Fix errors and improve stability |

## Not collected

- Precise GPS location. The app does not track movement.
- Payment card data. No card data is stored by the app.
- Health, contacts, calendar, SMS, call logs.
- Advertising ID for ads. No ad SDK is included.

## Sharing

We do not sell data and do not share it with third parties.
Storage and authentication are hosted on **Supabase** (database, auth, storage).
WhatsApp opens only when the user taps a WhatsApp button.

## Security

- TLS for all traffic.
- Row Level Security (RLS) on Supabase tables.
- Admin app: `role = 'admin'` and `status = 'active'` only, with account password + device biometric app lock.

## Retention and deletion

- Account data stays while the account is active.
- Expired or sold listings are archived after 30 days.
- Account deletion request: data is deleted within 30 days.
- A user can delete a listing in the app, or email ViPYemen1@outlook.com.

## Children

The apps are for users aged 18 and above.

## Admin app

The admin app collects only the admin account email and the admin actions
(audit log, publishing log). It is not for the public.
