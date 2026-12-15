# v6.30.3 deployment — Telegram admin function

The Telegram bot token stays on the server. The admin app calls the `telegram-admin` edge function with the admin Supabase session (JWT).

## 1. Set the deployment secrets (Supabase dashboard)

Deployment → Edge Functions → Secrets (never commit these):

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHANNEL_ID`
- `TELEGRAM_WEBHOOK_SECRET`

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase to edge functions.

## 2. Deploy the function

```bash
supabase functions deploy telegram-admin --no-verify-jwt
```

`--no-verify-jwt` is needed because the function checks the admin JWT itself and then verifies the `profiles.role = 'admin'` row.

## 3. Test the three required calls

Run these in the browser console on the admin dashboard while signed in, or from the admin app buttons (لوحة الكنترول → فحص قناة تلغرام).

```js
const sb = window.supabase; // or the app client
// getBotProfile
await sb.functions.invoke('telegram-admin', { body: { action: 'getBotProfile' } });
// getChannelHealth
await sb.functions.invoke('telegram-admin', { body: { action: 'getChannelHealth' } });
// publishManual (real message to the channel)
await sb.functions.invoke('telegram-admin', { body: { action: 'publishManual', text: 'ViP Yemen v6.30.3 — test' } });
```

Expected:

- `getBotProfile` → `{ ok: true, id, username, name, is_bot: true }`
- `getChannelHealth` → `{ ok: true, channel_id, title, type, bot_status: "administrator", is_admin: true }`
- `publishManual` → `{ ok: true, message_id, chat_id, text }`

If a secret is missing the function returns `{ ok: false, error: "NOT_CONFIGURED: TELEGRAM_BOT_TOKEN" }`. It never fakes success.

## 4. Webhook (optional)

```js
await sb.functions.invoke('telegram-admin', { body: { action: 'registerWebhook', url: 'https://<project-ref>.supabase.co/functions/v1/telegram-admin' } });
```

## 5. Migrations (already applied)

- `supabase/migrations/20261215000000_v6303_admin_tables.sql`
- `supabase/migrations/20261215110000_v6303_group_a_tables.sql`

Both were applied successfully on 2026-12-15. All new tables use RLS with `public.is_active_admin()`.

## 6. Release build

The release workflow builds both signed APKs in one run:

- trigger: push to `release/.build-v6303` (or a `v6.30.3` tag)
- versionName `6.30.3`, versionCode `6301000` for both packages
- packages: `com.vip.yemen` (user) and `com.vipyemen.admin` (admin)
- one release, `v6.30.3`, both APKs + SHA256SUMS.txt
