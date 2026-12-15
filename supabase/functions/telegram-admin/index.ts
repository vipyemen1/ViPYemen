// Supabase Edge Function: telegram-admin
// Holds the Telegram bot token server-side. The browser never sees it.
// Secrets (Supabase > Edge Functions > Secrets):
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID (or TELEGRAM_CHAT_ID), TELEGRAM_WEBHOOK_SECRET
// Deploy: supabase functions deploy telegram-admin --no-verify-jwt
// Auth: the caller's Supabase JWT must belong to an active admin profile.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ENV = (k: string) => Deno.env.get(k) ?? "";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function notConfigured(name: string) {
  return json({ ok: false, error: `NOT_CONFIGURED: ${name} not set in Supabase Secrets` }, 200);
}

async function tg(token: string, method: string, payload?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  const data = await res.json().catch(() => ({ ok: false, description: "bad response" }));
  if (!data.ok) throw new Error(`TELEGRAM_API: ${data.description || method} (code ${data.error_code || "?"})`);
  return data.result;
}

async function requireAdmin(req: Request): Promise<{ ok: true } | { ok: false; res: Response }> {
  const url = ENV("SUPABASE_URL");
  const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return { ok: false, res: notConfigured("SUPABASE_SERVICE_ROLE_KEY") };
  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.replace(/^Bearer\s+/i, "");
  if (!jwt) return { ok: false, res: json({ ok: false, error: "UNAUTHORIZED: missing token" }, 401) };
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return { ok: false, res: json({ ok: false, error: "UNAUTHORIZED: bad token" }, 401) };
  const { data: profile } = await admin.from("profiles").select("role,status").eq("id", data.user.id).maybeSingle();
  if (profile?.role !== "admin" || profile?.status !== "active") {
    return { ok: false, res: json({ ok: false, error: "FORBIDDEN: admin only" }, 403) };
  }
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);

  const gate = await requireAdmin(req);
  if (!gate.ok) return gate.res;

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }
  const action = String(body.action || "");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  const channelId = Deno.env.get("TELEGRAM_CHANNEL_ID") || Deno.env.get("TELEGRAM_CHAT_ID") || "";
  const needsToken = action !== "webhookStatus" && action !== "getGuardStatus";
  if (needsToken && !token) return notConfigured("TELEGRAM_BOT_TOKEN");

  try {
    switch (action) {
      case "getBotProfile": {
        const me = await tg(token, "getMe");
        return json({ ok: true, id: me.id, username: me.username, name: me.first_name, is_bot: me.is_bot });
      }
      case "getStatus":
      case "test": {
        const me = await tg(token, "getMe");
        const info = await tg(token, "getWebhookInfo");
        return json({ ok: true, username: me.username, name: me.first_name, webhook: info.url || null, pending: info.pending_update_count ?? 0 });
      }
      case "getGuardStatus": {
        const secret = ENV("TELEGRAM_WEBHOOK_SECRET");
        const configured = Boolean(token && secret);
        let webhook: string | null = null;
        if (token) {
          try { webhook = (await tg(token, "getWebhookInfo")).url || null; } catch { webhook = null; }
        }
        return json({ ok: true, configured, has_secret: Boolean(secret), webhook });
      }
      case "getChannelHealth": {
        if (!channelId) return notConfigured("TELEGRAM_CHANNEL_ID");
        const chat = await tg(token, "getChat", { chat_id: channelId });
        let botIsAdmin = false;
        let botStatus = "unknown";
        try {
          const me = await tg(token, "getMe");
          const member = await tg(token, "getChatMember", { chat_id: channelId, user_id: me.id });
          botStatus = member.status;
          botIsAdmin = member.status === "administrator" || member.status === "creator";
        } catch { /* bot may not be in the channel */ }
        return json({ ok: true, channel_id: String(chat.id), title: chat.title ?? null, username: chat.username ?? null, type: chat.type, bot_status: botStatus, is_admin: botIsAdmin });
      }
      case "publishManual": {
        if (!channelId) return notConfigured("TELEGRAM_CHANNEL_ID");
        const text = String(body.text || "VIP Yemen - Telegram test - OK");
        const sent = await tg(token, "sendMessage", { chat_id: channelId, text, disable_web_page_preview: true });
        return json({ ok: true, message_id: sent.message_id, chat_id: String(sent.chat?.id ?? channelId), text });
      }
      case "getChannelSetup": {
        const me = await tg(token, "getMe");
        return json({ ok: true, bot_username: me.username, channel_configured: Boolean(channelId), channel_id: channelId || null });
      }
      case "saveTelegram":
      case "setBotProfile": {
        const name = String(body.name || "").trim();
        if (name) await tg(token, "setMyName", { name });
        const desc = String(body.description || "").trim();
        if (desc) await tg(token, "setMyDescription", { description: desc });
        const me = await tg(token, "getMe");
        return json({ ok: true, username: me.username, name: me.first_name });
      }
      case "webhookStatus": {
        if (!token) return notConfigured("TELEGRAM_BOT_TOKEN");
        const info = await tg(token, "getWebhookInfo");
        return json({ ok: true, url: info.url || null, pending: info.pending_update_count ?? 0, last_error: info.last_error_message ?? null, last_error_at: info.last_error_date ?? null });
      }
      case "registerWebhook": {
        const url = String(body.url || "");
        if (!url) return json({ ok: false, error: "BAD_REQUEST: url required" }, 400);
        const secret = ENV("TELEGRAM_WEBHOOK_SECRET");
        await tg(token, "setWebhook", secret ? { url, secret_token: secret, allowed_updates: ["message", "channel_post", "callback_query"] } : { url });
        return json({ ok: true, url });
      }
      case "unregisterWebhook": {
        await tg(token, "deleteWebhook", { drop_pending_updates: Boolean(body.dropPending) });
        return json({ ok: true, url: null });
      }
      case "setPolling": {
        const enabled = Boolean(body.enabled);
        if (enabled) {
          await tg(token, "deleteWebhook", { drop_pending_updates: false });
          return json({ ok: true, polling: true, note: "This function is request-driven. Run a scheduler for continuous polling." });
        }
        return json({ ok: true, polling: false });
      }
      case "pollNow": {
        const me = await tg(token, "getMe");
        const info = await tg(token, "getWebhookInfo");
        return json({ ok: true, bot: me.username, webhook: info.url || null, note: "No long-poll loop in this request. Use registerWebhook for updates." });
      }
      case "syncCommands": {
        const commands = [
          { command: "start", description: "بدء استخدام البوت" },
          { command: "latest", description: "أحدث الإعلانات" },
          { command: "status", description: "حالة القناة" },
        ];
        await tg(token, "setMyCommands", { commands });
        return json({ ok: true, commands });
      }
      case "getChannelSwitches": {
        const url = ENV("SUPABASE_URL"); const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
        const admin = createClient(url, service, { auth: { persistSession: false } });
        const { data } = await admin.from("app_config").select("value").eq("key", "telegram_channel_state").maybeSingle();
        return json({ ok: true, switches: data?.value ?? { paused: false } });
      }
      case "setChannelPaused": {
        const url = ENV("SUPABASE_URL"); const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
        const admin = createClient(url, service, { auth: { persistSession: false } });
        const value = { paused: Boolean(body.paused), at: new Date().toISOString() };
        const { error } = await admin.from("app_config").upsert({ key: "telegram_channel_state", value });
        if (error) return json({ ok: false, error: error.message }, 200);
        return json({ ok: true, ...value });
      }
      case "requestChannelCheck": {
        const chat = channelId ? await tg(token, "getChat", { chat_id: channelId }) : null;
        return json({ ok: true, checked: true, channel: chat ? { id: String(chat.id), title: chat.title ?? null } : null });
      }
      case "repush": {
        const text = String(body.text || "VIP Yemen - Telegram repush test - OK");
        if (!channelId) return notConfigured("TELEGRAM_CHANNEL_ID");
        const sent = await tg(token, "sendMessage", { chat_id: channelId, text });
        return json({ ok: true, message_id: sent.message_id });
      }
      case "saveYouTube":
        return json({ ok: false, error: "NOT_CONFIGURED: YouTube token not set. Set YOUTUBE_API_KEY / YOUTUBE_REFRESH_TOKEN in Supabase Secrets." });
      default:
        return json({ ok: false, error: `UNKNOWN_ACTION: ${action || "(empty)"}` }, 400);
    }
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e) }, 200);
  }
});

// redeploy trigger: TELEGRAM_BOT_TOKEN rotated
