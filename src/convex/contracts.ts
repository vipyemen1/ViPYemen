/**
 * 📜 التوثيق الإلكتروني الموثق بالبصمة — ViP Yemen
 *
 * يُستكمل داخل «قائمة إتمام التوافق» قبل إتمام المطابقة وتسليم المستفيد:
 *   1. الاسم الكامل + رقم الهاتف (موثق بالتوثيق الذاتي للمنصة).
 *   2. خانة التوقيع الإلكتروني (رسم على اللوحة أو كتابة).
 *   3. تأكيد البصمة الإلكترونية (WebAuthn — بصمة الجهاز/البصمة الرقمية،
 *      مع مسار بديل مسجَّل عند تعذّر الماسح).
 *   4. المبلغ المتفق عليه والالتزام بتسديده كعمولة للمنصة.
 *
 * الناتج: عقد موقّع + سند دفع برقم تسلسلي يُصدَّر من اللوحة كملف PDF.
 */
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin } from "./auth";
import { buildCommitmentText } from "../lib/commitment";

type ContractDoc = {
  _id: any;
  matchId?: string;
  submissionId?: string;
  title: string;
  beneficiaryName: string;
  phone: string;
  amount: number;
  commission: number;
  currency: string;
  signature: string;
  signatureType: string;
  fingerprint?: { mode: string; credentialId?: string; verified: boolean };
  signToken?: string;
  receiptNo?: string;
  serviceType?: string;
  commitmentText?: string;
  voiceStorageId?: string;
  voiceDurationMs?: number;
  status: string;
  signedAt?: number;
  paidAt?: number;
  voidReason?: string;
  archivedAt?: number;
  archivedBy?: string;
  createdAt: number;
};

/**
 * عشوائيات كريبتوجرافية آمنة (Web Crypto) بدل Math.random —
 * أرقام السندات وروابط التوقيع يجب أن تكون غير قابلة للتخمين.
 */
function secureRandomInt(maxExclusive: number): number {
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % maxExclusive;
}

/** رقم سند تسلسلي غير قابل للتكرار عمليًا: VIP-السنة-خمس خانات. */
export function makeReceiptNo(now: number): string {
  const year = new Date(now).getFullYear();
  const serial = 10000 + secureRandomInt(90000);
  return `VIP-${year}-${serial}`;
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function validateInput(args: {
  beneficiaryName: string;
  phone: string;
  amount: number;
  commission: number;
}): void {
  if (args.beneficiaryName.trim().length < 3) {
    throw new ConvexError("الاسم الكامل مطلوب (ثلاثة أحرف على الأقل)");
  }
  const digits = args.phone.replace(/[^\d+]/g, "");
  if (digits.length < 7) throw new ConvexError("رقم هاتف غير صالح");
  if (!(args.amount > 0)) throw new ConvexError("المبلغ المتفق عليه مطلوب");
  if (args.commission < 0 || args.commission > args.amount) {
    throw new ConvexError("عمولة المنصة يجب أن تكون بين صفر والمبلغ المتفق عليه");
  }
}

/* ───────────────────── إنشاء عقد موقّع مباشرة (المستفيد حاضر) ───────────────────── */

export const createContract = mutation({
  args: {
    token: v.string(),
    matchId: v.optional(v.string()),
    submissionId: v.optional(v.string()),
    title: v.string(),
    beneficiaryName: v.string(),
    phone: v.string(),
    amount: v.number(),
    commission: v.number(),
    currency: v.optional(v.string()),
    signature: v.string(),
    signatureType: v.string(),
    serviceType: v.optional(v.string()),
    voiceStorageId: v.optional(v.string()),
    voiceDurationMs: v.optional(v.number()),
    fingerprint: v.optional(
      v.object({
        mode: v.string(),
        credentialId: v.optional(v.string()),
        verified: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args): Promise<{ id: string; receiptNo: string }> => {
    await requireAdmin(ctx, args.token);
    validateInput(args);
    if (args.signature.trim().length < 10) {
      throw new ConvexError("التوقيع الإلكتروني مطلوب — ارسمه في خانة التوقيع");
    }
    if (!args.fingerprint?.verified) {
      throw new ConvexError("تأكيد الهوية الإلكتروني مطلوب لإتمام التوثيق");
    }
    const now = Date.now();
    const receiptNo = makeReceiptNo(now);
    const currency = args.currency ?? "USD";
    const id = await ctx.db.insert("contracts", {
      matchId: args.matchId,
      submissionId: args.submissionId,
      title: args.title.trim(),
      beneficiaryName: args.beneficiaryName.trim(),
      phone: args.phone.trim(),
      amount: args.amount,
      commission: args.commission,
      currency,
      signature: args.signature,
      signatureType: args.signatureType,
      fingerprint: args.fingerprint,
      serviceType: args.serviceType,
      voiceStorageId: args.voiceStorageId,
      voiceDurationMs: args.voiceDurationMs,
      commitmentText: buildCommitmentText({
        beneficiaryName: args.beneficiaryName,
        amount: args.amount,
        commission: args.commission,
        currency,
        serviceType: args.serviceType,
        title: args.title,
      }),
      receiptNo,
      status: "signed",
      signedAt: now,
      createdAt: now,
    });
    await ctx.db.insert("notifications", {
      title: "توثيق إلكتروني مكتمل بالبصمة",
      message: `${receiptNo} — ${args.beneficiaryName} · ${args.amount} ${args.currency ?? "USD"}`,
      category: "contracts",
      createdAt: now,
    });
    return { id, receiptNo };
  },
});

/* ───────────────────── رابط توقيع عن بُعد (المستفيد من جهازه) ───────────────────── */

export const createDraft = mutation({
  args: {
    token: v.string(),
    matchId: v.optional(v.string()),
    submissionId: v.optional(v.string()),
    title: v.string(),
    beneficiaryName: v.optional(v.string()),
    phone: v.optional(v.string()),
    amount: v.number(),
    commission: v.number(),
    currency: v.optional(v.string()),
    serviceType: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ id: string; signToken: string }> => {
    await requireAdmin(ctx, args.token);
    if (!(args.amount > 0)) throw new ConvexError("المبلغ المتفق عليه مطلوب");
    const signToken = randomToken();
    const id = await ctx.db.insert("contracts", {
      matchId: args.matchId,
      submissionId: args.submissionId,
      title: args.title.trim(),
      beneficiaryName: (args.beneficiaryName ?? "").trim(),
      phone: (args.phone ?? "").trim(),
      amount: args.amount,
      commission: args.commission,
      currency: args.currency ?? "USD",
      serviceType: args.serviceType,
      signature: "",
      signatureType: "pending",
      signToken,
      status: "draft",
      createdAt: Date.now(),
    });
    return { id, signToken };
  },
});

/**
 * ✏️ تعديل مسودة قبل التوقيع فقط — بعد التوقيع/التوثيق يُمنع التعديل نهائياً
 * وتُعامَل الوثيقة كسجل مُجمَّد غير قابل للتغيير.
 */
export const updateDraft = mutation({
  args: {
    token: v.string(),
    id: v.id("contracts"),
    title: v.optional(v.string()),
    beneficiaryName: v.optional(v.string()),
    phone: v.optional(v.string()),
    amount: v.optional(v.number()),
    commission: v.optional(v.number()),
    currency: v.optional(v.string()),
    serviceType: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("الوثيقة غير موجودة");
    if (row.status !== "draft") {
      throw new ConvexError("لا يمكن تعديل السند بعد التوقيع والتوثيق — التعديل متاح للمسودات فقط");
    }
    const next = {
      title: args.title?.trim() || row.title,
      beneficiaryName: args.beneficiaryName?.trim() ?? row.beneficiaryName,
      phone: args.phone?.trim() ?? row.phone,
      amount: args.amount ?? row.amount,
      commission: args.commission ?? row.commission,
      currency: (args.currency ?? row.currency).trim().toUpperCase(),
      serviceType: args.serviceType !== undefined ? args.serviceType : row.serviceType,
    };
    if (!(next.amount > 0)) throw new ConvexError("المبلغ المتفق عليه مطلوب");
    if (next.commission < 0 || next.commission > next.amount) {
      throw new ConvexError("عمولة المنصة يجب أن تكون بين صفر والمبلغ المتفق عليه");
    }
    await ctx.db.patch(args.id, {
      ...next,
      commitmentText: buildCommitmentText({
        beneficiaryName: next.beneficiaryName,
        amount: next.amount,
        commission: next.commission,
        currency: next.currency,
        serviceType: next.serviceType,
        title: next.title,
      }),
    });
    return { ok: true };
  },
});

/** قراءة عقد عبر رابط التوقيع العام (للمستفيد من أي جهاز). */
export const getBySignToken = query({
  args: { t: v.string() },
  handler: async (ctx, { t }): Promise<{
    title: string;
    beneficiaryName: string;
    phone: string;
    amount: number;
    commission: number;
    currency: string;
    status: string;
    receiptNo?: string;
    serviceType?: string;
    commitmentText?: string;
  } | null> => {
    if (!t) return null;
    const row = await ctx.db
      .query("contracts")
      .withIndex("by_signToken", (q) => q.eq("signToken", t))
      .first();
    if (!row) return null;
    return {
      title: row.title,
      beneficiaryName: row.beneficiaryName,
      phone: row.phone,
      amount: row.amount,
      commission: row.commission,
      currency: row.currency,
      status: row.status,
      receiptNo: row.receiptNo,
      serviceType: row.serviceType,
      commitmentText: row.commitmentText,
    };
  },
});

/** توقيع المستفيد لعقد مسودة: اسم + هاتف + توقيع + بصمة + التزام صوتي. */
export const sign = mutation({
  args: {
    t: v.string(),
    beneficiaryName: v.string(),
    phone: v.string(),
    signature: v.string(),
    signatureType: v.string(),
    voiceStorageId: v.optional(v.string()),
    voiceDurationMs: v.optional(v.number()),
    fingerprint: v.optional(
      v.object({
        mode: v.string(),
        credentialId: v.optional(v.string()),
        verified: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args): Promise<{ receiptNo: string }> => {
    const row = await ctx.db
      .query("contracts")
      .withIndex("by_signToken", (q) => q.eq("signToken", args.t))
      .first();
    if (!row) throw new ConvexError("رابط التوقيع غير صالح أو منتهٍ");
    if (row.status !== "draft") throw new ConvexError("تم توقيع هذا المستند سابقاً");
    validateInput({
      beneficiaryName: args.beneficiaryName,
      phone: args.phone,
      amount: row.amount,
      commission: row.commission,
    });
    if (args.signature.trim().length < 10) {
      throw new ConvexError("التوقيع الإلكتروني مطلوب — ارسمه في خانة التوقيع");
    }
    if (!args.fingerprint?.verified) {
      throw new ConvexError("تأكيد الهوية الإلكتروني مطلوب لإتمام التوثيق");
    }
    const now = Date.now();
    const receiptNo = makeReceiptNo(now);
    await ctx.db.patch(row._id, {
      beneficiaryName: args.beneficiaryName.trim(),
      phone: args.phone.trim(),
      signature: args.signature,
      signatureType: args.signatureType,
      fingerprint: args.fingerprint,
      voiceStorageId: args.voiceStorageId,
      voiceDurationMs: args.voiceDurationMs,
      commitmentText: buildCommitmentText({
        beneficiaryName: args.beneficiaryName,
        amount: row.amount,
        commission: row.commission,
        currency: row.currency,
        serviceType: row.serviceType,
        title: row.title,
      }),
      receiptNo,
      status: "signed",
      signedAt: now,
    });
    await ctx.db.insert("notifications", {
      title: "توقيع إلكتروني وصل عبر الرابط",
      message: `${receiptNo} — ${args.beneficiaryName.trim()}`,
      category: "contracts",
      createdAt: now,
    });
    return { receiptNo };
  },
});

/* ───────────────────── إدارة الإدارة: استخراج السند · التسديد ───────────────────── */

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, { token }): Promise<ContractDoc[]> => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db.query("contracts").withIndex("by_created").order("desc").take(200);
    return rows as ContractDoc[];
  },
});

/**
 * 🔗 التوثيق المرتبط بطلب/عرض معيّن — يُستخدم داخل قائمة مراجعة الطلبات
 * ليعرض المشرف حالة الالتزام المالي والتوقيع والبصمة لهذا الطلب.
 */
export const getForSubmission = query({
  args: { token: v.string(), submissionId: v.string() },
  handler: async (ctx, { token, submissionId }): Promise<ContractDoc | null> => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db
      .query("contracts")
      .withIndex("by_submission", (q) => q.eq("submissionId", submissionId))
      .order("desc")
      .take(5);
    const active =
      rows.find((r) => r.status === "paid" || r.status === "signed") ?? rows[0];
    return (active as ContractDoc) ?? null;
  },
});

/** العقد المرتبط بمطابقة (الأحدث النشط) — لعرض حالته داخل جدول التوافق. */
export const getForMatch = query({
  args: { token: v.string(), matchId: v.string() },
  handler: async (ctx, { token, matchId }): Promise<ContractDoc | null> => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db
      .query("contracts")
      .withIndex("by_match", (q) => q.eq("matchId", matchId))
      .order("desc")
      .take(5);
    const active = rows.find((r) => r.status === "paid" || r.status === "signed") ?? rows[0];
    return (active as ContractDoc) ?? null;
  },
});

export const markPaid = mutation({
  args: { token: v.string(), id: v.id("contracts") },
  handler: async (ctx, { token, id }): Promise<{ ok: true }> => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("الوثيقة غير موجودة");
    if (row.status === "void") throw new ConvexError("وثيقة ملغاة لا يمكن تسجيل تسديد");
    const now = Date.now();
    await ctx.db.patch(id, {
      status: "paid",
      paidAt: now,
      receiptNo: row.receiptNo ?? makeReceiptNo(now),
    });
    return { ok: true };
  },
});

/** 🗄️ أرشفة السند أو استعادته من الأرشيف — دون حذف أو تغيير حالته المالية. */
export const archiveContract = mutation({
  args: { token: v.string(), id: v.id("contracts"), archived: v.boolean() },
  handler: async (ctx, { token, id, archived }): Promise<{ ok: true; archived: boolean }> => {
    const user = await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("الوثيقة غير موجودة");
    const now = Date.now();
    await ctx.db.patch(id, {
      archivedAt: archived ? now : undefined,
      archivedBy: archived ? user.name || "الإدارة" : undefined,
      archiveEmailStatus: archived ? "queued" : undefined,
      archiveEmailError: undefined,
    });
    if (archived) {
      // 📧 نسخة الأرشيف السحابي تُرسل آلياً إلى بريد المنصة الأساسي والاحتياطي.
      await ctx.scheduler.runAfter(0, internal.email.archiveContractEmail, {
        id,
        receiptNo: row.receiptNo,
        title: row.title,
        beneficiaryName: row.beneficiaryName,
        phone: row.phone,
        amount: row.amount,
        commission: row.commission,
        currency: row.currency,
        signedAt: row.signedAt,
        archivedBy: user.name || "الإدارة",
        commitmentText: row.commitmentText,
      });
    }
    return { ok: true, archived };
  },
});

/** يسجّل نتيجة إرسال نسخة الأرشيف إلى بريد المنصة. */
export const markArchiveEmail = internalMutation({
  args: {
    id: v.id("contracts"),
    status: v.string(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { id, status, error }) => {
    await ctx.db.patch(id, {
      archiveEmailStatus: status,
      archiveEmailAt: status === "sent" ? Date.now() : undefined,
      archiveEmailError: error,
    });
  },
});

export const voidContract = mutation({
  args: { token: v.string(), id: v.id("contracts"), reason: v.optional(v.string()) },
  handler: async (ctx, { token, id, reason }): Promise<{ ok: true }> => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("الوثيقة غير موجودة");
    await ctx.db.patch(id, {
      status: "void",
      voidReason: reason?.trim() || "أُلغيت من قبل الإدارة",
    });
    return { ok: true };
  },
});

/**
 * 🔊 ربط تسجيل صوتي (التزام صوتي) بوثيقة توثيق — يُرفع أولاً عبر
 * storage.generateUploadUrl ثم يُسجَّل معرّفه هنا مع مدته.
 * يُستخدم في مسار الإدارة (وثيقة قائمة) أو عند التوقيع عن بُعد.
 */
export const attachVoice = mutation({
  args: {
    token: v.string(),
    id: v.id("contracts"),
    voiceStorageId: v.string(),
    voiceDurationMs: v.optional(v.number()),
  },
  handler: async (ctx, { token, id, voiceStorageId, voiceDurationMs }): Promise<{ ok: true }> => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("الوثيقة غير موجودة");
    await ctx.db.patch(id, { voiceStorageId, voiceDurationMs });
    return { ok: true };
  },
});

/** جلب رابط تشغيل مؤقت للتسجيل الصوتي — للإدارة فقط (جلسة موثّقة). */
export const getVoiceUrl = query({
  args: { token: v.string(), id: v.id("contracts") },
  handler: async (ctx, { token, id }): Promise<string | null> => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row?.voiceStorageId) return null;
    return await ctx.storage.getUrl(row.voiceStorageId as any);
  },
});
