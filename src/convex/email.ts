// ✉️ إرسال رسالة بريد واحدة — بنفس مزوّد الحملات (مفتاح من لوحة التحكم أو
// متغير البيئة)، ليبقى هناك مصدر واحد للإرسال في المنصة.
import { action, internalAction } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";

/** بريد المنصة الرسمي للأرشيف السحابي — لا يظهر في أي واجهة عامة. */
const PLATFORM_ARCHIVE_EMAIL = "vipyemen1@outlook.com";
/** النسخة الاحتياطية — تُستخدم للأرشفة فقط ولا تُعرض للعملاء. */
const PLATFORM_BACKUP_EMAIL = "vipyemen.bot@gmail.com";

async function deliverEmail(
  ctx: any,
  to: string,
  subject: string,
  html: string
): Promise<{ ok: boolean; reason?: string }> {
  const config = (await ctx.runQuery(internal.campaigns.getEmailSettingsInternal, {
    empty: true,
  })) as Record<string, unknown>;

  const key =
    (typeof config.emailProviderKey === "string" ? config.emailProviderKey.trim() : "") ||
    process.env.RESEND_API_KEY?.trim() ||
    "";
  if (!key) {
    return {
      ok: false,
      reason:
        "مزوّد البريد غير مهيأ — أدخل مفتاح المزوّد من لوحة التحكم ← «إعداد البريد الإلكتروني»",
    };
  }

  const fromName =
    (typeof config.emailFromName === "string" && config.emailFromName.trim()) || "ViP Yemen";
  const fromAddress =
    (typeof config.emailFromAddress === "string" && config.emailFromAddress.trim()) ||
    "onboarding@resend.dev";
  const replyTo = typeof config.emailReplyTo === "string" ? config.emailReplyTo.trim() : "";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `${fromName} <${fromAddress}>`,
      to: [to],
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as any;
    return {
      ok: false,
      reason: data?.message ?? data?.error?.message ?? `فشل الإرسال: ${res.status}`,
    };
  }
  return { ok: true };
}

export const sendEmail = action({
  args: {
    to: v.string(),
    subject: v.string(),
    html: v.string(),
  },
  handler: async (ctx, { to, subject, html }) => {
    return deliverEmail(ctx, to, subject, html);
  },
});

function esc(value: string | number | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 📧 أرشفة سندات التوثيق في بريد المنصة (الأساسي + الاحتياطي).
 * تُستدعى آلياً بعد أرشفة السند من لوحة التحكم، وتُسجِّل نتيجة الإرسال
 * على السند حتى يعرف المشرف إن كان المزوّد غير مهيأ.
 */
export const archiveContractEmail = internalAction({
  args: {
    id: v.id("contracts"),
    receiptNo: v.optional(v.string()),
    title: v.string(),
    beneficiaryName: v.string(),
    phone: v.string(),
    amount: v.number(),
    commission: v.number(),
    currency: v.string(),
    signedAt: v.optional(v.number()),
    archivedBy: v.optional(v.string()),
    commitmentText: v.optional(v.string()),
  },
  handler: async (ctx, doc) => {
    const subject = `🗄️ ViP Yemen — نسخة أرشيف سند ${doc.receiptNo ?? "توثيق"}`;
    const html = `<!doctype html><html lang="ar" dir="rtl"><body style="font-family:Tahoma,Arial,sans-serif;background:#f6f7fb;padding:24px;color:#101528">
      <div style="max-width:680px;margin:0 auto;background:#fff;border:2px solid #c9a227;border-radius:14px;padding:24px">
        <h1 style="margin:0 0 4px;color:#0b1b33">ViP Yemen — أرشيف التوثيق الإلكتروني</h1>
        <p style="margin:0 0 18px;color:#6b7280;font-size:12px">نسخة سحابية آلية من سند موثّق. لا تُعدّل هذه النسخة.</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb;width:34%">رقم السند</td><td style="border:1px solid #d7dce5;padding:8px"><b>${esc(doc.receiptNo ?? "—")}</b></td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">المستفيد</td><td style="border:1px solid #d7dce5;padding:8px">${esc(doc.beneficiaryName)}</td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">الهاتف</td><td style="border:1px solid #d7dce5;padding:8px" dir="ltr">${esc(doc.phone)}</td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">الموضوع</td><td style="border:1px solid #d7dce5;padding:8px">${esc(doc.title)}</td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">المبلغ</td><td style="border:1px solid #d7dce5;padding:8px"><b>${doc.amount.toLocaleString("en-US")} ${esc(doc.currency)}</b></td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">عمولة المنصة</td><td style="border:1px solid #d7dce5;padding:8px"><b>${doc.commission.toLocaleString("en-US")} ${esc(doc.currency)}</b></td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">تاريخ التوقيع</td><td style="border:1px solid #d7dce5;padding:8px">${doc.signedAt ? esc(new Date(doc.signedAt).toLocaleString("ar-YE")) : "—"}</td></tr>
          <tr><td style="border:1px solid #d7dce5;padding:8px;background:#f4f6fb">أرشفة بواسطة</td><td style="border:1px solid #d7dce5;padding:8px">${esc(doc.archivedBy ?? "الإدارة")}</td></tr>
        </table>
        ${doc.commitmentText ? `<div style="margin-top:16px;border:1px dashed #c9a227;border-radius:10px;background:#fbf8ef;padding:12px;font-size:12px;line-height:1.9;white-space:pre-line"><b>نص الالتزام:</b><br/>${esc(doc.commitmentText)}</div>` : ""}
        <p style="margin-top:18px;font-size:11px;color:#6b7280">أُرسلت هذه النسخة آلياً إلى بريد المنصة الأساسي والاحتياطي. ملف PDF يُنزَّل من لوحة التحكم.</p>
      </div></body></html>`;
    const primary = await deliverEmail(ctx, PLATFORM_ARCHIVE_EMAIL, subject, html);
    const backup = await deliverEmail(ctx, PLATFORM_BACKUP_EMAIL, subject, html);
    const ok = primary.ok;
    const reason = primary.ok
      ? backup.ok
        ? undefined
        : `تعذّرت النسخة الاحتياطية: ${backup.reason ?? "سبب غير معروف"}`
      : primary.reason;
    await ctx.runMutation(internal.contracts.markArchiveEmail, {
      id: doc.id,
      status: ok ? "sent" : "failed",
      error: reason,
    });
    return { ok, primary, backup };
  },
});
