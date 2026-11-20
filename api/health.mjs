/**
 * /api/health — فحص جاهزية المنصة (Vercel + Supabase + Upstash).
 *
 * يعيد 200 دائماً مع حالة واضحة لكل خدمة، حتى يستطيع أي مراقب (Uptime,
 * Keep-alive, لوحة التحكم) قراءة الحالة دون تفسير رموز HTTP:
 *
 *   { status: "ok" | "degraded", checks: { vercel, supabase, redis } }
 *
 * - Vercel: يُعدّ سليماً بمجرد تنفيذ الدالة نفسها.
 * - Supabase: طلب خفيف جداً (صف واحد) على public_cache — لا COUNT ولا SELECT *.
 * - Upstash: PING واحد عند ضبط متغيراته فقط؛ غيابه لا يُسقط المنصة.
 *
 * لا يُطبع أي سر، وكل فحص بمهلة قصيرة حتى لا يتعلق الطلب.
 */

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function deriveUrlFromKey(key) {
  const parts = key.split(".");
  if (parts.length !== 3) return "";
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
    const ref = typeof payload?.ref === "string" ? payload.ref.trim() : "";
    return /^[a-z0-9]{10,40}$/.test(ref) ? `https://${ref}.supabase.co` : "";
  } catch {
    return "";
  }
}

function supabaseTargets() {
  const key =
    env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_KEY") ||
    env("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY");
  if (!key) return [];
  const explicit = env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL").replace(
    /\/+$/,
    ""
  );
  // قد يكون SUPABASE_URL في الاستضافة قديماً؛ نجرّب أيضاً المرجع المستخرج من
  // المفتاح نفسه، فلا تعطّل قيمة قديمة فحص الجاهزية.
  const urls = [...new Set([explicit, deriveUrlFromKey(key)].filter((u) => /^https:\/\//.test(u)))];
  return urls.map((url) => ({ key, url }));
}

function redisConfig() {
  const url = env("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL").replace(/\/+$/, "");
  const token = env("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  return url && token ? { url, token } : null;
}

async function checkSupabase(targets) {
  if (targets.length === 0) return "not_configured";
  let last = "unreachable";
  for (const cfg of targets) {
    try {
      const res = await fetch(`${cfg.url}/rest/v1/public_cache?select=kind&limit=1`, {
        headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
        // مهلة أطول من بقية الفحوص: أول طلب بعد cold start يدفع ثمن TLS/DNS.
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return "ok";
      last = `error_${res.status}`;
    } catch {
      last = "unreachable";
    }
  }
  return last;
}

async function checkRedis(cfg) {
  if (!cfg) return "not_configured";
  const key = `vip:v1:health:${Date.now()}`;
  try {
    // PING يحقق الوصول فقط؛ النشر يحتاج كتابة أيضاً. التوكنز للقراءة فقط
    // تُرجع NOPERM، وهي أشهر سبب لتعطّل الكاش بصمت.
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["SET", key, "1", "EX", 30],
        ["DEL", key],
      ]),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return `error_${res.status}`;
    const body = await res.json();
    const first = Array.isArray(body) ? body[0] : null;
    if (first?.error && String(first.error).startsWith("NOPERM")) return "read_only";
    if (first?.result === "OK") return "ok";
    return "unexpected_response";
  } catch {
    return "unreachable";
  }
}

/** نتيجة الفحص تبقى 60 ثانية داخل النسخة: الفحص لا يجب أن يستهلك أوامر
 * Upstash أو قراءات Supabase عند الاستدعاء كل دقيقة من المراقبة. */
const RESULT_TTL_MS = 60_000;
let cachedResult = null;
let cachedAt = 0;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).json({ status: "error", error: "method_not_allowed" });
    return;
  }

  const now = Date.now();
  if (cachedResult && now - cachedAt < RESULT_TTL_MS) {
    res.setHeader("X-Health-Cache", "HIT");
    res.status(200).json(cachedResult);
    return;
  }

  const [supabase, redis] = await Promise.all([
    checkSupabase(supabaseTargets()),
    checkRedis(redisConfig()),
  ]);

  const checks = { vercel: "ok", supabase, redis };
  // Upstash اختياري: غيابه يقلّل الأداء ولا يُسقط الجاهزية.
  const ok = supabase === "ok" && (redis === "ok" || redis === "not_configured");

  const body = {
    status: ok ? "ok" : "degraded",
    checks,
    region: process.env.VERCEL_REGION || null,
    timestamp: new Date().toISOString(),
  };
  cachedResult = body;
  cachedAt = now;

  res.setHeader("X-Health-Cache", "MISS");
  res.status(200).json(body);
}
