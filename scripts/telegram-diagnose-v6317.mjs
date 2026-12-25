// v6.31.7 Telegram evidence script (no token is ever printed).
// 1) Reads Supabase Secrets (names + channel values) through the Management API.
// 2) Runs real getMe / getChat / getChatMember for runtime + candidate channel ids.
// 3) Writes channel_id/source/result into app_config/telegram_health.
// 4) Exports the current pending_review table and DB field statistics.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";

const REF = "yubjinfqrrikxpcuwdum";
const BASE = (process.env.SUPABASE_URL || `https://${REF}.supabase.co`).replace(/\/$/, "");
const SERVICE = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const MGMT = String(process.env.SUPABASE_ACCESS_TOKEN || "").trim();
if (!SERVICE) { console.error("missing SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const restHeaders = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

async function rest(path, opts = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, { ...opts, headers: { ...restHeaders, ...(opts.headers || {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
function normalizeChatId(input) {
  let raw = String(input ?? "").trim();
  if (!raw) return "";
  raw = raw.replace(/\s+/g, "");
  const url = raw.match(/t\.me\/([A-Za-z0-9_]+)/i);
  if (/^https?:\/\//i.test(raw)) return url ? "@" + url[1].toLowerCase() : raw;
  if (/^t\.me\//i.test(raw)) return "@" + raw.slice(5).split(/[/?]/)[0].toLowerCase();
  if (raw.startsWith("@")) return "@" + raw.slice(1).toLowerCase();
  if (raw.startsWith("+")) raw = raw.slice(1);
  if (/^\d+$/.test(raw)) {
    const digits = raw.replace(/^0+(?=\d)/, "");
    if (digits.startsWith("100") && digits.length >= 10) return "-" + digits;
    return digits;
  }
  return raw;
}
const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const yes = (v) => (v ? "نعم" : "لا");

// ---- 1) app_config snapshot ----
const configRows = await rest("app_config?select=key,value,updated_at&key=in.(telegram_health,telegram_channel)");
const cfg = Object.fromEntries((configRows || []).map((r) => [r.key, r]));
const healthBefore = cfg.telegram_health?.value ?? null;

// ---- 2) Supabase Secrets via Management API (token values never logged) ----
let secretList = [];
let mgmtError = "";
if (!MGMT) mgmtError = "SUPABASE_ACCESS_TOKEN not set in GitHub secrets";
else {
  try {
    const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/secrets`, {
      headers: { Authorization: `Bearer ${MGMT}`, Accept: "application/json" },
    });
    const text = await res.text();
    if (!res.ok) mgmtError = `HTTP ${res.status}: ${text.slice(0, 200)}`;
    else {
      const parsed = JSON.parse(text);
      secretList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.secrets) ? parsed.secrets : []);
    }
  } catch (e) { mgmtError = String(e?.message || e); }
}
// Supabase Management API returns SHA-256 digests in `value`, never the secret.
// Match digests against candidate values to prove the exact configured value.
const sbSecretDigests = new Map(secretList.map((s) => [String(s.name), String(s.value ?? "")]));
const hasSecret = (name) => sbSecretDigests.has(name);
const secretNames = secretList.map((s) => String(s.name)).sort();
const sha256 = (v) => createHash("sha256").update(String(v)).digest("hex");

const ghToken = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const token = ghToken;
const tokenSource = ghToken ? "GitHub Actions secret:TELEGRAM_BOT_TOKEN (same bot token; Supabase digest not readable)" : "none";

const candidateChannelValues = [
  "-1004412018825", "-100441201882", "1004412018825", "100441201882", "@vipyemen77", "@ViPYemen77",
];
const matchDigest = (digest) => candidateChannelValues.find((v) => sha256(v) === digest) || "";
const chanDigest = sbSecretDigests.get("TELEGRAM_CHANNEL_ID") || "";
const chatDigest = sbSecretDigests.get("TELEGRAM_CHAT_ID") || "";
const runtimeChannelRaw = chanDigest ? matchDigest(chanDigest) : "";
const legacySbChatRaw = chatDigest ? matchDigest(chatDigest) : "";
const runtimeChannel = normalizeChatId(runtimeChannelRaw);
const runtimeChannelSource = runtimeChannelRaw ? "env:TELEGRAM_CHANNEL_ID (Supabase Secrets, SHA-256 digest match)" : "none (TELEGRAM_CHANNEL_ID not in Supabase Secrets or digest did not match candidates)";
const storedChannelRow = cfg.telegram_channel?.value ?? null;
const storedChannelIds = storedChannelRow ? parseStoredIds(storedChannelRow) : [];
function parseStoredIds(row) {
  const raw = Array.isArray(row.chat_ids) && row.chat_ids.length ? row.chat_ids : (row.chat_id || row.channel_id || "");
  return (Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/)).map(normalizeChatId).filter(Boolean);
}

// ---- 3) Real Telegram calls ----
async function tg(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload ?? {}),
  });
  let data;
  try { data = await res.json(); } catch { data = { ok: false, description: "non-JSON response", error_code: res.status }; }
  return data;
}
let me = null, meRaw = null, meError = "";
if (token) {
  meRaw = await tg("getMe", {});
  if (meRaw.ok) me = meRaw.result; else meError = String(meRaw.description || "getMe failed");
} else meError = "no TELEGRAM_BOT_TOKEN available";

const candidateDefs = [];
const addCandidate = (label, value) => {
  if (!value) return;
  const used = normalizeChatId(value);
  if (!used) return;
  if (!candidateDefs.some((c) => c.used === used)) candidateDefs.push({ label, raw: value, used });
};
addCandidate("Supabase Secrets TELEGRAM_CHANNEL_ID (SHA-256 match)", runtimeChannelRaw);
addCandidate("Supabase Secrets legacy TELEGRAM_CHAT_ID (SHA-256 match)", legacySbChatRaw);
for (const id of storedChannelIds) addCandidate("app_config/telegram_channel (settings override)", id);
addCandidate("GitHub secret TELEGRAM_CHANNEL_ID", process.env.TELEGRAM_CHANNEL_ID || "");
addCandidate("GitHub secret TELEGRAM_CHAT_ID", process.env.TELEGRAM_CHAT_ID || "");
addCandidate("User-supplied correct value", "-1004412018825");
addCandidate("Hardcoded legacy test value", "-100441201882");

const results = [];
for (const c of candidateDefs) {
  if (!token) { results.push({ ...c, ok: false, error: "no token" }); continue; }
  const chatRaw = await tg("getChat", { chat_id: c.used });
  let memberRaw = null;
  if (chatRaw.ok && me?.id) memberRaw = await tg("getChatMember", { chat_id: c.used, user_id: me.id });
  const status = memberRaw?.ok ? String(memberRaw.result?.status || "") : "";
  results.push({
    ...c, ok: Boolean(chatRaw.ok), chatRaw, memberRaw,
    isAdmin: status === "administrator" || status === "creator",
    error: chatRaw.ok ? "" : `${chatRaw.description || "getChat failed"} (code ${chatRaw.error_code ?? "?"})`,
  });
}
const runtimeResult = runtimeChannel
  ? results.find((r) => r.used === runtimeChannel && (r.label.startsWith("Supabase Secrets TELEGRAM_CHANNEL_ID") || r.label.startsWith("Supabase Secrets legacy")))
  : null;
const correctResult = results.find((r) => r.used === "-1004412018825");

// ---- 4) Persist health with exact channel id + source ----
const checkAt = new Date().toISOString();
const effectiveRuntime = storedChannelIds.length
  ? { id: storedChannelIds[0], source: "settings:app_config/telegram_channel", storage: "app_config", envVar: null, res: results.find((r) => r.used === storedChannelIds[0]) }
  : { id: runtimeChannel, source: "env:TELEGRAM_CHANNEL_ID", storage: "Supabase Secrets", envVar: "TELEGRAM_CHANNEL_ID", res: runtimeResult };
const runtimeCheck = effectiveRuntime.id && effectiveRuntime.res
  ? {
      at: checkAt, channel_id: effectiveRuntime.res.used, channel_ids: [effectiveRuntime.res.used],
      channel_source: effectiveRuntime.source,
      storage: effectiveRuntime.storage, env_var: effectiveRuntime.envVar,
      bot_username: me?.username ?? null, get_chat_ok: effectiveRuntime.res.ok,
      chat_title: effectiveRuntime.res.chatRaw?.result?.title ?? null,
      is_admin: effectiveRuntime.res.isAdmin, bot_status: effectiveRuntime.res.memberRaw?.result?.status ?? "unknown",
      error: effectiveRuntime.res.ok ? null : effectiveRuntime.res.error,
    }
  : {
      at: checkAt, channel_id: effectiveRuntime.id || null, channel_ids: effectiveRuntime.id ? [effectiveRuntime.id] : [],
      channel_source: runtimeChannelSource, storage: "Supabase Secrets", env_var: "TELEGRAM_CHANNEL_ID",
      bot_username: me?.username ?? null, get_chat_ok: false, chat_title: null, is_admin: false,
      bot_status: "unknown", error: effectiveRuntime.id ? "getChat not run" : "TELEGRAM_CHANNEL_ID digest not matched / not set in Supabase Secrets",
    };
const legacyRuntimeCheckOld = runtimeResult
  ? {
      at: checkAt, channel_id: runtimeResult.used, channel_ids: [runtimeResult.used],
      channel_source: runtimeResult.label.startsWith("Supabase Secrets legacy") ? "env:TELEGRAM_CHAT_ID (legacy, removed)" : "env:TELEGRAM_CHANNEL_ID",
      storage: "Supabase Secrets", env_var: runtimeResult.label.startsWith("Supabase Secrets legacy") ? "TELEGRAM_CHAT_ID" : "TELEGRAM_CHANNEL_ID",
      bot_username: me?.username ?? null, get_chat_ok: runtimeResult.ok,
      chat_title: runtimeResult.chatRaw?.result?.title ?? null,
      is_admin: runtimeResult.isAdmin, bot_status: runtimeResult.memberRaw?.result?.status ?? "unknown",
      error: runtimeResult.ok ? null : runtimeResult.error,
    }
  : {
      at: checkAt, channel_id: runtimeChannel || null, channel_ids: runtimeChannel ? [runtimeChannel] : [],
      channel_source: runtimeChannelSource, storage: "Supabase Secrets", env_var: "TELEGRAM_CHANNEL_ID",
      bot_username: me?.username ?? null, get_chat_ok: false, chat_title: null, is_admin: false,
      bot_status: "unknown", error: runtimeChannel ? "getChat not run" : "TELEGRAM_CHANNEL_ID is not set in Supabase Secrets",
    };
const verified = correctResult ? {
  channel_id: correctResult.used, get_chat_ok: correctResult.ok,
  chat_title: correctResult.chatRaw?.result?.title ?? null,
  is_admin: correctResult.isAdmin, bot_status: correctResult.memberRaw?.result?.status ?? "unknown",
  error: correctResult.ok ? null : correctResult.error,
} : null;
const healthNext = {
  ...(healthBefore && typeof healthBefore === "object" ? healthBefore : {}),
  channel_id: runtimeCheck.channel_id,
  channel_ids: runtimeCheck.channel_ids,
  channel_source: runtimeCheck.channel_source,
  channel_env_var: "TELEGRAM_CHANNEL_ID",
  checked_at: checkAt,
  last_check: runtimeCheck,
  verified_channel: verified,
  updated_at: checkAt,
};
if (!runtimeCheck.get_chat_ok) {
  healthNext.last_error = {
    at: checkAt, text: String(runtimeCheck.error || "chat not found"), listing_id: null,
    channel_id: runtimeCheck.channel_id, channel_ids: runtimeCheck.channel_ids,
    channel_source: runtimeCheck.channel_source, env_var: "TELEGRAM_CHANNEL_ID",
  };
} else {
  // getChat succeeded: clear any stale error (including old pre-fix chat not found).
  healthNext.last_error = null;
}
const updatedRows = await rest("app_config?key=eq.telegram_health&select=key", {
  method: "PATCH", headers: { Prefer: "return=representation" },
  body: JSON.stringify({ value: healthNext, updated_at: checkAt }),
});
if (!updatedRows || !updatedRows.length) {
  await rest("app_config", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify([{ key: "telegram_health", value: healthNext, updated_at: checkAt }]) });
}

// ---- 5) DB pending table + stats ----
const pending = await rest("listings?select=id,title,description,status,category,price,currency,city,contact_phone,source_url,source_name,fields&status=eq.pending_review&order=created_at.asc&limit=300");
const allStatuses = await rest("listings?select=status&limit=2000");
const statusCounts = {};
for (const r of allStatuses || []) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
const rejected = await rest("listings?select=id,fields,admin_note,status&status=eq.rejected&limit=1000");
const v6316Rejected = rejected.filter((x) => String(x.fields?.rejectedBy || "").startsWith("v6316") || String(x.fields?.rejectedBy || "").startsWith("v6.31.6"));
const bySource = {}, byCurrency = {}, missingPhone = [], shortDesc = [], cityValues = {};
for (const r of pending) {
  const src = /sanaaonline/i.test(String(r.source_url)) ? "sanaaonline.net" : /sakank/i.test(String(r.source_url)) ? "sakank.com" : String(r.source_url);
  bySource[src] = (bySource[src] || 0) + 1;
  const cur = r.fields?.currency || r.currency || "—";
  byCurrency[cur] = (byCurrency[cur] || 0) + 1;
  const phone = r.fields?.phone || r.contact_phone || "";
  if (!phone) missingPhone.push(r.title);
  if (String(r.description || "").length < 40) shortDesc.push(r.title);
  cityValues[r.city || "—"] = (cityValues[r.city || "—"] || 0) + 1;
}

let md = `# ViP Yemen v6.31.7 — أدلة تيليجرام وبيانات pending_review\n\n- وقت الفحص: ${checkAt}\n- لا توكن مكتوب في هذا التقرير.\n\n`;
md += `## 1) المصدر وقت التشغيل\n\n`;
md += `- كود الدوال يقرأ \`Deno.env.get("TELEGRAM_CHANNEL_ID")\` (Supabase Edge Functions). لا يقرأ Vercel ولا GitHub.\n`;
md += `- Supabase Secrets (Management API): ${mgmtError ? "تعذّر القراءة: " + esc(mgmtError) : "متاحة"}.\n`;
md += `- أسماء الأسرار الموجودة: ${esc(secretNames.join(", ") || "—")}\n`;
md += `- TELEGRAM_BOT_TOKEN موجود في Supabase Secrets: ${yes(hasSecret("TELEGRAM_BOT_TOKEN"))} · في GitHub Secrets: ${yes(Boolean(ghToken))} · التوكن المستعمل في الفحص: ${esc(tokenSource)}\n`;
md += `- SHA-256 لسر TELEGRAM_CHANNEL_ID في Supabase: \`${esc(chanDigest || "—")}\` · مطابقة المرشحين: ${runtimeChannelRaw ? `\`${esc(runtimeChannelRaw)}\`` : "لا تطابق"}\n`;
md += `- SHA-256 لسر TELEGRAM_CHAT_ID القديم في Supabase: \`${esc(chatDigest || "—")}\` · مطابقة المرشحين: ${legacySbChatRaw ? `\`${esc(legacySbChatRaw)}\`` : "لا تطابق"}\n`;
md += `- app_config/telegram_channel (يتجاوز البيئة): ${storedChannelRow ? `\`${esc(JSON.stringify(storedChannelRow))}\`` : "غير موجود"}\n`;
md += `- GitHub Secrets TELEGRAM_CHANNEL_ID: ${process.env.TELEGRAM_CHANNEL_ID ? `\`${esc(process.env.TELEGRAM_CHANNEL_ID)}\`` : "غير موجود"} · TELEGRAM_CHAT_ID: ${process.env.TELEGRAM_CHAT_ID ? `\`${esc(process.env.TELEGRAM_CHAT_ID)}\`` : "غير موجود"}\n\n`;
md += `## 2) getMe و getChat (نص النتيجة كما أعادها تيليجرام)\n\n`;
md += `- اسم البوت: ${me ? `@${esc(me.username)} (${esc(me.first_name)}، id=${esc(me.id)})` : esc(meError)}\n`;
if (meRaw) md += `- getMe الخام: \`${esc(JSON.stringify(meRaw))}\`\n`;
md += `\n| المصدر | المعرّف المستعمل | getChat | العنوان | getChatMember | مشرف؟ |\n|---|---|---|---|---|---|\n`;
for (const r of results) {
  md += `| ${esc(r.label)} | \`${esc(r.used)}\` | ${esc(JSON.stringify(r.chatRaw))} | ${esc(r.chatRaw?.result?.title ?? "—")} | ${r.memberRaw ? esc(JSON.stringify(r.memberRaw)) : "—"} | ${yes(r.isAdmin)} |\n`;
}
const runtimeCand = effectiveRuntime.res || null;
if (runtimeCand) md += `\n- نتيجة getChat للمعرّف المستعمل وقت التشغيل (\`${esc(runtimeCand.used)}\`، المصدر: ${esc(effectiveRuntime.source)}): \`${esc(JSON.stringify(runtimeCand.chatRaw))}\`\n`;
if (correctResult) md += `- نتيجة getChat للمعرّف الصحيح \`-1004412018825\`: \`${esc(JSON.stringify(correctResult.chatRaw))}\`\n- getChatMember للبوت في القناة الصحيحة: \`${esc(JSON.stringify(correctResult.memberRaw))}\` · مشرف؟ ${yes(correctResult.isAdmin)}\n`;

md += `\n## 3) telegram_health قبل/بعد\n\n`;
md += `قبل:\n\`\`\`json\n${JSON.stringify(healthBefore, null, 2)}\n\`\`\`\n\n`;
md += `بعد:\n\`\`\`json\n${JSON.stringify(healthNext, null, 2)}\n\`\`\`\n\n`;

md += `## 4) حالة قاعدة البيانات\n\n`;
md += `- حسب الحالة: ${esc(JSON.stringify(statusCounts))}\n`;
md += `- pending_review حسب المصدر: ${esc(JSON.stringify(bySource))}\n`;
md += `- pending_review حسب العملة: ${esc(JSON.stringify(byCurrency))}\n`;
md += `- pending_review حسب المدينة: ${esc(JSON.stringify(cityValues))}\n`;
md += `- بلا هاتف: ${missingPhone.length ? esc(missingPhone.join("؛ ")) : "0"}\n`;
md += `- وصف أقل من 40 حرفاً: ${shortDesc.length ? esc(shortDesc.join("؛ ")) : "0"}\n`;
md += `- مرفوض في دفعة v6.31.6: ${v6316Rejected.length}\n\n`;
md += `## 5) جدول pending_review (${pending.length})\n\n`;
md += `| # | العنوان | السعر | العملة | مصدر العملة | الهاتف | المدينة | الحي | طول الوصف | صورة |\n|---|---|---|---|---|---|---|---|---|---|\n`;
pending.forEach((r, i) => {
  const f = r.fields || {};
  const price = r.price ? Number(r.price).toLocaleString("en-US") : "غير مذكور";
  md += `| ${i + 1} | ${esc(r.title)} | ${esc(price)} | ${esc(f.currency || r.currency || "—")} | ${esc(f.currencySource || "—")} | ${esc(f.phone || r.contact_phone || "—")} | ${esc(r.city || "—")} | ${esc(f.district || "—")} | ${String(r.description || "").length} | ${yes(r.image_url || f.imageUrl || (Array.isArray(f.images) && f.images.length))} |\n`;
});

const out = "release/v6.31.7/TELEGRAM_EVIDENCE.md";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, md, "utf8");
console.log(md);
console.log(`WROTE ${out} pending=${pending.length}`);
