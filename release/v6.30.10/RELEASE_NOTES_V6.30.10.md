# v6.30.10 — Admin app sections, Telegram channel ids, anonymity seed, notifications

Date: 2026-12-21

## What changed

### Admin app (apps/admin-app)
- `screens/AdminMaster.js` now uses a local router: every one of the 20 cards opens its real screen inside the app (back bar at top). No card depends on stack route names.
- Only 20 unique sections. The duplicate «طلبات التوظيف» is removed: `jobs` is «إعلانات التوظيف» and `applications` is «طلبات التوظيف (المتقدمون)» (web labels updated too).
- Loading / empty / error states added to all admin screens (`lib/StatusNotice.js` `ErrorState`), with retry.
- Dead buttons removed from «قسم المطور» (admin team and external integration buttons were service-role stubs; now read-only with an honest note).
- PublishingScreen: `Publishing` opens, shows loading + error, and navigates to sources without dead ends.
- NotificationsScreen: works after `notifications.status` column is added by the migration.

### Telegram channel ids (root fix)
- New shared helper `supabase/functions/_shared/telegram.ts`: `normalizeChatId()` turns a positive channel id that starts with `100` into a negative id (`100441201882` -> `-100441201882`), lowercases `@username`, parses `t.me` links, and splits comma lists.
- Normalization runs on **save and read** in `telegram-admin` and `auto-ingest`. Stored `app_config` rows (`telegram_channel`, `telegram_keys`, ...) are fixed by migration `20261221020000_v6310_channel_anonymity.sql`.
- `saveTelegram` checks the channel with Telegram `getChat` before saving and returns a clear Arabic error on `chat not found` / missing admin rights.
- New `sendTest` action + «إرسال تجريبي» button in the admin app `TelegramCard` and web `ChannelKeysCard`.
- Channel settings are stored in `app_config` key `telegram_channel`; saved settings override env, env is still supported and normalized on read.
- `auto-ingest` reads the same stored channel and normalizes env channel ids.

### Anonymity default
- Migration seeds `app_config` key `anonymity` with `enabled=true, hide_source_name=true, hide_source_url=true, display_label='مصدر موثوق'` (keeps existing custom values on re-run).
- Admin app «المصادر وإخفاء الهوية» has a working editor (switches + label + save). Web `AdminSources` has the same editor through `api.sources.updateAnonymity`.

### End-to-end user -> admin -> user/web + notifications
- Accepting a listing (admin app `ListingsScreen`, `AutoIngestScreen`, web `submissions.setStatus` / `reviewAndUpdate` / `ingest.reviewPending`) now does three things:
  1. sets `status='active'`, `published_at`, `expires_at`;
  2. inserts an in-app notification «تم نشر إعلانك» (readable by users/anon);
  3. publishes to Telegram (`publishListing`) and stores `telegram_message_id`.
- The listing is then visible to the user app and web (anon read of active non-expired listings).

## Migrations to apply manually (in order)
1. `supabase/migrations/20261221000000_v6309_ingest_pipeline.sql` (if not applied yet)
2. `supabase/migrations/20261221010000_v6309_platform_cleanup.sql` (if not applied yet)
3. `supabase/migrations/20261221020000_v6310_channel_anonymity.sql` (new)

After applying:
```sql
notify pgrst, 'reload schema';
select public.normalize_telegram_chat_id('100441201882'); -- -100441201882
select value from public.app_config where key = 'anonymity';
```

Then redeploy the edge functions (`telegram-admin` and `auto-ingest`).
