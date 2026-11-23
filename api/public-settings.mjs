/**
 * GET /api/public-settings — إعدادات المنصة العامة من Supabase مباشرة.
 *
 * لماذا: لوحة التحكم كانت المصدر الوحيد للإعدادات عبر Convex. هذا المسار
 * يقرأ جدول `settings` في Supabase (مفتاح/قيمة) بلا أي اعتماد على Convex،
 * فتظل روابط متاجر التطبيقات والبيانات العامة تعمل حتى لو تعطّل Convex.
 *
 * الأمان: قائمة مفاتيح بيضاء صارمة فقط، والقراءة عامة (RLS للقراءة فقط).
 * المطلوب في البيئة: SUPABASE_URL + (SUPABASE_ANON_KEY أو SERVICE_ROLE_KEY).
 */
const PUBLIC_KEYS = [
  "brandName",
  "brandTagline",
  "whatsappNumber",
  "phone",
  "email",
  "address",
  "facebook",
  "tiktok",
  "instagram",
  "twitter",
  "linkedin",
  "youtube",
  "telegram",
  "androidDownloadUrl",
  "iosDownloadUrl",
  "appStores",
];

const MEMORY_TTL_MS = 60_000;
const memory = { at: 0, body: null };

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (value && String(value).trim()) return String(value).trim();
  }
  return "";
}

/** يستخرج عنوان المشروع من مفتاح خدمة Supabase (JWT) عند غياب SUPABASE_URL. */
function deriveUrlFromKey(key) {
  try {
    const payload = key.split(".")[1];
    if (!payload) return "";
    const json = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
    return json.ref ? `https://${json.ref}.supabase.co` : "";
  } catch {
    return "";
  }
}

export default async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

  if (req.method !== "GET") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }

  if (memory.body && Date.now() - memory.at < MEMORY_TTL_MS) {
    res.setHeader("X-Cache", "MEMORY");
    res.status(200).json(memory.body);
    return;
  }

  const key =
    env("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY") ||
    env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE", "SUPABASE_SERVICE_KEY");
  const urls = [
    env("SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_PROJECT_URL").replace(/\/+$/, ""),
    deriveUrlFromKey(key),
  ].filter((url) => /^https:\/\//.test(url));

  if (!key || !urls.length) {
    // لا نكسر الواجهة: العميل يعود إلى القيم الافتراضية المضبوطة في الكود.
    res.status(200).json({ settings: {}, source: "unconfigured" });
    return;
  }

  const query = `/rest/v1/settings?select=key,value,updated_at&key=in.(${PUBLIC_KEYS.map(
    (k) => `"${k}"`
  ).join(",")})`;

  for (const base of [...new Set(urls)]) {
    try {
      const response = await fetch(`${base}${query}`, {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
        },
      });
      if (!response.ok) continue;
      const rows = await response.json();
      if (!Array.isArray(rows)) continue;
      const settings = {};
      let updatedAt = 0;
      for (const row of rows) {
        if (!row || typeof row.key !== "string") continue;
        settings[row.key] = row.value;
        const at = Date.parse(row.updated_at ?? "");
        if (Number.isFinite(at) && at > updatedAt) updatedAt = at;
      }
      const body = { settings, updatedAt, source: "supabase", host: new URL(base).host };
      memory.at = Date.now();
      memory.body = body;
      res.setHeader("X-Source", "supabase");
      res.status(200).json(body);
      return;
    } catch {
      /* جرّب العنوان التالي */
    }
  }

  res.status(200).json({ settings: {}, source: "unreachable" });
}
