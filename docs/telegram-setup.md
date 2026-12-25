# Telegram setup (bot + channel)

The Telegram bot token stays on the server. It is used only by the Supabase Edge
Function `telegram-admin`. The browser and the web admin dashboard never get the token.

## Secrets (names only — never put values in the repo)

Set these in **Supabase → Edge Functions → Secrets**:

| Secret | What it is |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather |
| `TELEGRAM_CHANNEL_ID` | Full numeric channel id (current value `-1004412018825`) or `@channelusername`. This is the ONLY channel variable. |
| `TELEGRAM_WEBHOOK_SECRET` | Random string Telegram sends in `X-Telegram-Bot-Api-Secret-Token` |

`SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_URL` are set by Supabase for every
function. They are needed to check that the caller is an active admin.

## Where the channel id comes from at runtime

Edge Functions read `TELEGRAM_CHANNEL_ID` with `Deno.env.get` in
`telegram-admin`, `automation-worker`, and `auto-ingest`. That environment is
**Supabase → Edge Functions → Secrets**, not Vercel and not GitHub Actions.
A `telegram_channel` row in `app_config` (saved from the admin UI after a
successful `getChat`) overrides the environment value. `TELEGRAM_CHAT_ID` is
removed from the code and must not be set anywhere.

## Deploy

```bash
supabase functions deploy telegram-admin --no-verify-jwt
```

`--no-verify-jwt` is needed because the function checks the caller's JWT itself
against `profiles.role='admin'` and `status='active'`.

## Webhook URL format

```
https://<PROJECT_REF>.supabase.co/functions/v1/telegram-admin
```

Register it from the admin dashboard (Telegram section → “register webhook”) or
with one request:

```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-admin&secret_token=<SECRET>
```

Do not put `<TOKEN>` in a file, a screenshot or a chat. Type the command in a
private shell. The same call is available as the `telegramBot.registerWebhook`
action; it reads the token from secrets.

## How to test

1. Admin dashboard → Telegram section → run **get bot profile**.
   Expected: `{ ok: true, username, name }`.
2. Run **channel health**.
   Expected: `{ ok: true, channel_id, is_admin: true }`. If `is_admin` is false,
   add the bot to the channel as an administrator with "Post messages".
3. Run **publish manual test**.
   Expected: the message `VIP Yemen - Telegram test - OK` appears in the channel.
4. Run **webhook status**.
   Expected: `url` equals the function URL and `pending` is small.

## Missing secret

If a secret is absent, the function returns:

```json
{ "ok": false, "error": "NOT_CONFIGURED: TELEGRAM_BOT_TOKEN not set in Supabase Secrets" }
```

It never reports a false success and never prints the token.

## Token safety

- The token is read only with `Deno.env.get` inside the function.
- Errors show the Telegram method and description. They do not include the token.
- The frontend calls only `supabase.functions.invoke('telegram-admin', ...)`.
