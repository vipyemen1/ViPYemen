// Supabase Edge Function: telegram-admin
// Holds the Telegram bot token server-side. The browser never sees it.
// Secrets (Supabase > Edge Functions > Secrets):
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, TELEGRAM_WEBHOOK_SECRET
// Deploy: supabase functions deploy telegram-admin --no-verify-jwt
// Auth: the caller's Supabase JWT must belong to an active admin profile.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeChatId, parseChatIds, chatValidationError, channelHelp } from "../_shared/telegram.ts";
import { validateForPublish, isNearDuplicatePublished } from "../_shared/quality.ts";
import { sendListingToChat } from "../_shared/telegramFormat.ts";
import { setAppConfig } from "../_shared/appConfig.ts";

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

function adminTelegramIds(): Set<string> {
  return new Set(
    ENV("ADMIN_IDS")
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

const PROFILE_GUARD_KEY = "bot_profile_guard_last_run";

async function auditBotProfile(entry: Record<string, unknown>) {
  try {
    const url = ENV("SUPABASE_URL");
    const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) return;
    const admin = createClient(url, service, { auth: { persistSession: false } });
    await admin.from("bot_profile_audit").insert(entry);
  } catch { /* audit must never break the request */ }
}

// Startup + hourly guard: keep the bot description equal to APPROVED_BOT_DESCRIPTION.
// If APPROVED_BOT_DESCRIPTION is empty, never change anything; only log.
async function enforceBotProfile(
  token: string,
  opts: { force?: boolean; actor?: string } = {},
): Promise<Record<string, unknown>> {
  const approved = ENV("APPROVED_BOT_DESCRIPTION").trim();
  const url = ENV("SUPABASE_URL");
  const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !url || !service) return { ok: false, skipped: "not_configured" };
  const admin = createClient(url, service, { auth: { persistSession: false } });

  if (!opts.force) {
    const { data: state } = await admin
      .from("app_config")
      .select("value")
      .eq("key", PROFILE_GUARD_KEY)
      .maybeSingle();
    const last = state?.value?.at ? Date.parse(String(state.value.at)) : 0;
    if (Date.now() - last < 60 * 60 * 1000) return { ok: true, skipped: "throttled" };
  }
  await setAppConfig(admin, PROFILE_GUARD_KEY, { at: new Date().toISOString() });

  if (!approved) {
    await auditBotProfile({
      actor: opts.actor || "system",
      action: "enforce_skipped",
      ok: true,
      detail: "APPROVED_BOT_DESCRIPTION is empty; no change made.",
    });
    return { ok: true, skipped: "no_approved_description" };
  }

  const current = await tg(token, "getMyDescription");
  const currentDesc = String(current?.description ?? "");
  if (currentDesc === approved) return { ok: true, changed: false };

  await tg(token, "setMyDescription", { description: approved });
  await auditBotProfile({
    actor: opts.actor || "system",
    action: "enforce_restore",
    field: "description",
    old_value: currentDesc,
    new_value: approved,
    ok: true,
  });

  const alertChat = ENV("ADMIN_CHAT_ID");
  if (alertChat) {
    try {
      await tg(token, "sendMessage", {
        chat_id: alertChat,
        text: "Bot description changed. Restored APPROVED_BOT_DESCRIPTION.",
        disable_web_page_preview: true,
      });
    } catch { /* alert failure must not fail the guard */ }
  }

  return { ok: true, changed: true };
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


// Keep an honest channel health record in app_config so the admin UI can show
// the channel name, whether the bot is an admin, the last success and the last
// error text without exposing the bot token.
async function recordChannelHealth(entry: Record<string, unknown>) {
  try {
    const url = ENV("SUPABASE_URL"); const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) return;
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data } = await admin.from("app_config").select("value").eq("key", "telegram_health").maybeSingle();
    const prev = (data?.value && typeof data.value === "object") ? data.value : {};
    const next = { ...prev, ...entry, updated_at: new Date().toISOString() };
    await setAppConfig(admin, "telegram_health", next);
  } catch { /* health must never break a request */ }
}

// ── Channel id storage (app_config key: telegram_channel) ──────────────────
// Env secrets are still supported, but normalized on read. A value saved from
// the admin UI overrides env and is verified with getChat before saving.
async function readStoredChannel(): Promise<{ ids: string[]; row: any }> {
  try {
    const url = ENV("SUPABASE_URL"); const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) return { ids: [], row: null };
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data } = await admin.from("app_config").select("value").eq("key", "telegram_channel").maybeSingle();
    const row = data?.value && typeof data.value === "object" ? data.value : {};
    const ids = parseChatIds(Array.isArray(row.chat_ids) && row.chat_ids.length ? row.chat_ids : (row.chat_id || row.channel_id || ""));
    return { ids, row };
  } catch { return { ids: [], row: null }; }
}

async function resolveChannels(): Promise<{ ids: string[]; source: string; stored: any }> {
  const { ids, row } = await readStoredChannel();
  if (ids.length) return { ids, source: "settings", stored: row };
  // Single supported variable: TELEGRAM_CHANNEL_ID (Supabase Edge Function Secrets).
  const envIds = parseChatIds(ENV("TELEGRAM_CHANNEL_ID"));
  if (envIds.length) return { ids: envIds, source: "env:TELEGRAM_CHANNEL_ID", stored: row };
  return { ids: [], source: "none", stored: row };
}

async function sendChannelMessage(token: string, ids: string[], makePayload: (id: string) => Record<string, unknown> | Promise<any>, prebuilt = false) {
  const results: any[] = [];
  let firstOk: any = null; let lastErr = "";
  for (const id of ids) {
    try {
      const payload = await makePayload(id);
      const sent = prebuilt ? payload : await tg(token, "sendMessage", payload);
      const r = { ok: true, chat_id: String(sent.chat?.id ?? id), message_id: sent.message_id };
      results.push(r); if (!firstOk) firstOk = r;
    } catch (e) {
      lastErr = String((e as Error)?.message || e);
      results.push({ ok: false, chat_id: id, error: lastErr });
    }
  }
  if (!firstOk) throw new Error(lastErr || "TELEGRAM_API: send failed");
  return { first: firstOk, results };
}

function listingText(row: Record<string, any>) {
  const cat = row.category === "jobs" ? "وظيفة" : row.category === "real_estate" ? "عقار" : "إعلان";
  const lines = [
    `📢 ${cat} جديد على ViP Yemen`,
    "",
    `• ${String(row.title || "").slice(0, 120)}`,
    row.city ? `📍 ${row.city}` : "",
    (row.price !== null && row.price !== undefined && row.price !== "") ? `💰 ${row.price} ${row.currency || "YER"}` : "",
    row.description ? `📝 ${String(row.description).slice(0, 280)}` : "",
  ].filter(Boolean);
  return lines.join("\n").slice(0, 3500);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);

  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";

  // Run the bot profile guard on every request, throttled to once per hour.
  if (token) {
    try { await enforceBotProfile(token, { actor: "startup" }); } catch { /* non-fatal */ }
  }

  const gate = await requireAdmin(req);
  if (!gate.ok) return gate.res;

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }
  const rawAction = String(body.action || "");
  const action = rawAction.includes(".") || rawAction.includes(":") ? rawAction.split(/[.:]/).pop() || rawAction : rawAction;
  const needsToken = action !== "webhookStatus" && action !== "getGuardStatus";
  if (needsToken && !token) return notConfigured("TELEGRAM_BOT_TOKEN");

  try {
    const resolved = await resolveChannels();
    const channelIds = resolved.ids;
    const channelId = channelIds[0] || "";
    const nowIso = () => new Date().toISOString();
    const channelCtx = {
      channel_id: channelId || null,
      channel_ids: channelIds,
      channel_source: resolved.source,
      channel_env_var: "TELEGRAM_CHANNEL_ID",
    };
    const lastCheck = (ok: boolean, extra: Record<string, unknown> = {}) => ({
      at: nowIso(), ...channelCtx, ok, ...extra,
    });
    switch (action) {
      case "getBotProfile": {
        const me = await tg(token, "getMe");
        return json({ ok: true, id: me.id, username: me.username, name: me.first_name, is_bot: me.is_bot });
      }
      case "getStatus": {
        const me = await tg(token, "getMe");
        const info = await tg(token, "getWebhookInfo");
        return json({
          ok: true, username: me.username, name: me.first_name, webhook: info.url || null, pending: info.pending_update_count ?? 0,
          telegram: {
            ready: Boolean(token && channelIds.length), hasToken: Boolean(token), tokenSource: token ? "env" : "none",
            chatCount: channelIds.length, chatSource: resolved.source, channel_id: channelId || null, chat_ids: channelIds,
          },
        });
      }
      case "test": {
        try {
          const me = await tg(token, "getMe");
          let detail = `البوت @${me.username} — لم تُضبط قناة بعد`;
          let title: string | null = null;
          if (channelId) {
            const chat = await tg(token, "getChat", { chat_id: channelId });
            title = chat.title ?? null;
            detail = `البوت @${me.username} — القناة ${chat.title || chat.username || channelId} (${String(chat.id)})`;
          }
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_check: lastCheck(true, { method: "test", bot_username: me.username, title }) });
          return json({ ok: true, detail, username: me.username, telegram: { ok: true, detail }, channel: { channel_id: channelId || null, source: resolved.source } });
        } catch (e) {
          const msg = chatValidationError(e);
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_check: lastCheck(false, { method: "test", error: msg }), last_error: { at: nowIso(), text: msg, listing_id: null, ...channelCtx } });
          return json({ ok: false, detail: msg, error: msg, telegram: { ok: false, detail: msg }, channel: { channel_id: channelId || null, source: resolved.source } });
        }
      }
      case "sendTest":
      case "testChannel": {
        if (!channelId) return json({ ok: false, error: `لم تُضبط قناة تيليجرام بعد. ${channelHelp()}` });
        try {
          const chat = await tg(token, "getChat", { chat_id: channelId });
          const text = String(body.text || "✅ ViP Yemen — رسالة تجريبية من لوحة الإدارة — القناة تعمل.");
          const sent = await sendChannelMessage(token, channelIds, (id) => ({ chat_id: id, text, disable_web_page_preview: true }));
          await recordChannelHealth({ ...channelCtx, channel_id: String(chat.id), title: chat.title ?? null, checked_at: nowIso(), last_check: lastCheck(true, { method: "sendTest", title: chat.title ?? null }), last_success: { at: new Date().toISOString(), message_id: sent.first.message_id, title: "test", chat_id: sent.first.chat_id, listing_id: null } });
          return json({ ok: true, message_id: sent.first.message_id, chat_id: sent.first.chat_id, title: chat.title ?? null, results: sent.results });
        } catch (e) {
          const msg = chatValidationError(e);
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_check: lastCheck(false, { method: "sendTest", error: msg }), last_error: { at: new Date().toISOString(), text: msg, listing_id: null, ...channelCtx } });
          return json({ ok: false, error: msg });
        }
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
        if (!channelId) {
          const err = `لم تُضبط قناة تيليجرام بعد. ${channelHelp()}`;
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_check: lastCheck(false, { method: "getChannelHealth", error: err }), last_error: { at: nowIso(), text: err, listing_id: null, ...channelCtx } });
          return json({ ok: false, error: err, ...channelCtx });
        }
        try {
          const chat = await tg(token, "getChat", { chat_id: channelId });
          let botIsAdmin = false;
          let botStatus = "unknown";
          let botUsername: string | null = null;
          try {
            const me = await tg(token, "getMe");
            botUsername = me.username ?? null;
            const member = await tg(token, "getChatMember", { chat_id: channelId, user_id: me.id });
            botStatus = member.status;
            botIsAdmin = member.status === "administrator" || member.status === "creator";
          } catch { /* bot may not be in the channel */ }
          let health: any = {};
          try {
            const admin = createClient(ENV("SUPABASE_URL"), ENV("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
            const { data } = await admin.from("app_config").select("value").eq("key", "telegram_health").maybeSingle();
            health = data?.value && typeof data.value === "object" ? data.value : {};
          } catch { health = {}; }
          const check = lastCheck(true, { method: "getChannelHealth", bot_username: botUsername, title: chat.title ?? null, bot_status: botStatus, is_admin: botIsAdmin });
          await recordChannelHealth({ ...channelCtx, channel_id: String(chat.id), title: chat.title ?? null, bot_is_admin: botIsAdmin, bot_status: botStatus, checked_at: check.at, last_check: check });
          return json({
            ok: true, channel_id: String(chat.id), chat_ids: channelIds, channel_source: resolved.source, channel_env_var: "TELEGRAM_CHANNEL_ID", title: chat.title ?? null, username: chat.username ?? null,
            type: chat.type, bot_status: botStatus, is_admin: botIsAdmin,
            last_success: health.last_success ?? null, last_error: health.last_error ?? null, last_check: check,
          });
        } catch (e) {
          const msg = chatValidationError(e);
          const check = lastCheck(false, { method: "getChannelHealth", error: msg });
          await recordChannelHealth({ ...channelCtx, checked_at: check.at, last_check: check, last_error: { at: check.at, text: msg, listing_id: null, ...channelCtx } });
          return json({ ok: false, error: msg, ...channelCtx, last_check: check });
        }
      }
      case "publishListing": {
        const listingId = String(body.listingId || body.id || "").trim();
        if (!listingId) return json({ ok: false, error: "BAD_REQUEST: listingId required" }, 400);
        const url = ENV("SUPABASE_URL"); const service = ENV("SUPABASE_SERVICE_ROLE_KEY");
        const admin = createClient(url, service, { auth: { persistSession: false } });
        const { data: row, error: rowErr } = await admin.from("listings").select("*").eq("id", listingId).maybeSingle();
        if (rowErr) return json({ ok: false, error: rowErr.message }, 200);
        if (!row) return json({ ok: false, error: "LISTING_NOT_FOUND" }, 200);
        if (row.status !== "active") {
          return json({ ok: false, error: `LISTING_NOT_ACTIVE: status=${row.status} (blocked/pending/rejected are never published)` }, 200);
        }
        const gate = validateForPublish(row);
        if (!gate.ok) {
          return json({ ok: false, error: `QUALITY_GATE: لا يمكن النشر — الحقول الناقصة: ${gate.missing.join("، ")}`, missing: gate.missing }, 200);
        }
        if (row.telegram_message_id) {
          return json({ ok: true, already_published: true, message_id: row.telegram_message_id });
        }
        if (!channelId) {
          const msg = `لم تُضبط قناة تيليجرام بعد. ${channelHelp()}`;
          await recordChannelHealth({ last_error: { at: new Date().toISOString(), text: msg, listing_id: listingId } });
          return json({ ok: false, error: msg });
        }
        try {
          // v6.37.0: near-duplicate guard — hold for review, never send.
          const { data: pubs } = await admin.from("listings").select("id,title,description,source_url,price,currency,contact_phone,fields").eq("status", "active").neq("id", listingId).limit(2000);
          if ((pubs || []).some((a: any) => isNearDuplicatePublished({ ...row, source_key: row.source_url }, a))) {
            await admin.from("listings").update({ status: "pending_review", admin_note: "محجوز v6.37.0 — تشابه مع منشور قائم (نفس الهاتف والسعر وعنوان/وصف مشابه)" }).eq("id", listingId);
            return json({ ok: false, held: true, error: "NEAR_DUPLICATE: حُجز الإعلان للمراجعة ولم يُرسل" }, 200);
          }
          const sent = await sendChannelMessage(token, channelIds, (id) => sendListingToChat(tg, token, id, row), true);
          await admin.from("listings").update({
            telegram_message_id: sent.first.message_id,
            telegram_published_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }).eq("id", listingId);
          await recordChannelHealth({
            ...channelCtx, checked_at: nowIso(),
            last_success: { at: new Date().toISOString(), message_id: sent.first.message_id, title: row.title ?? null, listing_id: listingId, chat_id: sent.first.chat_id },
          });
          return json({ ok: true, message_id: sent.first.message_id, chat_id: sent.first.chat_id, results: sent.results });
        } catch (e) {
          const msg = chatValidationError(e);
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_error: { at: new Date().toISOString(), text: msg, listing_id: listingId, ...channelCtx } });
          return json({ ok: false, error: msg }, 200);
        }
      }
      case "publishManual": {
        if (!channelId) return json({ ok: false, error: `لم تُضبط قناة تيليجرام بعد. ${channelHelp()}` });
        const text = String(body.text || "VIP Yemen - Telegram test - OK");
        try {
          const sent = await sendChannelMessage(token, channelIds, (id) => ({ chat_id: id, text, disable_web_page_preview: true }));
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_success: { at: new Date().toISOString(), message_id: sent.first.message_id, title: "manual", chat_id: sent.first.chat_id } });
          return json({ ok: true, message_id: sent.first.message_id, chat_id: sent.first.chat_id, text, results: sent.results });
        } catch (e) {
          const msg = chatValidationError(e);
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_error: { at: new Date().toISOString(), text: msg, listing_id: null, ...channelCtx } });
          return json({ ok: false, error: msg }, 200);
        }
      }
      case "getChannelSetup": {
        const me = await tg(token, "getMe");
        return json({ ok: true, bot_username: me.username, channel_configured: Boolean(channelId), channel_id: channelId || null, chat_ids: channelIds, channel_source: resolved.source, saved_title: resolved.stored?.title ?? null });
      }
      case "saveTelegram": {
        const raw = body.chatIds ?? body.chatId ?? body.channel_id ?? body.channelId ?? body.chat_ids ?? resolved.stored?.chat_ids ?? resolved.stored?.chat_id ?? "";
        const ids = parseChatIds(raw);
        if (!ids.length) return json({ ok: false, error: `أدخل معرف القناة أولاً. ${channelHelp()}` });
        let botUsername = "";
        try { botUsername = (await tg(token, "getMe"))?.username || ""; } catch { /* optional */ }
        const chats: any[] = [];
        for (const id of ids) {
          try {
            const chat = await tg(token, "getChat", { chat_id: id });
            chats.push({ chat_id: String(chat.id ?? id), normalized: id, title: chat.title ?? null, username: chat.username ?? null, type: chat.type ?? null });
          } catch (e) {
            const err = chatValidationError(e, botUsername);
            await recordChannelHealth({ channel_id: id, channel_ids: [id], channel_source: "settings_input", channel_env_var: null, checked_at: nowIso(), last_check: { at: nowIso(), method: "saveTelegram", ok: false, chat_id: id, error: err }, last_error: { at: nowIso(), text: err, listing_id: null, chat_id: id, channel_source: "settings_input" } });
            return json({ ok: false, error: err, chat_id: id, normalized: id });
          }
        }
        const value = {
          chat_id: chats[0].chat_id, chat_ids: chats.map((c) => c.chat_id), normalized: ids,
          title: chats[0].title, username: chats[0].username, chats,
          verified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        };
        try {
          const admin = createClient(ENV("SUPABASE_URL"), ENV("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
          const { error } = await setAppConfig(admin, "telegram_channel", value);
          if (error) return json({ ok: false, error: `تعذّر حفظ معرف القناة: ${error.message}` });
        } catch (e) {
          return json({ ok: false, error: `تعذّر حفظ معرف القناة: ${String((e as Error)?.message || e)}` });
        }
        await recordChannelHealth({ channel_id: chats[0].chat_id, channel_ids: chats.map((c) => c.chat_id), title: chats[0].title, channel_source: "settings", channel_env_var: null, checked_at: nowIso(), last_check: { at: nowIso(), method: "saveTelegram", ok: true, chat_id: chats[0].chat_id, title: chats[0].title, bot_username: botUsername } });
        return json({ ok: true, ready: true, channel_id: chats[0].chat_id, chat_ids: chats.map((c) => c.chat_id), title: chats[0].title, chats, token_stored: false });
      }
      case "setBotProfile": {
        // Profile changes are locked: only ADMIN_IDS from env may change them.
        const actor = String(body.telegram_user_id || body.telegram_id || "").trim();
        if (!actor || !adminTelegramIds().has(actor)) {
          await auditBotProfile({
            actor: actor || null,
            action: "profile_update_denied",
            ok: false,
            detail: "actor is not in ADMIN_IDS",
          });
          return json({ ok: false, error: "FORBIDDEN: only ADMIN_IDS can change the bot profile" }, 403);
        }
        const name = String(body.name || "").trim();
        const desc = String(body.description || "").trim();
        const shortDesc = String(body.short_description || "").trim();
        const updated: string[] = [];
        if (name) { await tg(token, "setMyName", { name }); updated.push("name"); }
        if (desc) { await tg(token, "setMyDescription", { description: desc }); updated.push("description"); }
        if (shortDesc) { await tg(token, "setMyShortDescription", { short_description: shortDesc }); updated.push("short_description"); }
        for (const field of updated) {
          await auditBotProfile({ actor, action: "profile_update", field, ok: true });
        }
        const me = await tg(token, "getMe");
        return json({ ok: true, username: me.username, name: me.first_name, updated });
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
      case "enforceBotProfile": {
        const result = await enforceBotProfile(token, { force: true, actor: "admin" });
        return json({ ok: true, ...result });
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
        const { error } = await setAppConfig(admin, "telegram_channel_state", value);
        if (error) return json({ ok: false, error: error.message }, 200);
        return json({ ok: true, ...value });
      }
      case "requestChannelCheck": {
        try {
          const chat = channelId ? await tg(token, "getChat", { chat_id: channelId }) : null;
          if (chat) await recordChannelHealth({ ...channelCtx, channel_id: String(chat.id), title: chat.title ?? null, checked_at: nowIso(), last_check: lastCheck(true, { method: "requestChannelCheck", title: chat.title ?? null }) });
          return json({ ok: true, checked: true, channel: chat ? { id: String(chat.id), title: chat.title ?? null } : null, channel_id: channelId || null, channel_source: resolved.source });
        } catch (e) {
          const msg = chatValidationError(e);
          await recordChannelHealth({ ...channelCtx, checked_at: nowIso(), last_check: lastCheck(false, { method: "requestChannelCheck", error: msg }), last_error: { at: nowIso(), text: msg, listing_id: null, ...channelCtx } });
          return json({ ok: false, error: msg, ...channelCtx });
        }
      }
      case "repush": {
        const text = String(body.text || "VIP Yemen - Telegram repush test - OK");
        if (!channelId) return json({ ok: false, error: `لم تُضبط قناة تيليجرام بعد. ${channelHelp()}` });
        const sent = await sendChannelMessage(token, channelIds, (id) => ({ chat_id: id, text, disable_web_page_preview: true }));
        return json({ ok: true, message_id: sent.first.message_id, chat_id: sent.first.chat_id, results: sent.results });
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
