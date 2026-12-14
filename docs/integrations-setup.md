# External integrations setup

Some admin tabs call services that need a server secret. Those calls return a
clear `NOT_CONFIGURED: ...` error until you set the secret. They never report a
false success. Values go in **Supabase → Edge Functions → Secrets** (or
**Project settings → Secrets** for build-time keys). Never commit them.

| Area | Secret(s) | Where | Test |
|---|---|---|---|
| Telegram bot + channel | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_WEBHOOK_SECRET` | Supabase Edge Function secrets + deploy `telegram-admin` | `docs/telegram-setup.md` |
| WhatsApp / OpenWA | `WHATSAPP_TOKEN`, `OPENWA_API_KEY`, `OPENWA_BASE_URL` | Supabase secrets | Admin tab WhatsApp → "test connection" must return `ok: true` and a real message id |
| Facebook page posting | `FACEBOOK_TOKEN` (page token), `FACEBOOK_PAGE_ID` | Supabase secrets | Admin tab Facebook → "test posting" posts a real message id |
| YouTube upload | `YOUTUBE_API_KEY`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Supabase secrets | `youtube.getSetup` returns the channel title, not an error |
| Email campaigns | `RESEND_API_KEY` (or SMTP for SendGrid) | Supabase Auth → SMTP + edge secret | `campaigns.sendTestEmail` delivers a real inbox message |
| Auto-ingest sync | Supabase function `auto-ingest` already deployed | Supabase | `ingest.syncNow` returns `{ ok: true }` and `ingest_logs` gets a row |
| Service-role actions (editor accounts, verification resend, storage cleanup) | `SUPABASE_SERVICE_ROLE_KEY` | Supabase secrets only — never the browser | Run the action from the dashboard; it must not return `NOT_CONFIGURED` |

## Email (Resend / SendGrid)

1. Supabase → Authentication → SMTP settings: add the provider host, port 587,
   user and API key.
2. Save `RESEND_API_KEY` in Edge Function secrets for campaign sending.
3. Test with `campaigns.sendTestEmail`. Until then the action returns
   `NOT_CONFIGURED: no email provider...`.

## Status codes you may see

- `NOT_CONFIGURED: <NAME> not set. See docs/integrations-setup.md`
  The action is wired but the secret is missing. Nothing was sent.
- `TELEGRAM_EDGE_ERROR: ...`
  The `telegram-admin` function is not deployed or returned an error.
- `FORBIDDEN: admin only`
  The signed-in account is not `role='admin'` with `status='active'`.
