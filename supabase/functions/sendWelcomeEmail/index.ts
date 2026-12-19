// Supabase Edge Function: sendWelcomeEmail
// Sends a welcome email to a new VIP Yemen user through Resend (server-side key only).
// Secrets (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY, EMAIL_FROM, WELCOME_WEBHOOK_SECRET, SITE_URL (optional)
// Deploy: supabase functions deploy sendWelcomeEmail --remote=yubjinfqrrikxpcuwdum --no-verify-jwt
// Call: POST { email, name? } with header "x-webhook-secret: <WELCOME_WEBHOOK_SECRET>"
//   Also accepts a Supabase Database Webhook payload on auth.users INSERT
//   (reads record.email and record.raw_user_meta_data / record.user_metadata).

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const ENV = (k: string) => Deno.env.get(k) ?? "";

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pickContact(body: Record<string, any>): { email: string; name: string } {
  const record = body?.record && typeof body.record === "object" ? body.record : null;
  const src = record ?? (body?.user && typeof body.user === "object" ? body.user : body);
  const meta = src?.raw_user_meta_data ?? src?.user_metadata ?? {};
  const email = String(src?.email ?? "").trim();
  const name = String(src?.name ?? src?.full_name ?? meta?.name ?? meta?.full_name ?? "").trim();
  return { email, name };
}

function welcomeEmail(name: string, siteUrl: string) {
  const safeName = name ? escapeHtml(name) : "";
  const greeting = safeName ? `مرحباً ${safeName}،` : "مرحباً بك،";
  const link = escapeHtml(siteUrl);
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <body style="margin:0;padding:24px;background:#0b1324;font-family:Tahoma,Arial,sans-serif;color:#f5f7fb;">
    <div style="max-width:560px;margin:0 auto;background:#111c33;border:1px solid #d4af37;border-radius:12px;padding:28px;">
      <h1 style="margin:0 0 12px;color:#d4af37;font-size:22px;">مرحباً بك في VIP Yemen</h1>
      <p style="margin:0 0 12px;line-height:1.8;font-size:15px;">${greeting}</p>
      <p style="margin:0 0 12px;line-height:1.8;font-size:15px;">تم إنشاء حسابك بنجاح. يمكنك الآن تصفح الإعلانات والعروض، أو نشر إعلانك الخاص مجاناً.</p>
      <p style="margin:24px 0;">
        <a href="${link}" style="display:inline-block;background:#d4af37;color:#0b1324;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;">ابدأ الاستخدام</a>
      </p>
      <p style="margin:0;line-height:1.8;font-size:13px;color:#9aa7bd;">إذا لم تطلب إنشاء هذا الحساب، تجاهل هذه الرسالة.</p>
    </div>
  </body>
</html>`;
  const text = `${greeting}\n\nتم إنشاء حسابك بنجاح في VIP Yemen. يمكنك الآن تصفح الإعلانات والعروض، أو نشر إعلانك الخاص مجاناً.\n\n${siteUrl}\n\nإذا لم تطلب إنشاء هذا الحساب، تجاهل هذه الرسالة.`;
  return { html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, reason: "METHOD_NOT_ALLOWED" }, 405);

  const apiKey = ENV("RESEND_API_KEY");
  const from = ENV("EMAIL_FROM");
  const secret = ENV("WELCOME_WEBHOOK_SECRET");
  const missing: string[] = [];
  if (!apiKey) missing.push("RESEND_API_KEY");
  if (!from) missing.push("EMAIL_FROM");
  if (!secret) missing.push("WELCOME_WEBHOOK_SECRET");
  if (missing.length) {
    return json({
      ok: false,
      reason: "NOT_CONFIGURED",
      missing_env: missing,
      error: `NOT_CONFIGURED: ${missing.join(", ")} not set in Supabase Secrets`,
    });
  }

  const provided = req.headers.get("x-webhook-secret") ?? "";
  if (provided !== secret) {
    return json({ ok: false, reason: "FORBIDDEN", error: "FORBIDDEN: bad webhook secret" }, 403);
  }

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, reason: "BAD_REQUEST", error: "BAD_REQUEST: JSON body required" }, 400);
  }

  const { email, name } = pickContact(body);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, reason: "BAD_REQUEST", error: "BAD_REQUEST: valid email is required" }, 400);
  }

  const siteUrl = ENV("SITE_URL") || "https://vi-p-yemen.vercel.app";
  const { html, text } = welcomeEmail(name, siteUrl);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "مرحباً بك في VIP Yemen",
      html,
      text,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return json({
      ok: false,
      reason: "EMAIL_SEND_FAILED",
      status: res.status,
      error: String((data as any)?.message || `RESEND_ERROR: HTTP ${res.status}`),
    });
  }
  return json({ ok: true, id: (data as any)?.id ?? null, to: email });
});
