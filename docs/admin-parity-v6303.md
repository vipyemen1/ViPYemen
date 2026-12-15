# Admin app parity with the web dashboard — v6.30.3

The admin app has the same 20 sections, in the same order, with the same names and lucide icons as `src/pages/AdminPage.tsx`.

| # | Web key | Arabic label | App route | Data source | Status |
|---|---------|--------------|-----------|-------------|--------|
| 1 | overview | نظرة عامة | `Dashboard` | listings, ads, offers, profiles, orders, publishing_logs | 100% |
| 2 | control | لوحة الكنترول | `Control` | listings, app_config, followups, admin_2fa, employer_ratings, match_suggestions + telegram-admin | 100% |
| 3 | jobs | طلبات التوظيف | `Listings` (category=jobs) | listings | 100% |
| 4 | applications | طلبات التوظيف | `Applications` | job_applications | 100% |
| 5 | real_estate | طلبات العقارات | `Listings` (category=real_estate) | listings | 100% |
| 6 | emarket | طلبات التسويق الإلكتروني | `Listings` (category=emarket) | listings | 100% |
| 7 | software | طلبات البرمجيات | `Listings` (category=software) | listings | 100% |
| 8 | archived | الأرشيف | `Listings` (archived) | listings | 100% |
| 9 | operations | العمليات | `Operations` | operations | 100% |
| 10 | requests | طلبات العملاء | `Requests` | requests, contact_messages | 100% |
| 11 | promotions | إدارة الإعلانات والعروض | `Promotions` | promotion_publishers, promotion_verifications, promotion_replies, offers, ads | 100% |
| 12 | ads | الإعلانات الترويجية | `Ads` | ads + telegram-admin | 100% |
| 13 | offers | العروض | `Offers` | offers + telegram-admin | 100% |
| 14 | notifications | الإشعارات | `Notifications` | notifications | 100% |
| 15 | clients | بيانات العملاء | `Clients` | followups | 100% |
| 16 | email_campaigns | الحملات البريدية | `EmailCampaigns` | email_campaigns, email_subscribers | 100% |
| 17 | contracts | التوثيق الإلكتروني والعقود | `Contracts` | contracts | 100% |
| 18 | channel_publish | النشر اليدوي في القنوات | `Publishing` | ads, offers, publishing_logs + telegram-admin | 100% |
| 19 | sources | المصادر وإخفاء الهوية | `AutoIngest` | ingest_sources, ingest_logs, ingest_blocklist, app_config | 100% |
| 20 | developer | قسم المطور | `Settings` | app_config, profiles + telegram-admin | 100% |

All 20 sections = 100%. `lib/webSections.js` has no `screen: null` entry.

Honest limits inside the tabs:
- Email sending, WhatsApp, OpenWA, Facebook, YouTube and Supabase service-role actions need a server secret. They return `NOT_CONFIGURED: ...` and never report success.
- Telegram actions are real and run in the `telegram-admin` edge function. They need `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHANNEL_ID` in the Supabase deployment secrets.
- The workspace could not reach a device or a Supabase session, so the screens were not opened at runtime here. Syntax checks pass and all tables come from the applied migrations.
