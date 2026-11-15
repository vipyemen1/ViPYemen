import { action, internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import {
  isValidYemeniPhone,
  normalizePhone,
  randomCode,
  randomToken,
  requireAdmin,
  sha256Hex,
} from "./auth";
import { api, internal } from "./_generated/api";
import { findReturningClient, touchFollowup, type ReturningClient } from "./followups";
import { makeReceiptNo } from "./contracts";
import { computeExpiry, isExpired } from "./platformExpiry";
import { publicSourceBadge } from "./sources";
import { releaseAttachments, trackAttachment } from "./storage";

/**
 * 📇 لقطة بيانات جهة النشر لإعلان العميل — تُبنى تلقائياً لحظة النشر
 * (الاسم، العنوان، الأرقام، الواتساب، البريد) وتُعرض للإدارة في مركز
 * الإعلانات والعروض لتوثيق الإعلان والتحقق من وجود المنتج/الخدمة فعلاً.
 * لا تُضاف إن كانت موجودة مسبقاً (لا نطمس بيانات مستخرجة أو مصحّحة).
 */
function autoPublisherPatch(
  row: {
    fullName?: string;
    phone?: string;
    email?: string;
    address?: string;
    sourceUrl?: string;
    internalSourceRef?: string;
    publisher?: unknown;
    verification?: unknown;
  },
  at: number,
  by: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!row.publisher) {
    const phones = row.phone ? [normalizePhone(row.phone)].filter((p) => p.replace(/\D/g, "").length >= 7) : [];
    out.publisher = {
      name: row.fullName,
      address: row.address,
      phones: phones.length ? phones : undefined,
      whatsapp: phones[0],
      email: row.email,
      capturedFrom: row.internalSourceRef ? "source_ad" : "client_form",
      capturedAt: at,
      evidenceUrl: row.sourceUrl,
    };
  }
  if (!row.verification) {
    out.verification = {
      state: "pending",
      attempts: 0,
      history: [{ at, action: "published", by }],
    };
  }
  return out;
}

/** التوثيق الإلكتروني والالتزام المالي الذي يكمله العميل مع تقديم الطلب/العرض. */
type SubmissionCertification = {
  amount: number;
  commission: number;
  currency?: string;
  signature: string;
  signatureType?: string;
  fingerprint?: { mode: string; credentialId?: string; verified: boolean };
  consent: boolean;
};

/** تحقّق صارم من التوثيق قبل إنشاء أي سجل — الفشل يُبطل العملية كاملة. */
function assertValidCertification(c: SubmissionCertification | undefined): void {
  if (!c) return;
  if (!c.consent)
    throw new ConvexError("يلزم قبول الالتزام المالي بعمولة المنصة المتفق عليها لإتمام التوثيق");
  if (!(c.amount > 0)) throw new ConvexError("المبلغ المتفق عليه مطلوب في التوثيق الإلكتروني");
  if (c.commission < 0 || c.commission > c.amount)
    throw new ConvexError("عمولة المنصة يجب أن تكون بين صفر والمبلغ المتفق عليه");
  if (!c.signature || c.signature.trim().length < 10)
    throw new ConvexError("التوقيع الإلكتروني مطلوب — ارسم توقيعك في خانة التوقيع");
  if (!c.fingerprint?.verified)
    throw new ConvexError("تأكيد البصمة الإلكترونية مطلوب لإتمام التوثيق");
}

/**
 * 🛡️ بوابة نشر منتجات التسويق الإلكتروني: هوية بائع موثّقة + سعر + وصف +
 * إفصاح كامل. تُستدعى عند النشر من المراجعة أو تغيير الحالة، فلا يمكن
 * تجاوزها من أي مسار إداري.
 */
/**
 * ✅ قائمة النواقص الحقيقية فقط: هاتف وبريد وعنوان وتفاصيل الطلب.
 * الصياغة والأخطاء الإملائية لا تُحسب نقصاً ولا تمنع القبول.
 */
function jobMissingDetails(row: {
  type?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  address?: string;
  description?: string;
  fields?: any;
}): string[] {
  const missing: string[] = [];
  if (String(row.fullName ?? "").trim().length < 3) missing.push("الاسم الكامل");
  if (!isValidYemeniPhone(String(row.phone ?? "").trim())) missing.push("رقم هاتف يمني حقيقي");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(row.email ?? "").trim()))
    missing.push("بريد إلكتروني حقيقي");
  if (String(row.address ?? "").trim().length < 5) missing.push("عنوان محدد (محافظة/مديرية/حي)");
  if (String(row.description ?? "").trim().length < 30) missing.push("تفاصيل الطلب والوصف");
  const f = row.fields ?? {};
  const required: [string, string][] = [
    ["profession", "المسمى الوظيفي / التخصص"],
    ["workType", "نوع الدوام"],
    ["experience", "الخبرة المطلوبة"],
    ["contactMethod", "طريقة التواصل"],
    [row.type === "employer" ? "salary" : "expectedSalary", "الراتب"],
  ];
  if (row.type === "employer") required.push(["company", "اسم المنشأة"]);
  for (const [key, label] of required) {
    if (typeof f[key] !== "string" || !f[key].trim()) missing.push(label);
  }
  return missing;
}

/** الحالة الخمسية التي تراها الإدارة لكل إعلان وظيفة. */
function jobReviewOf(row: any): {
  key: "in_review" | "complete" | "incomplete" | "trusted" | "untrusted";
  label: string;
  missing: string[];
} | null {
  if (row.category !== "jobs") return null;
  const missing = jobMissingDetails(row);
  if (row.status === "rejected") {
    return { key: "untrusted", label: "غير موثوق", missing };
  }
  if (row.phoneVerified && row.emailVerified) {
    return { key: "trusted", label: "موثوق", missing };
  }
  if (missing.length > 0) {
    return { key: "incomplete", label: "ناقص البيانات", missing };
  }
  if (row.status === "pending") {
    return { key: "in_review", label: "قيد المراجعة", missing };
  }
  return { key: "complete", label: "مكتمل البيانات", missing };
}

/**
 * ✅ بوابة قبول الوظائف: لا ترفض إلا عند نقص بيانات تواصل/طلب حقيقية.
 * لا تُشترط صياغة مثالية ولا تُرفض الأخطاء الإملائية.
 */
function assertJobReady(
  row: {
    type?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    address?: string;
    description?: string;
    fields?: any;
  },
  patch: Record<string, any>
): void {
  const merged = {
    ...row,
    ...patch,
    fields: { ...(row.fields ?? {}), ...(patch.fields ?? {}) },
  };
  const missing = jobMissingDetails(merged);
  if (missing.length > 0) {
    throw new ConvexError(
      `بيانات التوظيف غير مكتملة — يلزم: ${missing.join("، ")}. لا يُرفض الإعلان لأخطاء الصياغة أو الإملاء.`
    );
  }
}

function assertMarketplaceReady(
  row: { fullName?: string; phone?: string; email?: string; phoneVerified?: boolean; price?: number; description?: string; fields?: any },
  patch: Record<string, any>
): void {
  const name = String(patch.fullName ?? row.fullName ?? "").trim();
  if (name.length < 3) {
    throw new ConvexError("لا يمكن نشر منتج بلا اسم بائع واضح");
  }
  const phone = String(patch.phone ?? row.phone ?? "").trim();
  const email = String(patch.email ?? row.email ?? "").trim();
  const phoneValid = phone.replace(/\D/g, "").length >= 7;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  if (!phoneValid && !emailValid) {
    throw new ConvexError("لا يمكن نشر منتج بلا هاتف حقيقي أو بريد إلكتروني حقيقي للتواصل");
  }
  const price = Number(patch.price ?? row.price);
  if (!(price > 0)) {
    throw new ConvexError("لا يمكن نشر منتج بلا سعر صريح أكبر من صفر");
  }
  const description = String(patch.description ?? row.description ?? "").trim();
  if (description.length < 30) {
    throw new ConvexError("وصف المنتج غير كافٍ — 30 حرفاً على الأقل مع المواصفات والحالة");
  }
  const f = { ...(row.fields ?? {}), ...(patch.fields ?? {}) };
  const required: [string, string][] = [
    ["productType", "نوع المنتج"],
    ["condition", "حالة المنتج"],
    ["warranty", "الضمان"],
    ["delivery", "التوصيل / التسليم"],
    ["returnPolicy", "سياسة الإرجاع"],
    ["sellerType", "صفة البائع"],
  ];
  for (const [key, label] of required) {
    if (typeof f[key] !== "string" || !f[key].trim()) {
      throw new ConvexError(`حقل «${label}» مطلوب قبل نشر المنتج`);
    }
  }
  if (f.complianceAccepted !== "1") {
    throw new ConvexError("الإقرار بصحة البيانات والامتثال مطلوب قبل نشر المنتج");
  }
}

const CATEGORIES = ["jobs", "real_estate", "emarket", "software"];
const TYPES = ["owner", "seeker", "buyer", "seller", "client", "employer"];

// ── Security constants ──────────────────────────────────────────────
const MAX_FILES = 6;
const MAX_FILE_SIZE_MB = 50;
const MAX_TITLE_LENGTH = 200;
const MAX_DESC_LENGTH = 2000;
const MAX_NAME_LENGTH = 100;

/** Sanitize text input: strip HTML tags, limit length, trim */
function sanitize(input: string, maxLen: number): string {
  return input
    .replace(/<[^>]*>/g, "") // strip HTML tags
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "") // strip control chars
    .trim()
    .slice(0, maxLen);
}

function assertValid(args: {
  category: string;
  type: string;
  title: string;
  fullName: string;
  phone: string;
  description?: string;
  price?: number;
  email?: string;
  address?: string;
  fields?: any;
  attachments?: {
    name: string;
    storageId: string;
    kind: string;
    sha256?: string;
    size?: number;
    mime?: string;
  }[];
}) {
  if (!CATEGORIES.includes(args.category)) throw new ConvexError("قسم غير صالح");
  if (!TYPES.includes(args.type)) throw new ConvexError("نوع غير صالح");
  if (!args.title || args.title.trim().length < 3)
    throw new ConvexError("العنوان مطلوب (3 أحرف على الأقل)");
  if (args.title.length > MAX_TITLE_LENGTH)
    throw new ConvexError(`العنوان طويل جداً (الحد الأقصى ${MAX_TITLE_LENGTH} حرف)`);
  if (!args.fullName || args.fullName.trim().length < 3)
    throw new ConvexError("الاسم الكامل مطلوب");
  if (args.fullName.length > MAX_NAME_LENGTH)
    throw new ConvexError(`الاسم طويل جداً (الحد الأقصى ${MAX_NAME_LENGTH} حرف)`);
  // 📞✉️ التواصل: يكفي هاتف حقيقي أو بريد إلكتروني حقيقي (أحدهما أو كلاهما).
  const phoneValid = Boolean(args.phone && isValidYemeniPhone(args.phone));
  const emailValid = Boolean(
    args.email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(args.email.trim())
  );
  if (args.phone?.trim() && !phoneValid) {
    throw new ConvexError("رقم الهاتف غير صحيح — أدخل رقم يمني صحيح (7xxxxxxxx) أو احذفه واستخدم البريد");
  }
  if (args.email?.trim() && !emailValid) {
    throw new ConvexError("البريد الإلكتروني غير صالح");
  }
  if (!phoneValid && !emailValid) {
    throw new ConvexError("يلزم رقم هاتف حقيقي أو بريد إلكتروني حقيقي — أحدهما يكفي للتواصل");
  }

  // 💼 الوظائف: لا تُرفض لصياغة أو إملاء، بل يجب اكتمال بيانات التواصل والطلب
  // حتى تستطيع الإدارة التحقق والتواصل. تُقبل تلقائياً بعد اكتمالها.
  if (args.category === "jobs") {
    // 📞✉️ الوظائف تتطلب هاتفاً وبريداً معاً — لا أحدهما فقط — حتى تستطيع
    // الإدارة التحقق والتواصل بموثوقية، مع إمكانية إرسال رابط تأكيد البريد.
    if (!phoneValid) {
      throw new ConvexError("بيانات التوظيف غير مكتملة: يلزم رقم هاتف يمني حقيقي للتحقق");
    }
    if (!emailValid) {
      throw new ConvexError("بيانات التوظيف غير مكتملة: يلزم بريد إلكتروني حقيقي للتحقق");
    }
    if (!args.address || args.address.trim().length < 5) {
      throw new ConvexError("العنوان الحقيقي مطلوب (المحافظة/المديرية/الحي)");
    }
    if (!args.description || args.description.trim().length < 30) {
      throw new ConvexError("تفاصيل الوظيفة مطلوبة: المهام والوصف (30 حرفاً على الأقل)");
    }
    const jf = args.fields ?? {};
    for (const [key, label] of [
      ["governorate", "المحافظة"],
      ["district", "المديرية"],
      ["neighborhood", "الحي / الشارع"],
    ] as [string, string][]) {
      if (typeof jf[key] !== "string" || !jf[key].trim()) {
        throw new ConvexError(`العنوان الحقيقي غير مكتمل: حقل «${label}» مطلوب`);
      }
    }
    const required: [string, string][] = [
      ["profession", "المهنة / التخصص"],
      ["workType", "نوع الدوام"],
      ["experience", "الخبرة المطلوبة"],
      ["contactMethod", "طريقة التواصل"],
      [args.type === "employer" ? "salary" : "expectedSalary", "الراتب"],
    ];
    if (args.type === "employer") required.push(["company", "اسم المنشأة"]);
    for (const [key, label] of required) {
      if (typeof jf[key] !== "string" || !jf[key].trim()) {
        throw new ConvexError(`بيانات التوظيف غير مكتملة: حقل «${label}» مطلوب`);
      }
    }
  }

  // 🛡️ التسويق الإلكتروني: لا منتج بلا سعر صريح ووصف وإفصاح كامل.
  if (args.category === "emarket" && args.type === "seller") {
    if (!(Number(args.price) > 0)) {
      throw new ConvexError("السعر مطلوب ويجب أن يكون رقماً أكبر من صفر لكل منتج معروض");
    }
    if (!args.description || args.description.trim().length < 30) {
      throw new ConvexError("وصف المنتج مطلوب (30 حرفاً على الأقل): المواصفات والحالة والملحقات");
    }
    const f = args.fields ?? {};
    const required: [string, string][] = [
      ["productType", "نوع المنتج"],
      ["condition", "حالة المنتج"],
      ["warranty", "الضمان"],
      ["delivery", "التوصيل / التسليم"],
      ["returnPolicy", "سياسة الإرجاع"],
      ["sellerType", "صفة البائع"],
    ];
    for (const [key, label] of required) {
      if (typeof f[key] !== "string" || !f[key].trim()) {
        throw new ConvexError(`حقل «${label}» مطلوب لإتمام نشر المنتج`);
      }
    }
    if (f.complianceAccepted !== "1") {
      throw new ConvexError("يلزم الإقرار بصحة البيانات والامتثال لسياسة المنصة قبل النشر");
    }
  }
  // File limits: max 3 files, max 5MB each
  if (args.attachments && args.attachments.length > MAX_FILES) {
    throw new ConvexError(`الحد الأقصى ${MAX_FILES} ملفات فقط. للملفات الكبيرة تواصل عبر واتساب: 00967711780999`);
  }
  // 🧹 نظافة المرفقات على حدود المنصة أيضاً (دفاع عن اللوحة الأمامية):
  //   · معرّف تخزين فارغ = ملف رُفع بشكل تالف → رفض صريح.
  //   · تكرار نفس الـ blob أو نفس الاسم → تُهجر النسخة الثانية بهدوء
  //     حتى لا يُهدر أحد حدود الـ 3 ملفات ولا تُخزَّن نسخة مكرّرة تُحرق الحصة.
  if (args.attachments && args.attachments.length > 0) {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const seenHashes = new Set<string>();
    const unique: NonNullable<typeof args.attachments> = [];
    for (const att of args.attachments) {
      if (!att.storageId || !att.storageId.trim())
        throw new ConvexError("ملف تالف (معرّف تخزين فارغ) — أعد رفعه من جديد");
      const hash = att.sha256?.toLowerCase();
      if (seenIds.has(att.storageId) || seenNames.has(att.name) || (hash && seenHashes.has(hash)))
        continue;
      seenIds.add(att.storageId);
      seenNames.add(att.name);
      if (hash) seenHashes.add(hash);
      unique.push(att);
    }
    if (unique.length !== args.attachments.length) args.attachments = unique;
  }
}

/** 🔐 إنشاء سجل OTP بعد التحقق من الحدود — لا يُستدعى من الواجهة مباشرة. */
export const storePhoneOtp = internalMutation({
  args: { phone: v.string(), code: v.string() },
  handler: async (ctx, { phone, code }) => {
    if (!isValidYemeniPhone(phone))
      throw new ConvexError("رقم الهاتف غير صحيح — أدخل رقم يمني صحيح (7xxxxxxxx)");
    const normalized = normalizePhone(phone);
    const now = Date.now();
    // Rate limit: max 3 OTP per phone per hour
    const recent = await ctx.db
      .query("phoneOtps")
      .withIndex("by_phone", (q) => q.eq("phone", normalized))
      .order("desc")
      .take(5);
    const lastHour = recent.filter((r) => r.createdAt > now - 60 * 60 * 1000);
    if (lastHour.length >= 3) {
      throw new ConvexError("تم تجاوز عدد محاولات التحقق — حاول بعد ساعة");
    }
    await ctx.db.insert("phoneOtps", {
      phone: normalized,
      codeHash: await sha256Hex(code),
      expiresAt: now + 10 * 60 * 1000,
      used: false,
      createdAt: now,
    });
    // 🔁 كشف العميل السابق: من أرسل عرضاً/طلباً من قبل لا يحتاج إعادة كل شيء
    const returning = await findReturningClient(ctx, normalized);
    return { phone: normalized, returning };
  },
});

/**
 * 📲 طلب رمز تحقق فعلي: يُنشئ السجل خادمياً ثم يرسله عبر واتساب أو SMS.
 * لا يُعاد الرمز للواجهة إلا في وضع «لا يوجد مزود» فقط، مع إبقاء الإرسال
 * اليدوي إلى واتساب المنصة كخيار احتياطي صريح حتى لا يتعطل المستخدم.
 */
export const requestPhoneOtp = action({
  args: { phone: v.string() },
  handler: async (
    ctx,
    { phone }
  ): Promise<{
    phone: string;
    returning: ReturningClient | null;
    manual: boolean;
    delivery: { whatsapp: boolean; sms: boolean; errors: string[] };
    code?: string;
  }> => {
    if (!isValidYemeniPhone(phone))
      throw new ConvexError("رقم الهاتف غير صحيح — أدخل رقم يمني صحيح (7xxxxxxxx)");
    const code = randomCode(6);
    const stored: { phone: string; returning: ReturningClient | null } = await ctx.runMutation(
      internal.submissions.storePhoneOtp,
      { phone, code }
    );
    let delivery: { whatsapp: boolean; sms: boolean; errors: string[] } = {
      whatsapp: false,
      sms: false,
      errors: ["تعذر الاتصال بمزود الإرسال"],
    };
    try {
      delivery = await ctx.runAction(internal.whatsapp.sendOtp, {
        phone: stored.phone,
        code,
      });
    } catch (err) {
      delivery.errors = [String((err as Error)?.message ?? err).slice(0, 160)];
    }
    const manual = !delivery.whatsapp && !delivery.sms;
    return {
      phone: stored.phone,
      returning: stored.returning,
      manual,
      delivery,
      // لا يغادر الرمز الخادم إذا نجح الإرسال. الوضع اليدوي فقط للاستمرارية.
      code: manual ? code : undefined,
    };
  },
});

export const submit = mutation({
  args: {
    category: v.string(),
    type: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    fullName: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    price: v.optional(v.number()),
    currency: v.optional(v.string()),
    fields: v.any(),
    attachments: v.optional(
      v.array(
        v.object({
          name: v.string(),
          storageId: v.string(),
          kind: v.string(),
          sha256: v.optional(v.string()),
          size: v.optional(v.number()),
          mime: v.optional(v.string()),
        })
      )
    ),
    otpCode: v.optional(v.string()),
    /** 🔏 التوثيق الإلكتروني والالتزام المالي — يُستكمل مع تقديم الطلب/العرض */
    certification: v.optional(
      v.object({
        amount: v.number(),
        commission: v.number(),
        currency: v.optional(v.string()),
        signature: v.string(),
        signatureType: v.optional(v.string()),
        fingerprint: v.optional(
          v.object({
            mode: v.string(),
            credentialId: v.optional(v.string()),
            verified: v.boolean(),
          })
        ),
        consent: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args) => {
    assertValid(args);
    assertValidCertification(args.certification);
    const now = Date.now();
    const trackedAttachments = args.attachments
      ? await Promise.all(args.attachments.map((att) => trackAttachment(ctx, att)))
      : undefined;
    let phoneVerified = false;
    if (args.otpCode) {
      const normalized = normalizePhone(args.phone);
      const otps = await ctx.db
        .query("phoneOtps")
        .withIndex("by_phone", (q) => q.eq("phone", normalized))
        .order("desc")
        .take(5);
      const otpHash = await sha256Hex(args.otpCode.trim());
      const match = otps.find(
        (o) => !o.used && o.expiresAt > now && o.codeHash === otpHash
      );
      if (match) {
        phoneVerified = true;
        await ctx.db.patch(match._id, { used: true });
      }
    }
    // ⚡ الوظائف المكتملة تُقبل وتُنشر تلقائياً بلا انتظار — هاتف وبريد
    // وعنوان وتفاصيل كاملة. التحقق تم أعلاه، ولا نرفض بسبب الصياغة أو الإملاء.
    const autoPublishJob = args.category === "jobs";
    const id = await ctx.db.insert("submissions", {
      category: args.category,
      type: args.type,
      status: autoPublishJob ? "published" : "pending",
      publishedAt: autoPublishJob ? now : undefined,
      title: sanitize(args.title, MAX_TITLE_LENGTH),
      description: args.description ? sanitize(args.description, MAX_DESC_LENGTH) : undefined,
      fullName: args.fullName.trim(),
      phone: normalizePhone(args.phone),
      email: args.email?.trim() || undefined,
      address: args.address?.trim() || undefined,
      price: args.price,
      currency: args.currency,
      fields: args.fields ?? {},
      attachments: trackedAttachments,
      phoneVerified,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    // 👤/🏢 إنشاء ملف عام تلقائياً لإعلانات الوظائف (بلا بيانات تواصل).
    if (args.category === "jobs") {
      const f = args.fields ?? {};
      if (args.type === "seeker") {
        await ctx.db.insert("jobSeekerProfiles", {
          submissionId: id,
          fullName: args.fullName.trim(),
          profession: f.profession,
          city: args.address?.trim(),
          experience: f.experience,
          skills: f.skills,
          certificates: f.certificates,
          portfolioUrl: f.portfolioUrl,
          videoUrl: f.videoUrl,
          cvUrl: f.cvUrl,
          availability: f.availability,
          createdAt: now,
          updatedAt: now,
        });
      } else if (args.type === "employer") {
        await ctx.db.insert("employerProfiles", {
          submissionId: id,
          companyName: f.company || args.fullName.trim(),
          about: f.about,
          website: f.website,
          logoUrl: f.logoUrl,
          employees: f.employees,
          city: args.address?.trim(),
          verified: false,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    // ✉️ إرسال رابط تأكيد للبريد إن وُجد — لا يُفشل النشر إذا لم يكن
    // مزوّد البريد مهيأ، بل يبقى بالإمكان تأكيده لاحقاً من الإدارة.
    if (args.email?.trim()) {
      const rawToken = randomToken();
      await ctx.db.insert("emailVerifications", {
        tokenHash: await sha256Hex(rawToken),
        email: args.email.trim().toLowerCase(),
        submissionId: id,
        expiresAt: now + 48 * 3600_000,
        used: false,
        createdAt: now,
      });
      const link = `https://vipyemen.com/verify-email?token=${encodeURIComponent(rawToken)}`;
      await ctx.scheduler.runAfter(0, api.email.sendEmail, {
        to: args.email.trim(),
        subject: "تأكيد بريدك — ViP Yemen",
        html: `<p>مرحباً ${args.fullName},</p><p>لتأكيد بريدك الإلكتروني على ViP Yemen اضغط الرابط:</p><p><a href="${link}">${link}</a></p><p>ينتهي الرابط خلال 48 ساعة.</p>`,
      });
    }

    // 🔏 ترابط قسم تقديم الطلب مع التوثيق الإلكتروني: عقد موقّع بالبصمة
    // يُنشأ فوراً ومرتبطاً بالطلب نفسه، فيظل الالتزام المالي موثّقاً لدى الإدارة.
    let receiptNo: string | undefined;
    const cert = args.certification;
    if (cert) {
      receiptNo = makeReceiptNo(now);
      await ctx.db.insert("contracts", {
        submissionId: id,
        title: sanitize(args.title, MAX_TITLE_LENGTH),
        beneficiaryName: args.fullName.trim(),
        phone: normalizePhone(args.phone),
        amount: cert.amount,
        commission: cert.commission,
        currency: cert.currency ?? "USD",
        signature: cert.signature,
        signatureType: cert.signatureType ?? "drawn",
        fingerprint: cert.fingerprint,
        receiptNo,
        status: "signed",
        signedAt: now,
        createdAt: now,
      });
      await ctx.db.insert("notifications", {
        title: "🔐 توثيق إلكتروني بالبصمة مع تقديم الطلب",
        message: `${receiptNo} — ${args.fullName} يلتزم بعمولة ${cert.commission} ${cert.currency ?? "USD"} من مبلغ ${cert.amount} ${cert.currency ?? "USD"} — طلب: ${args.title}`,
        category: "contracts",
        createdAt: now,
      });
    }
    const client = await touchFollowup(ctx, {
      fullName: args.fullName.trim(),
      phone: normalizePhone(args.phone),
      address: args.address?.trim() || undefined,
      category: args.category,
      submissionTitle: args.title.trim(),
    });
    await ctx.db.insert("notifications", {
      title: "طلب جديد بانتظار المراجعة",
      message: `طلب جديد في قسم ${args.category} — ${args.fullName}: ${args.title}`,
      category: args.category,
      createdAt: now,
    });

    // 🔁 عميل سابق: إشعار تلقائي (للإدارة وفي قناة المنصة) يوضح أن العميل
    // معروف مسبقاً وأن ملفاته محفوظة — يكفي تنشيط الطلب السابق أو إضافة جديد.
    if (client.isReturning) {
      await ctx.db.insert("notifications", {
        title: "عميل سابق — إرسال جديد",
        message: `${args.fullName} (${normalizePhone(args.phone)}) عميل سابق لديه ${client.previousCount} طلب/طلبات — آخرها: ${client.previousTitle ?? "—"}. يمكنه تنشيط طلبه السابق بدل إعادة الإرسال.`,
        category: args.category,
        createdAt: now,
      });
      const maskedPhone = normalizePhone(args.phone).replace(/^(\d{3})\d{3}(\d{3})$/, "$1***$2");
      await ctx.scheduler.runAfter(0, internal.channels.publishNotice, {
        title: "عميل سابق — إرسال جديد",
        message: [
          `👤 العميل: ${args.fullName} (${maskedPhone})`,
          `📊 طلبات سابقة: ${client.previousCount}`,
          client.previousTitle ? `🆔 آخر طلب سابق: ${client.previousTitle}` : "",
          `🆕 الطلب الجديد: ${args.title}`,
          "ℹ️ ملفات العميل السابق محفوظة في قناة المنصة — يكفي تنشيط الطلب السابق أو إضافة جديد غير ما أُرسل سابقاً.",
        ].filter(Boolean).join("\n"),
        category: args.category,
      });
    }

    // 🔒 حاجز الخصوصية (أمان P0): مرفقات العملاء (صور/مستندات/فيديوهات)
    // بيانات سرّية تبقى في تخزين المنصة الخاص فقط — لا تُرفع إلى تيليجرام
    // أو فيسبوك أو واتساب أو أي وجهة عامة، ولا تُحذف من التخزين إلا مع
    // حذف الطلب نفسه أو بانتهاء مدة الظهور. النشر للقنوات يقتصر على نصوص
    // الملخص المعتمدة من الإدارة.
    return {
      id,
      receiptNo: receiptNo ?? null,
      returning: client.isReturning
        ? {
            previousCount: client.previousCount,
            lastTitle: client.previousTitle ?? null,
          }
        : null,
    };
  },
});

/**
 * 🔁 إعادة تنشيط طلب سابق من العميل نفسه (بتحقق رقم الهاتف).
 * العميل السابق لا يحتاج إعادة إرسال كل شيء: يُعاد طلبه للمراجعة فوراً.
 */
export const reactivate = mutation({
  args: { phone: v.string(), id: v.string() },
  handler: async (ctx, { phone, id }) => {
    if (!isValidYemeniPhone(phone))
      throw new ConvexError("رقم الهاتف غير صحيح — أدخل رقم يمني صحيح (7xxxxxxxx)");
    const normalized = normalizePhone(phone);
    const existing = (await ctx.db.get(id as any)) as any;
    if (!existing) throw new ConvexError("الطلب غير موجود");
    if (existing.phone !== normalized) {
      throw new ConvexError("لا يمكن تنشيط طلب لا يخص هذا الرقم");
    }
    if (existing.status === "sold") {
      throw new ConvexError("هذا الطلب مكتمل/مُغلق — أضف إعلاناً جديداً بارتياح");
    }
    const now = Date.now();
    const history = existing.history ?? [];
    history.push({
      by: existing.fullName,
      at: now,
      action: "reactivated",
      note: "إعادة تنشيط الطلب من العميل (عميل سابق) — بلا إعادة إرسال",
    });
    await ctx.db.patch(existing._id, {
      status: "pending",
      reactivatedAt: now,
      updatedAt: now,
      history,
      adminNote: "إعادة تنشيط من العميل — أولوية في المراجعة",
    });
    await ctx.db.insert("notifications", {
      title: "إعادة تنشيط طلب",
      message: `${existing.fullName} أعاد تنشيط طلبه "${existing.title}" — جاهز للمراجعة والنشر`,
      category: existing.category,
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.channels.publishNotice, {
      title: "إعادة تنشيط طلب من عميل سابق",
      message: [
        `👤 العميل: ${existing.fullName}`,
        `🆔 الطلب: ${existing.title}`,
        `📍 القسم: ${existing.category}`,
        "♻️ أُعيد التنشيط مباشرة دون إعادة إرسال الملفات.",
      ].join("\n"),
      category: existing.category,
    });
    return { ok: true, title: existing.title, category: existing.category };
  },
});

async function resolveAttachmentUrls<T extends { attachments?: { name: string; storageId: string; kind: string; sha256?: string; size?: number; mime?: string }[] }>(
  ctx: { storage: { getUrl(storageId: string): Promise<string | null> } },
  row: T
) {
  const attachments = await Promise.all(
    (row.attachments ?? []).map(async (a) => ({
      name: a.name,
      kind: a.kind,
      url: await ctx.storage.getUrl(a.storageId),
    }))
  );
  return { ...row, attachments };
}

/**
 * 🔒 العرض العام الآمن للطلب — لا يكشف أبداً ملاحظات الإدارة ولا سجل
 * التعديلات ولا النسخة الأصلية السرية ولا هوية المراجع.
 */
const PUBLIC_FIELDS = [
  "_id",
  "_creationTime",
  "category",
  "type",
  "status",
  "title",
  "description",
  "fullName",
  "phone",
  "email",
  "address",
  "price",
  "currency",
  "fields",
  "attachments",
  "phoneVerified",
  "emailVerified",
  "soldAt",
  "publishedAt",
  "publishedTo",
  "lastChannelPush",
  "reactivatedAt",
  "bestMatchScore",
  "createdAt",
  "updatedAt",
] as const;

function publicView(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PUBLIC_FIELDS) {
    if (row[key] !== undefined) out[key] = row[key];
  }
  // 🔐 قاعدة إخفاء هوية المصادر (القسم ١١): لا حقل مصدر يخرج من هنا إطلاقاً.
  // الاستثناء الوحيد هو إشارة "يتبع …" التي يفعّلها المسؤول صراحةً.
  const badge = publicSourceBadge(
    row as { showSourceBadge?: boolean; internalSourceRef?: string }
  );
  if (badge) out.sourceBadge = badge;
  // 🔒 خصوصية التوظيف: لا يُنشر هاتف/بريد جهة النشر أو الباحث للعامة.
  // التواصل يمر عبر طلب على المنصة، وبيانات التواصل تظهر للإدارة فقط.
  if (row.category === "jobs") {
    delete out.phone;
    delete out.email;
  }
  return out;
}

export const listPublished = query({
  args: {
    category: v.optional(v.string()),
    type: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { category, type, limit }) => {
    let rows = await ctx.db
      .query("submissions")
      .withIndex("by_category_status", (q) =>
        q.eq("category", category ?? "jobs")
      )
      .filter(
        (q) =>
          q.or(q.eq(q.field("status"), "published"), q.eq(q.field("status"), "sold"))
      )
      .order("desc")
      .take(limit ?? 100);
    if (type) rows = rows.filter((r) => r.type === type);
    // ⏳ انتهاء المدة يظهر فوراً على الواجهة (لا ننتظر دورة الأرشفة).
    rows = rows.filter((r) => !isExpired(r.platformExpiresAt));
    return Promise.all(rows.map(async (r) => publicView(await resolveAttachmentUrls(ctx, r))));
  },
});

/** 👤/🏢 ملف عام آمن — بلا هاتف/بريد، ولا يظهر إلا لإعلان وظيفة منشور. */
export const getJobProfile = query({
  args: { id: v.id("submissions") },
  handler: async (ctx, { id }) => {
    const sub = await ctx.db.get(id);
    if (!sub || sub.category !== "jobs" || sub.status !== "published") return null;
    if (sub.type === "seeker") {
      const profile = await ctx.db
        .query("jobSeekerProfiles")
        .withIndex("by_submission", (q) => q.eq("submissionId", id))
        .first();
      if (!profile) return null;
      return {
        kind: "seeker" as const,
        title: sub.title,
        fullName: profile.fullName,
        profession: profile.profession,
        city: profile.city,
        experience: profile.experience,
        skills: profile.skills,
        certificates: profile.certificates,
        portfolioUrl: profile.portfolioUrl,
        videoUrl: profile.videoUrl,
        cvUrl: profile.cvUrl,
        availability: profile.availability,
        publishedAt: sub.publishedAt,
      };
    }
    const profile = await ctx.db
      .query("employerProfiles")
      .withIndex("by_submission", (q) => q.eq("submissionId", id))
      .first();
    if (!profile) return null;
    return {
      kind: "employer" as const,
      title: sub.title,
      companyName: profile.companyName,
      about: profile.about,
      website: profile.website,
      logoUrl: profile.logoUrl,
      employees: profile.employees,
      city: profile.city,
      verified: profile.verified,
      phoneVerified: sub.phoneVerified,
      publishedAt: sub.publishedAt,
    };
  },
});

/** هل أُغلق الإعلان من المصدر أم عبر إدارة ViP Yemen؟ */
function closedBySource(row: {
  closedVia?: string;
  history?: unknown[];
}): boolean {
  if (row.closedVia === "source") return true;
  if (row.closedVia === "platform") return false;
  // توافق مع السجلات القديمة التي سبقت حقل closedVia.
  return (row.history ?? []).some(
    (entry) => (entry as { action?: string } | null)?.action === "auto_gone"
  );
}

export const getPublicStats = query({
  args: {},
  handler: async (ctx) => {
    const counts: Record<string, number> = {};
    const soldByCategory: Record<string, number> = {};
    let published = 0;
    let sold = 0;
    let hired = 0;
    let jobsOpen = 0;
    let sourceSold = 0;
    let platformSold = 0;
    let sourceHired = 0;
    let platformHired = 0;

    for (const category of CATEGORIES) {
      const rows = await ctx.db
        .query("submissions")
        .withIndex("by_category_status", (q) => q.eq("category", category))
        .collect();

      // الأرقام الحية: ما هو معروض الآن على واجهة المنصة.
      const visible = rows.filter(
        (r) =>
          (r.status === "published" || r.status === "sold") && !isExpired(r.platformExpiresAt)
      );
      counts[category] = visible.length;

      const open = rows.filter(
        (r) => r.status === "published" && !isExpired(r.platformExpiresAt)
      );
      published += open.length;
      if (category === "jobs") jobsOpen = open.length;

      // عدّاد المبيعات والتوظيف: كل عملية أُغلقت فعلياً بحالة sold،
      // حتى لو انتهت مدة ظهورها على الواجهة لاحقاً.
      const closed = rows.filter((r) => r.status === "sold");
      sold += closed.length;
      soldByCategory[category] = closed.length;
      for (const row of closed) {
        const viaSource = closedBySource(row);
        if (viaSource) sourceSold += 1;
        else platformSold += 1;
        if (category === "jobs") {
          if (viaSource) sourceHired += 1;
          else platformHired += 1;
        }
      }
      if (category === "jobs") hired += closed.length;
    }

    const offers = await ctx.db
      .query("offers")
      .withIndex("by_status", (q) => q.eq("status", "published"))
      .collect();
    const liveOffers = offers.filter((offer) => !isExpired(offer.platformExpiresAt)).length;

    return {
      counts,
      offers: liveOffers,
      published,
      total: published + sold,
      sold,
      hired,
      soldItems: sold - hired,
      soldItemsByChannel: {
        source: sourceSold - sourceHired,
        platform: platformSold - platformHired,
      },
      hiredByChannel: { source: sourceHired, platform: platformHired },
      jobsOpen,
      soldByCategory,
      updatedAt: Date.now(),
    };
  },
});

// ---------------- Admin ----------------

export const listAll = query({
  args: {
    token: v.string(),
    category: v.optional(v.string()),
    status: v.optional(v.string()),
    search: v.optional(v.string()),
    type: v.optional(v.string()),
  },
  handler: async (ctx, { token, category, status, search, type }) => {
    await requireAdmin(ctx, token);
    let rows = await ctx.db.query("submissions").withIndex("by_created").order("desc").take(500);
    if (category) rows = rows.filter((r) => r.category === category);
    if (status) rows = rows.filter((r) => r.status === status);
    if (type) rows = rows.filter((r) => r.type === type);
    if (search) {
      const s = search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.fullName.toLowerCase().includes(s) ||
          r.title.toLowerCase().includes(s) ||
          r.phone.includes(s) ||
          (r.description ?? "").toLowerCase().includes(s)
      );
    }
    // 🔐 النسخة الأصلية السرية لا تخرج في القائمة — تُقرأ عبر getOriginal وحدها.
    const stripped = rows.map((r) => {
      const copy: Record<string, unknown> = { ...r };
      delete copy.original;
      return copy;
    });
    return Promise.all(
      stripped.map(async (r) => {
        const resolved = await resolveAttachmentUrls(ctx, r as any);
        return { ...resolved, jobReview: jobReviewOf(r) };
      })
    );
  },
});

/**
 * 🔐 قراءة النسخة الأصلية السرية للطلب (كما أرسلها العميل قبل أي مراجعة)
 * — للإدارة فقط، وتُستخدم داخل نافذة المراجعة بجانب البيانات المعدّلة.
 */
export const getOriginal = query({
  args: { token: v.string(), id: v.id("submissions") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) return null;
    return {
      original: row.original ?? null,
      reviewedAt: row.reviewedAt ?? null,
      reviewedBy: row.reviewedBy ?? null,
      reviewCount: row.reviewCount ?? 0,
    };
  },
});

export const updateSubmission = mutation({
  args: {
    token: v.string(),
    id: v.id("submissions"),
    patch: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      fullName: v.optional(v.string()),
      phone: v.optional(v.string()),
      email: v.optional(v.string()),
      address: v.optional(v.string()),
      price: v.optional(v.number()),
      currency: v.optional(v.string()),
      fields: v.optional(v.any()),
      adminNote: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { token, id, patch }) => {
    const admin = await requireAdmin(ctx, token);
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("الطلب غير موجود");
    const history = existing.history ?? [];
    history.push({
      by: admin.name,
      at: Date.now(),
      action: "edit",
      note: patch.adminNote || "تعديل البيانات",
    });
    await ctx.db.patch(id, {
      ...patch,
      history,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

/**
 * 🔍 مراجعة إدارية كاملة قبل إعادة النشر — المسار الاحترافي:
 *   1. تحفظ النسخة الأصلية كما أرسلها العميل (سرّية، للإدارة فقط) مرة واحدة.
 *   2. تُطبَّق التعديلات (هاتف · بريد · عنوان · بيانات الطلب) مع التحقق.
 *   3. تُختم المراجعة (متى ومن/عدد مرات) وتُسجل في سجل التعديلات.
 *   4. ثم تُعاد المعاينة بأحد المسارين:
 *        • auto   → نشر فوري على الواجهة + نشر تلقائي للقنوات + ترشيح المطابقات
 *        • manual → حفظ كجاهز للنشر ثم ينشرها المشرف يدوياً من أي قناة
 */
export const reviewAndUpdate = mutation({
  args: {
    token: v.string(),
    id: v.id("submissions"),
    patch: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      fullName: v.optional(v.string()),
      phone: v.optional(v.string()),
      email: v.optional(v.string()),
      address: v.optional(v.string()),
      price: v.optional(v.number()),
      currency: v.optional(v.string()),
      fields: v.optional(v.any()),
      adminNote: v.optional(v.string()),
    }),
    publishMode: v.string(), // auto | manual
    note: v.optional(v.string()),
    /**
     * ⏳ مدة ظهور المنشور على واجهات المنصة فقط (بالأيام).
     * الإدارة تختارها أثناء المراجعة قبل إعادة النشر: 0 أو غائبة = دائم.
     * نسخة المنشور في القنوات والجروبات والصفحات تبقى دائماً.
     */
    platformVisibleDays: v.optional(v.number()),
  },
  handler: async (ctx, { token, id, patch, publishMode, note, platformVisibleDays }) => {
    const admin = await requireAdmin(ctx, token);
    if (!['auto', 'manual'].includes(publishMode))
      throw new ConvexError("أسلوب النشر غير صالح — تلقائي أو يدوي");
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("الطلب غير موجود");

    // التحقق من المدخلات المعدَّلة قبل تغيير أي شيء
    if (patch.phone && !isValidYemeniPhone(patch.phone))
      throw new ConvexError("رقم الهاتف غير صحيح — أدخل رقم يمني صحيح (7xxxxxxxx)");
    if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email.trim()))
      throw new ConvexError("البريد الإلكتروني غير صالح");
    if (patch.title !== undefined && patch.title.trim().length < 3)
      throw new ConvexError("العنوان مطلوب (3 أحرف على الأقل)");
    if (patch.fullName !== undefined && patch.fullName.trim().length < 3)
      throw new ConvexError("الاسم الكامل مطلوب");

    const now = Date.now();
    // 🔐 حفظ النسخة الأصلية السرّية مرة واحدة فقط — تبقى لدى الإدارة دائماً.
    const original = existing.original ?? {
      title: existing.title,
      description: existing.description ?? "",
      fullName: existing.fullName,
      phone: existing.phone,
      email: existing.email ?? "",
      address: existing.address ?? "",
      price: existing.price ?? null,
      currency: existing.currency ?? "yer",
      fields: existing.fields ?? {},
      attachments: existing.attachments ?? [],
      savedAt: now,
      savedBy: admin.name,
    };

    const clean: Record<string, unknown> = { ...patch };
    if (typeof clean.title === "string") clean.title = sanitize(clean.title, MAX_TITLE_LENGTH);
    if (typeof clean.description === "string")
      clean.description = sanitize(clean.description, MAX_DESC_LENGTH);
    if (typeof clean.fullName === "string") clean.fullName = clean.fullName.trim();
    if (typeof clean.phone === "string") clean.phone = normalizePhone(clean.phone);
    if (typeof clean.email === "string") clean.email = clean.email.trim();
    if (typeof clean.address === "string") clean.address = clean.address.trim();

    const history = existing.history ?? [];
    history.push({
      by: admin.name,
      at: now,
      action: publishMode === "auto" ? "review+publish" : "review",
      note: note || (patch.adminNote ?? "مراجعة وتعديل البيانات قبل إعادة النشر"),
    });

    const doc: Record<string, unknown> = {
      ...clean,
      original,
      history,
      updatedAt: now,
      reviewedAt: now,
      reviewedBy: admin.name,
      reviewCount: (existing.reviewCount ?? 0) + 1,
    };
    const publish = publishMode === "auto";
    // 📵 تغيير رقم جهة النشر يُسقط التوثيق السابق: لا يُعتد برقم قديم موثّق
    // لإعلان جديد برقم مختلف. تُعاد المطابقة عبر OTP قبل أي نشر.
    if (typeof clean.phone === "string" && clean.phone !== existing.phone) {
      doc.phoneVerified = false;
    }
    // 🛡️ سياسة منع الإعلانات المجهولة: لا يُنشر إعلان وظيفة إلا بهوية
    // جهة نشر مكتملة (اسم + هاتف) ورقم موثّق فعلياً عبر OTP.
    if (publish && existing.category === "jobs") {
      assertJobReady(existing, patch);
    }
    if (publish && existing.category === "emarket") {
      assertMarketplaceReady(existing, patch);
    }
    if (platformVisibleDays !== undefined) {
      if (!Number.isFinite(platformVisibleDays) || platformVisibleDays < 0 || platformVisibleDays > 365) {
        throw new ConvexError("مدة الظهور يجب أن تكون بين 0 (دائم) و 365 يوماً");
      }
      doc.platformVisibleDays = platformVisibleDays;
      doc.platformExpiresAt = computeExpiry(platformVisibleDays, now);
    }
    if (publish) {
      doc.status = "published";
      doc.publishedAt = existing.publishedAt ?? now;
      Object.assign(doc, autoPublisherPatch(existing, now, admin.name));
    }
    await ctx.db.patch(id, doc);

    await ctx.db.insert("notifications", {
      title: publish ? "✅ مُراجَع ومنشور بعد التدقيق" : "🔍 مراجعة مكتملة — جاهز للنشر اليدوي",
      message: `${existing.title} — راجعها ${admin.name} (${(existing.reviewCount ?? 0) + 1}) وحُفظت النسخة الأصلية سرّياً${publish ? " ونُشرت النسخة المعدَّلة تلقائياً" : " بانتظار النشر اليدوي"}`,
      category: existing.category,
      createdAt: now,
    });

    if (publish) {
      // النشر التلقائي: الواجهة + كل قنوات المنصة + ترشيح المطابقات
      const sectionUrl =
        existing.category === "jobs"
          ? "/jobs"
          : existing.category === "real_estate"
            ? "/real-estate"
            : existing.category === "emarket"
              ? "/emarket"
              : "/software";
      await ctx.scheduler.runAfter(0, api.channels.publishToChannels, {
        kind: "submission",
        itemId: id,
        title: (patch.title ?? existing.title).trim(),
        message: patch.description ?? existing.description ?? (patch.title ?? existing.title),
        url: sectionUrl,
        price:
          (patch.price ?? existing.price) !== undefined
            ? `${(patch.price ?? existing.price)!.toLocaleString("en-US")} ${(patch.currency ?? existing.currency) === "usd" ? "$" : "ريال يمني"}`
            : undefined,
        // 🗄️ بيان أرشيفي داخلي — في رسالة تيليجرام فقط (القسم ١١.٦)
        internalSourceRef: existing.internalSourceRef,
      });
      await ctx.scheduler.runAfter(0, internal.matching.runAutoMatchInternal, {
        category: existing.category,
        limit: 25,
      });
    }
    return { ok: true, published: publish, reviewedAt: now };
  },
});

/** ✉️ تأكيد البريد عبر رابط لمرة واحدة (عام — لا يعيد بيانات). */
/** 📣 تسجيل نشر يدوي في سجل خادمي دائم. */
export const logPublication = mutation({
  args: {
    token: v.string(),
    id: v.id("submissions"),
    platform: v.string(),
    text: v.string(),
    postUrl: v.optional(v.string()),
    mode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("الإعلان غير موجود");
    // 🛡️ حدود يومية إرشادية مفروضة برمجياً لحماية الحسابات من الحظر.
    const dailyLimit: Record<string, number> = {
      facebook: 5,
      instagram: 3,
      tiktok: 3,
      whatsapp: 2,
      telegram: 2,
    };
    const limit = dailyLimit[args.platform];
    if (limit) {
      const since = Date.now() - 86400_000;
      const recent = await ctx.db
        .query("publicationLogs")
        .withIndex("by_created", (q) => q.gte("createdAt", since))
        .take(200);
      const used = recent.filter((r) => r.platform === args.platform).length;
      if (used >= limit) {
        throw new ConvexError("وصلت للحد الأقصى اليومي لهذه المنصة لحماية الحساب من الحظر");
      }
    }
    await ctx.db.insert("publicationLogs", {
      submissionId: args.id,
      platform: args.platform.slice(0, 40),
      text: args.text.slice(0, 4000),
      postUrl: args.postUrl?.trim().slice(0, 500) || undefined,
      mode: args.mode === "api" ? "api" : "manual",
      createdBy: admin.name,
      createdAt: Date.now(),
    });
    return { ok: true as const };
  },
});

export const listPublications = query({
  args: { token: v.string(), id: v.optional(v.id("submissions")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    if (args.id) {
      return await ctx.db
        .query("publicationLogs")
        .withIndex("by_submission", (q) => q.eq("submissionId", args.id!))
        .order("desc")
        .take(50);
    }
    return await ctx.db.query("publicationLogs").withIndex("by_created").order("desc").take(100);
  },
});

export const resendEmailVerification = mutation({
  args: { token: v.string(), id: v.id("submissions") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row?.email?.trim()) throw new ConvexError("لا يوجد بريد إلكتروني لهذا الإعلان");
    if (row.emailVerified) throw new ConvexError("البريد موثّق مسبقاً");
    const rawToken = randomToken();
    const now = Date.now();
    await ctx.db.insert("emailVerifications", {
      tokenHash: await sha256Hex(rawToken),
      email: row.email.trim().toLowerCase(),
      submissionId: id,
      expiresAt: now + 48 * 3600_000,
      used: false,
      createdAt: now,
    });
    const link = `https://vipyemen.com/verify-email?token=${encodeURIComponent(rawToken)}`;
    await ctx.scheduler.runAfter(0, api.email.sendEmail, {
      to: row.email.trim(),
      subject: "إعادة إرسال: تأكيد بريدك — ViP Yemen",
      html: `<p>لتأكيد بريدك على ViP Yemen اضغط الرابط:</p><p><a href="${link}">${link}</a></p><p>ينتهي الرابط خلال 48 ساعة.</p>`,
    });
    return { ok: true as const };
  },
});

export const verifyEmail = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!token || token.length < 20) throw new ConvexError("رابط التأكيد غير صالح");
    const tokenHash = await sha256Hex(token);
    const row = await ctx.db
      .query("emailVerifications")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!row) throw new ConvexError("رابط التأكيد غير صالح أو مستخدم");
    if (row.used) throw new ConvexError("تم استخدام رابط التأكيد مسبقاً");
    if (row.expiresAt < Date.now()) throw new ConvexError("انتهت صلاحية رابط التأكيد — أعد إرساله");
    await ctx.db.patch(row.submissionId, { emailVerified: true });
    await ctx.db.patch(row._id, { used: true });
    return { ok: true as const, email: row.email };
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    id: v.id("submissions"),
    status: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { token, id, status, note }) => {
    const admin = await requireAdmin(ctx, token);
    if (!["pending", "published", "rejected", "sold", "archived"].includes(status)) {
      throw new ConvexError("حالة غير صالحة");
    }
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("الطلب غير موجود");
    const history = existing.history ?? [];
    history.push({
      by: admin.name,
      at: Date.now(),
      action: status,
      note: note || undefined,
    });
    const now = Date.now();
    const patch: Record<string, unknown> = {
      status,
      history,
      updatedAt: now,
      adminNote: note !== undefined ? note : existing.adminNote,
    };
    if (status === "published") {
      if (existing.category === "jobs") {
        assertJobReady(existing, {});
      }
      if (existing.category === "emarket") {
        assertMarketplaceReady(existing, {});
      }
      patch.publishedAt = existing.publishedAt ?? now;
      patch.soldAt = undefined;
      patch.closedVia = undefined;
      Object.assign(patch, autoPublisherPatch(existing, now, admin.name));
    }
    if (status === "sold") {
      patch.soldAt = existing.soldAt ?? now;
      patch.closedVia = existing.closedVia ?? "platform";
    }
    if (status === "archived" && existing.soldAt) patch.soldAt = undefined;
    await ctx.db.patch(id, patch);
    if (status === "published") {
      await ctx.db.insert("notifications", {
        title: "تم نشر إعلان",
        message: `تم نشر "${existing.title}" على واجهة المنصة`,
        category: existing.category,
        createdAt: now,
      });
      // Auto-publish to the platform channels (Telegram / WhatsApp)
      const sectionUrl =
        existing.category === "jobs"
          ? "/jobs"
          : existing.category === "real_estate"
            ? "/real-estate"
            : existing.category === "emarket"
              ? "/emarket"
              : "/software";
      await ctx.scheduler.runAfter(0, api.channels.publishToChannels, {
        kind: "submission",
        itemId: id,
        title: existing.title,
        message: existing.description ?? existing.title,
        url: sectionUrl,
        price:
          existing.price !== undefined
            ? `${existing.price.toLocaleString("en-US")} ${existing.currency === "usd" ? "$" : "ريال يمني"}`
            : undefined,
        internalSourceRef: existing.internalSourceRef,
      });
      // 🧠 محرك التوافق: الطلب صار مفتوحاً ⇢ رشّح أفضل المطابقات له فوراً
      await ctx.scheduler.runAfter(0, internal.matching.runAutoMatchInternal, {
        category: existing.category,
        limit: 25,
      });
    }
    return { ok: true };
  },
});

export const deleteSubmission = mutation({
  args: { token: v.string(), id: v.id("submissions") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) return { ok: true as const };
    await releaseAttachments(ctx, row.attachments);
    await ctx.db.delete(id);
    return { ok: true as const };
  },
});

export const togglePhoneVerified = mutation({
  args: { token: v.string(), id: v.id("submissions"), verified: v.boolean() },
  handler: async (ctx, { token, id, verified }) => {
    await requireAdmin(ctx, token);
    await ctx.db.patch(id, { phoneVerified: verified });
    return { ok: true };
  },
});

export const getAdminStats = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const all = await ctx.db.query("submissions").collect();
    const stats = {
      total: all.length,
      pending: all.filter((s) => s.status === "pending").length,
      published: all.filter((s) => s.status === "published").length,
      rejected: all.filter((s) => s.status === "rejected").length,
      sold: all.filter((s) => s.status === "sold").length,
      archived: all.filter((s) => s.status === "archived").length,
      byCategory: Object.fromEntries(
        CATEGORIES.map((c) => [c, all.filter((s) => s.category === c).length])
      ),
      phoneVerified: all.filter((s) => s.phoneVerified).length,
    };
    const ads = await ctx.db.query("ads").collect();
    const offers = await ctx.db.query("offers").collect();
    const finance = await ctx.db.query("finance").collect();
    const followups = await ctx.db.query("followups").collect();
    return {
      ...stats,
      ads: ads.length,
      offers: offers.length,
      financeTotal: finance.reduce((acc, f) => acc + (f.type === "income" ? f.amount : -f.amount), 0),
      clientsTotal: followups.length,
      clientsPending: followups.filter((f) => f.status === "pending").length,
      clientsResolved: followups.filter((f) => f.status === "resolved").length,
    };
  },
});