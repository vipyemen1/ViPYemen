// Supabase Edge Function: automation-worker (v6.31.0)
// Processes the system_jobs queue atomically: claim -> execute -> complete or
// fail with backoff. Handles telegram_publish with no double publishing.
// Auth: service_role key, x-ingest-secret (INGEST_SECRET), or active admin JWT.
// Deploy: supabase functions deploy automation-worker --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeChatId, parseChatIds, chatValidationError, channelHelp } from "../_shared/telegram.ts";
import { validateForPublish, isNearDuplicatePublished } from "../_shared/quality.ts";
import { sendListingToChat } from "../_shared/telegramFormat.ts";
import { setAppConfig } from "../_shared/appConfig.ts";
import { isServiceRoleKey } from "../_shared/auth.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ingest-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const ENV = (k: string) => Deno.env.get(k) ?? "";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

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

async function recordHealth(sb: any, entry: Record<string, unknown>) {
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "telegram_health").maybeSingle();
    const prev = data?.value && typeof data.value === "object" ? data.value : {};
    await setAppConfig(sb, "telegram_health", { ...prev, ...entry, updated_at: new Date().toISOString() });
  } catch { /* health must never break a job */ }
}

async function resolveChannels(sb: any) {
  let ids: string[] = [];
  let source = "none";
  let paused = false;
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "telegram_channel").maybeSingle();
    const row = data?.value && typeof data.value === "object" ? data.value : {};
    ids = parseChatIds(Array.isArray(row.chat_ids) && row.chat_ids.length ? row.chat_ids : (row.chat_id || row.channel_id || ""));
    if (ids.length) source = "settings";
  } catch { /* fall back to env */ }
  if (!ids.length) {
    // Single supported variable: TELEGRAM_CHANNEL_ID (Supabase Edge Function Secrets).
    ids = parseChatIds(ENV("TELEGRAM_CHANNEL_ID")).map((v) => normalizeChatId(v)).filter(Boolean);
    if (ids.length) source = "env:TELEGRAM_CHANNEL_ID";
  }
  try {
    const { data } = await sb.from("app_config").select("value").eq("key", "telegram_channel_state").maybeSingle();
    paused = Boolean(data?.value?.paused);
  } catch { paused = false; }
  return { ids: [...new Set(ids)], source, paused };
}

async function sendToChannels(token: string, ids: string[], makePayload: (id: string) => Record<string, unknown> | Promise<any>, prebuilt = false) {
  const results: any[] = [];
  let firstOk: any = null;
  let lastErr = "";
  for (const id of ids) {
    try {
      const payload = await makePayload(id);
      const sent = prebuilt ? payload : await tg(token, "sendMessage", payload);
      const r = { ok: true, chat_id: String(sent.chat?.id ?? id), message_id: sent.message_id };
      results.push(r);
      if (!firstOk) firstOk = r;
    } catch (e) {
      lastErr = String((e as Error)?.message || e);
      results.push({ ok: false, chat_id: id, error: lastErr });
    }
  }
  if (!firstOk) throw new Error(lastErr || "TELEGRAM_API: send failed");
  return { first: firstOk, results };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);

  try {
    const supabaseUrl = ENV("SUPABASE_URL");
    const serviceKey = ENV("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return json({ ok: false, error: "missing_env" }, 500);
    const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // ---- Auth gate (never open to anonymous callers) ----
    const auth = req.headers.get("Authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const ingestSecret = ENV("INGEST_SECRET") || "";
    let authorized = (await isServiceRoleKey(supabaseUrl, bearer, serviceKey)) || Boolean(ingestSecret && req.headers.get("x-ingest-secret") === ingestSecret);
    if (!authorized && bearer) {
      const { data: u } = await sb.auth.getUser(bearer);
      if (u?.user?.id) {
        const { data: p } = await sb.from("profiles").select("role,status").eq("id", u.user.id).maybeSingle();
        authorized = p?.role === "admin" && p?.status === "active";
      }
    }
    if (!authorized) return json({ ok: false, error: "UNAUTHORIZED: admin JWT, service role key or x-ingest-secret required" }, 401);

    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* empty body */ }
    const action = String(body.action || "run");
    const startedAt = new Date().toISOString();

    if (action === "health") {
      const { data, error } = await sb.rpc("system_health");
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, health: data });
    }
    if (action === "status") {
      const { data, error } = await sb.from("system_jobs").select("status").limit(5000);
      if (error) return json({ ok: false, error: error.message }, 500);
      const counts: Record<string, number> = { pending: 0, running: 0, done: 0, failed: 0 };
      for (const r of (data || []) as any[]) counts[r.status] = (counts[r.status] || 0) + 1;
      return json({ ok: true, counts });
    }

    // v6.39.0: auto_publish_paused is the single pause key for both
    // automation-worker and auto-ingest. Paused = no job is claimed.
    // v6.36.3: explicit kill switch only (default OFF = worker processes jobs).
    let autoPublishPaused = false;
    try {
      const { data: ac } = await sb.from("app_config").select("value").eq("key", "automation_control").maybeSingle();
      autoPublishPaused = ac?.value?.auto_publish_paused === true;
    } catch { autoPublishPaused = false; }
    if (action === "run" && autoPublishPaused) {
      return json({ ok: true, paused: true, skipped: "auto_publish_paused", claimed: 0, done: 0, skipped_count: 0, retried: 0, failed: 0, results: [] });
    }

    const workerName = String(body.worker || "automation-worker").slice(0, 60);
    const limit = Math.min(Math.max(Number(body.limit) || 10, 1), 50);
    const { data: jobs, error: claimErr } = await sb.rpc("claim_system_jobs", { p_limit: limit, p_worker: workerName });
    if (claimErr) return json({ ok: false, error: claimErr.message }, 500);

    const token = ENV("TELEGRAM_BOT_TOKEN") || "";
    const channels = await resolveChannels(sb);
    const results: any[] = [];
    let done = 0; let retried = 0; let failed = 0; let skipped = 0;

    for (const job of (jobs || []) as any[]) {
      const jobType = String(job.job_type || "");
      try {
        if (jobType === "telegram_publish") {
          const listingId = String(job.payload?.listing_id || job.payload?.id || "").trim();
          if (!listingId) {
            await sb.rpc("fail_system_job", { p_id: job.id, p_error: "missing_listing_id" });
            failed++; results.push({ id: job.id, type: jobType, outcome: "failed", error: "missing_listing_id" });
            continue;
          }
          const { data: listing, error: lErr } = await sb.from("listings").select("*").eq("id", listingId).maybeSingle();
          if (lErr) throw new Error(lErr.message);
          if (!listing) {
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "listing_not_found", listing_id: listingId } });
            skipped++; results.push({ id: job.id, type: jobType, outcome: "skipped", reason: "listing_not_found" });
            continue;
          }
          if (listing.status !== "active") {
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "not_active", status: listing.status, listing_id: listingId } });
            skipped++; results.push({ id: job.id, type: jobType, outcome: "skipped", reason: "not_active" });
            continue;
          }
          const gate = validateForPublish(listing);
          if (!gate.ok) {
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "quality_gate", missing: gate.missing, listing_id: listingId } });
            skipped++; results.push({ id: job.id, type: jobType, outcome: "skipped", reason: "quality_gate", missing: gate.missing });
            continue;
          }
          // v6.37.0: near-duplicate guard before sending.
          try {
            const { data: pubs } = await sb.from("listings").select("id,title,description,source_url,price,currency,contact_phone,fields").eq("status", "active").neq("id", listingId).limit(2000);
            const dup = (pubs || []).some((a: any) => isNearDuplicatePublished({ ...listing, source_key: listing.source_url }, a));
            if (dup) {
              await sb.from("listings").update({ status: "pending_review", telegram_message_id: null, telegram_published_at: null, admin_note: "محجوز v6.37.0 — تشابه مع منشور قائم (نفس الهاتف والسعر وعنوان/وصف مشابه)" }).eq("id", listingId);
              await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "near_duplicate", listing_id: listingId } });
              skipped++; results.push({ id: job.id, type: jobType, outcome: "skipped", reason: "near_duplicate" });
              continue;
            }
          } catch { /* do not block on guard error */ }
          if (listing.telegram_message_id) {
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "already_published", message_id: listing.telegram_message_id, listing_id: listingId } });
            skipped++; results.push({ id: job.id, type: jobType, outcome: "already_published" });
            continue;
          }
          if (channels.paused) throw new Error("نشر القناة موقوف مؤقتاً — سيُعاد المحاولة تلقائياً عند التشغيل");
          if (!token) throw new Error("NOT_CONFIGURED: TELEGRAM_BOT_TOKEN not set in Supabase Secrets");
          if (!channels.ids.length) throw new Error(`لم تُضبط قناة تيليجرام بعد. ${channelHelp()}`);

          try {
            const sent = await sendToChannels(token, channels.ids, (id) => sendListingToChat(tg, token, id, listing), true);
            await sb.from("listings").update({
              telegram_message_id: sent.first.message_id,
              telegram_published_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }).eq("id", listingId);
            await recordHealth(sb, {
              last_success: {
                at: new Date().toISOString(), message_id: sent.first.message_id,
                title: listing.title ?? null, listing_id: listingId, chat_id: sent.first.chat_id,
              },
              channel_id: sent.first.chat_id, channel_ids: channels.ids, channel_source: channels.source, channel_env_var: "TELEGRAM_CHANNEL_ID",
              checked_at: new Date().toISOString(),
              last_check: {
                at: new Date().toISOString(), method: "telegram_publish", ok: true, channel_id: sent.first.chat_id,
                channel_ids: channels.ids, channel_source: channels.source, channel_env_var: "TELEGRAM_CHANNEL_ID",
                title: listing.title ?? null,
              },
              last_error: null,
            });
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { message_id: sent.first.message_id, chat_id: sent.first.chat_id, channels: sent.results, listing_id: listingId } });
            done++; results.push({ id: job.id, type: jobType, outcome: "published", listing_id: listingId, message_id: sent.first.message_id });
          } catch (sendErr) {
            const msg = chatValidationError(sendErr);
            const at = new Date().toISOString();
            const ctx = { channel_id: channels.ids[0] || null, channel_ids: channels.ids, channel_source: channels.source, channel_env_var: "TELEGRAM_CHANNEL_ID" };
            await recordHealth(sb, {
              ...ctx, checked_at: at,
              last_check: { at, method: "telegram_publish", ok: false, ...ctx, error: msg, listing_id: listingId },
              last_error: { at, text: msg, listing_id: listingId, ...ctx },
            });
            const { data: failRes } = await sb.rpc("fail_system_job", { p_id: job.id, p_error: msg });
            if (failRes?.status === "failed") failed++; else retried++;
            results.push({ id: job.id, type: jobType, outcome: failRes?.status === "failed" ? "failed" : "retry", error: msg, listing_id: listingId });
          }
          continue;
        }

        if (jobType === "telegram_delete") {
          // حذف رسالة الإعلان من القناة (تنظيف عاجل أو سحب من النشر).
          const listingId = String(job.payload?.listing_id || job.payload?.id || "").trim();
          let messageId = Number(job.payload?.message_id || 0) || 0;
          if (listingId && !messageId) {
            const { data: lrow } = await sb.from("listings").select("id,telegram_message_id").eq("id", listingId).maybeSingle();
            messageId = Number(lrow?.telegram_message_id || 0) || 0;
          }
          if (!messageId) {
            await sb.rpc("complete_system_job", { p_id: job.id, p_result: { skipped: "no_telegram_message", listing_id: listingId || null } });
            skipped++; results.push({ id: job.id, type: jobType, outcome: "skipped", reason: "no_telegram_message" });
            continue;
          }
          if (!token) throw new Error("NOT_CONFIGURED: TELEGRAM_BOT_TOKEN not set in Supabase Secrets");
          if (!channels.ids.length) throw new Error(`لم تُضبط قناة تيليجرام بعد. ${channelHelp()}`);
          let deleted = 0; let notFound = 0; const errs: string[] = [];
          for (const id of channels.ids) {
            try {
              await tg(token, "deleteMessage", { chat_id: id, message_id: messageId });
              deleted++;
            } catch (delErr) {
              const msg = String((delErr as any)?.message || delErr);
              if (/message to delete not found|message_id_invalid|message can't be deleted/i.test(msg)) notFound++;
              else errs.push(msg);
            }
          }
          if (errs.length && deleted === 0 && notFound === 0) throw new Error(errs[0]);
          if (listingId) {
            await sb.from("listings").update({
              telegram_message_id: null,
              telegram_published_at: null,
              updated_at: new Date().toISOString(),
            }).eq("id", listingId);
          }
          await sb.rpc("complete_system_job", {
            p_id: job.id,
            p_result: { deleted, not_found: notFound, message_id: messageId, listing_id: listingId || null },
          });
          done++; results.push({ id: job.id, type: jobType, outcome: "deleted", listing_id: listingId || null, message_id: messageId, deleted, not_found: notFound });
          continue;
        }

        // Unknown job type: do not loop forever.
        await sb.rpc("fail_system_job", { p_id: job.id, p_error: `unknown_job_type: ${jobType}` });
        failed++; results.push({ id: job.id, type: jobType, outcome: "failed", error: "unknown_job_type" });
      } catch (jobErr) {
        const msg = String((jobErr as any)?.message || jobErr).slice(0, 400);
        const { data: failRes } = await sb.rpc("fail_system_job", { p_id: job.id, p_error: msg });
        if (failRes?.status === "failed") failed++; else retried++;
        results.push({ id: job.id, type: jobType, outcome: failRes?.status === "failed" ? "failed" : "retry", error: msg });
      }
    }

    const status = failed > 0 ? "error" : retried > 0 ? "warning" : "ok";
    const summary = { claimed: (jobs || []).length, done, skipped, retried, failed };
    try {
      await sb.rpc("record_automation_run", {
        p_run_type: "worker", p_status: status, p_summary: summary,
        p_error: failed > 0 ? results.find((r) => r.outcome === "failed")?.error : null,
        p_started_at: startedAt,
      });
    } catch { /* run log is best effort */ }
    // v6.36.3: alert admins when publishing stalls (no-op when healthy).
    try { await sb.rpc("check_publish_stall"); } catch { /* optional */ }

    return json({ ok: true, run_id: crypto.randomUUID(), ...summary, status, results });
  } catch (e) {
    return json({ ok: false, error: "internal_error", detail: String((e as any)?.message || e).slice(0, 500) }, 500);
  }
});
