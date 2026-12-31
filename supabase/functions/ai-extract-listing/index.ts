// Supabase Edge Function: ai-extract-listing
// The only gateway to Poe for extracting listing fields from pasted text.
// - Admin only (caller JWT must belong to an active admin profile).
// - Feature switch, model name, daily limit and max text length are read from
//   app_config/ai_extract on EVERY call (no deploy needed to stop the feature).
// - Phone numbers are removed before any text is sent to Poe.
// - The result only fills the admin edit form. Nothing is saved or published.
// Secrets (Supabase > Edge Functions > Secrets): POE_API_KEY (never in code/app).
// Deploy: supabase functions deploy ai-extract-listing

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ENV = (k: string) => Deno.env.get(k) ?? "";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const POE_URL = "https://api.poe.com/v1/chat/completions";
const POE_TIMEOUT_MS = 25000;
const FEATURE = "extract_listing";
const MODEL_FALLBACK_LIMITS = { daily: 30, maxChars: 8000 };

const SYSTEM_PROMPT = `أنت مساعد يستخرج بيانات إعلان من نص عربي (ملصق أو منشور).
أعد JSON فقط بلا أي نص قبله أو بعده، بهذه المفاتيح:
{"title":"عنوان قصير","description":"وصف منظم","price":رقم أو null,"currency":"YER أو USD أو SAR","city":"المدينة","address":"العنوان أو الحي","contact_name":"اسم جهة التواصل","contact_email":"البريد أو فراغ","category":"realestate أو jobs أو market أو emarket"}
قواعد:
- لا تخترع معلومات غير موجودة في النص. اترك الحقل نصاً فارغاً أو null إن لم يوجد.
- category: realestate للعقارات، jobs للوظائف، market للبيع العام، emarket للتسويق الإلكتروني والخدمات الرقمية.
- لا تُخرج أرقام هواتف أو واتساب في أي حقل.
- الوصف: أعد صياغة موجزة تحفظ التفاصيل المهمة.`;

function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

// Remove phone numbers before the text leaves Supabase. Covers Yemeni mobile
// numbers (7xxxxxxxx, with 0/+967/00967 prefixes), spaced/dashed forms,
// international numbers with + or 00, and long digit runs.
function scrubPhones(input: string): { text: string; removed: number } {
  let removed = 0;
  let text = normalizeDigits(input);
  const replace = (re: RegExp) => {
    text = text.replace(re, (m) => {
      removed += 1;
      return "[رقم محذوف]";
    });
  };
  replace(/\+?\d[\d\s\-().]{7,}\d/g);
  replace(/(?<!\d)00\d{9,14}(?!\d)/g);
  replace(/(?<!\d)(?:0)?7(?:\d[\s-]?){8}(?!\d)/g);
  replace(/(?<!\d)0\d{8,10}(?!\d)/g);
  replace(/(?<!\d)\d{10,15}(?!\d)/g);
  // Collapse the marker if several rules hit the same number.
  text = text.replace(/(?:\[رقم محذوف\][\s\-().]*){2,}/g, "[رقم محذوف]");
  return { text, removed };
}

function pickString(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function normalizeCategory(v: unknown): string {
  const s = String(v || "").trim().toLowerCase();
  if (["realestate", "real_estate", "aqar", "عقاري"].includes(s)) return "realestate";
  if (["jobs", "job", "وظائف", "توظيف"].includes(s)) return "jobs";
  if (["emarket", "e_marketing", "emarketing", "digital", "تسويق"].includes(s)) return "emarket";
  if (["market", "souq", "سوق"].includes(s)) return "market";
  return "market";
}

function normalizeCurrency(v: unknown): string {
  const s = String(v || "").trim().toUpperCase();
  if (["USD", "YER", "SAR"].includes(s)) return s;
  return "YER";
}

function safeFields(raw: any): Record<string, unknown> {
  const priceNum = raw?.price === null || raw?.price === undefined || raw?.price === ""
    ? null
    : Number(raw.price);
  const price = Number.isFinite(priceNum) && (priceNum as number) >= 0 ? priceNum : null;
  const out: Record<string, unknown> = {
    title: pickString(raw?.title, 200),
    description: pickString(raw?.description, 4000),
    price,
    currency: normalizeCurrency(raw?.currency),
    city: pickString(raw?.city, 80),
    address: pickString(raw?.address, 200),
    contact_name: pickString(raw?.contact_name, 120),
    contact_email: pickString(raw?.contact_email, 160),
    category: normalizeCategory(raw?.category),
  };
  // Strip any phone-like values a model might invent anyway.
  for (const k of ["title", "description", "address", "contact_name", "contact_email"]) {
    if (typeof out[k] === "string") out[k] = scrubPhones(out[k] as string).text;
  }
  return out;
}

function parseModelJson(content: string): any {
  const cleaned = content
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  try { return JSON.parse(cleaned); } catch { /* try the first JSON object */ }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1));
  }
  throw new Error("MODEL_JSON_INVALID");
}

function poeErrorMessage(status: number, bodyText: string): { code: string; message: string } {
  const lower = bodyText.toLowerCase();
  const quota = status === 402 || /points|quota|insufficient|credit|balance/.test(lower);
  if (quota) {
    return {
      code: "poe_no_points",
      message: "نفدت نقاط حساب Poe أو لا توجد نقاط كافية لتنفيذ الاستخراج. أضف نقاطاً في حساب Poe ثم أعد المحاولة، أو أدخل الحقول يدوياً.",
    };
  }
  if (status === 401 || status === 403) {
    return {
      code: "poe_auth",
      message: "مفتاح Poe غير مقبول أو انتهت صلاحيته على الخادم. راجع مفتاح POE_API_KEY في Supabase Secrets.",
    };
  }
  if (status === 429) {
    return {
      code: "poe_rate_limit",
      message: "خدمة Poe مشغولة أو تجاوزنا حد الطلبات مؤقتاً. أعد المحاولة بعد قليل، أو أدخل الحقول يدوياً.",
    };
  }
  if (status >= 500) {
    return {
      code: "poe_unavailable",
      message: "خدمة Poe غير متاحة حالياً. أعد المحاولة بعد قليل، أو أدخل الحقول يدوياً.",
    };
  }
  return {
    code: `poe_http_${status}`,
    message: "تعذر إكمال الاستخراج من Poe. راجع إعدادات النموذج في إعدادات الأدمن أو أدخل الحقول يدوياً.",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "طريقة الطلب غير مدعومة." }, 405);

  const started = Date.now();
  const url = ENV("SUPABASE_URL");
  const serviceKey = ENV("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return json({ ok: false, code: "server_config", error: "إعدادات الخادم غير مكتملة (Supabase)." }, 500);
  }
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 1) Admin-only check (before reading config or text).
  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer) {
    return json({ ok: false, code: "unauthorized", error: "يلزم تسجيل الدخول بحساب مشرف لاستخدام الاستخراج." }, 401);
  }
  const { data: authData, error: authError } = await sb.auth.getUser(bearer);
  const user = authData?.user;
  if (authError || !user) {
    return json({ ok: false, code: "unauthorized", error: "جلسة الدخول غير صالحة. سجّل الخروج ثم ادخل من جديد." }, 401);
  }
  const { data: profile, error: profileError } = await sb
    .from("profiles")
    .select("role,status")
    .eq("id", user.id)
    .maybeSingle();
  const statusOk = !profile?.status || profile.status === "active" || profile.status === "enabled";
  if (profileError || !profile || profile.role !== "admin" || !statusOk) {
    return json({ ok: false, code: "forbidden", error: "هذه الميزة متاحة لحساب مشرف نشط فقط." }, 403);
  }

  const logUsage = async (model: string, success: boolean, errorCode: string | null) => {
    const { error } = await sb.from("ai_usage").insert({
      user_id: user.id,
      feature: FEATURE,
      model: model || null,
      duration_ms: Math.max(0, Date.now() - started),
      success,
      error_code: errorCode,
    });
    if (error) console.error("ai_usage_insert_failed", error.code || "db_error");
  };

  let model = "";
  try {
    // 2) Config is read from the database on every call: the admin switch is immediate.
    const { data: cfgRow, error: cfgError } = await sb
      .from("app_config")
      .select("value")
      .eq("key", "ai_extract")
      .limit(1)
      .maybeSingle();
    if (cfgError) {
      await logUsage("", false, "config_read_failed");
      return json({ ok: false, code: "config_error", error: "تعذر قراءة إعدادات الاستخراج من قاعدة البيانات." }, 500);
    }
    const cfg = (cfgRow?.value || {}) as Record<string, unknown>;
    if (cfg.enabled !== true) {
      return json({ ok: false, code: "feature_disabled", error: "استخراج بيانات الإعلان متوقف حالياً من إعدادات الأدمن. يمكنك الإدخال يدوياً." }, 503);
    }
    model = pickString(cfg.model, 120);
    if (!model) {
      await logUsage("", false, "model_not_configured");
      return json({ ok: false, code: "model_not_configured", error: "اسم نموذج Poe غير مضبوط في إعدادات الأدمن." }, 503);
    }
    const dailyLimit = Math.min(500, Math.max(1, Number(cfg.daily_limit) || MODEL_FALLBACK_LIMITS.daily));
    const maxChars = Math.min(20000, Math.max(200, Number(cfg.max_chars) || MODEL_FALLBACK_LIMITS.maxChars));

    // 3) Read input and validate length.
    let body: any = {};
    try { body = await req.json(); } catch { /* handled below */ }
    const rawText = typeof body?.text === "string" ? body.text : "";
    const trimmed = rawText.trim();
    if (!trimmed) {
      return json({ ok: false, code: "empty_text", error: "الصق نص الإعلان أولاً ثم اضغط استخراج." }, 400);
    }
    if (trimmed.length > maxChars) {
      return json({ ok: false, code: "text_too_long", error: `النص أطول من الحد المسموح (${maxChars} حرف). قصّر النص ثم أعد المحاولة.` }, 413);
    }

    // 4) Daily per-admin limit.
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { count: usedToday, error: countError } = await sb
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("feature", FEATURE)
      .gte("created_at", dayStart.toISOString());
    if (countError) {
      await logUsage(model, false, "usage_count_failed");
      return json({ ok: false, code: "usage_error", error: "تعذر التحقق من الحد اليومي للاستخراج. أعد المحاولة بعد قليل." }, 500);
    }
    if ((usedToday || 0) >= dailyLimit) {
      await logUsage(model, false, "daily_limit");
      return json({
        ok: false,
        code: "daily_limit",
        error: `وصلت إلى الحد اليومي لاستخراج الإعلانات (${dailyLimit} طلباً). جرّب غداً أو أدخل الحقول يدوياً.`,
      }, 429);
    }

    // 5) Remove phone numbers before sending anything to Poe.
    const scrubbed = scrubPhones(trimmed);
    if (!scrubbed.text.trim()) {
      return json({ ok: false, code: "empty_after_scrub", error: "النص لا يحتوي إلا أرقام هواتف بعد الحذف. أضف وصف الإعلان." }, 400);
    }

    const apiKey = ENV("POE_API_KEY");
    if (!apiKey) {
      await logUsage(model, false, "poe_key_missing");
      return json({ ok: false, code: "poe_key_missing", error: "خدمة Poe غير مهيأة على الخادم (مفتاح POE_API_KEY غير مضبوط)." }, 503);
    }

    // 6) Call Poe (OpenAI-compatible endpoint). Never log the key or the text.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POE_TIMEOUT_MS);
    let poeRes: Response;
    try {
      poeRes = await fetch(POE_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: scrubbed.text },
          ],
        }),
        signal: controller.signal,
      });
    } catch (_e) {
      clearTimeout(timer);
      await logUsage(model, false, "poe_timeout_or_network");
      return json({ ok: false, code: "poe_timeout", error: "انتهت مهلة الاتصال بـ Poe أو تعذر الوصول إليه. أعد المحاولة بعد قليل، أو أدخل الحقول يدوياً." }, 504);
    }
    clearTimeout(timer);

    const poeText = await poeRes.text().catch(() => "");
    if (!poeRes.ok) {
      const info = poeErrorMessage(poeRes.status, poeText);
      await logUsage(model, false, info.code);
      return json({ ok: false, code: info.code, error: info.message }, poeRes.status === 402 ? 402 : 502);
    }

    let content = "";
    try {
      const payload = JSON.parse(poeText);
      const msg = payload?.choices?.[0]?.message?.content;
      if (typeof msg === "string") content = msg;
      else if (Array.isArray(msg)) content = msg.map((p: any) => typeof p === "string" ? p : p?.text || "").join("");
    } catch { content = ""; }
    if (!content) {
      await logUsage(model, false, "poe_empty_response");
      return json({ ok: false, code: "poe_empty", error: "أعاد Poe رداً فارغاً. أعد المحاولة أو أدخل الحقول يدوياً." }, 502);
    }

    let parsed: any;
    try {
      parsed = parseModelJson(content);
    } catch {
      await logUsage(model, false, "model_json_invalid");
      return json({ ok: false, code: "model_json_invalid", error: "تعذر قراءة بيانات الإعلان من رد Poe. أعد المحاولة أو أدخل الحقول يدوياً." }, 502);
    }

    const fields = safeFields(parsed);
    await logUsage(model, true, null);
    return json({
      ok: true,
      fields,
      meta: {
        model,
        phones_removed: scrubbed.removed,
        duration_ms: Math.max(0, Date.now() - started),
        daily_limit: dailyLimit,
        used_today: (usedToday || 0) + 1,
      },
    });
  } catch (e) {
    console.error("ai_extract_unexpected", String((e as Error)?.name || "error"));
    await logUsage(model, false, "unexpected");
    return json({ ok: false, code: "unexpected", error: "حدث خطأ غير متوقع أثناء الاستخراج. أعد المحاولة أو أدخل الحقول يدوياً." }, 500);
  }
});
