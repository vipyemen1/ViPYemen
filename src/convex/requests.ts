/**
 * 📩 طلبات العملاء على الإعلانات — «أنا أطلب هذا العرض/المنتج/العقار»
 *
 * المسار الكامل:
 *  1. زائر يفتح أي إعلان منشور (وظيفة/عقار/سلعة/خدمة برمجية) ويضغط
 *     «أنا أطلب هذا» ← `create` (عام، بلا أي كشف لهوية المصدر — القسم ١١).
 *  2. يُحفظ الطلب مع **لقطة** من بيانات المعلن (اسمه، هاتفه، بريده، عنوانه،
 *     منطقته) حتى يبقى التواصل ممكناً بعد تعديل الإعلان أو أرشفته.
 *  3. تُضاف إشعارات اللوحة (نفس سلوك `ingest.requestContact` السابق).
 *  4. الإدارة من اللوحة: `list` / `stats` / `setStatus` / `link` / `addNote`
 *     / `remove` — كلها خلف `requireAdmin`، وتشمل إعلانات المعلن الأخرى
 *     لربط الطالب بالمعلن الرئيسي وصاحب المنتج في خطوة واحدة.
 *
 * 🔐 لا يوجد في هذا الملف أي استعلام عام يعيد بيانات طلب أو بيانات معلن.
 * الدالة العامة الوحيدة `create` تُعيد `{ ok, id }` فقط.
 */
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { enforceRateLimit } from "./rateLimit";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./auth";
import { cleanText } from "./ingestParsers";

export const REQUEST_STATUSES = ["new", "contacted", "linked", "closed", "declined"] as const;

/** مهلة منع تكرار نفس الطلب من نفس الرقم على نفس الإعلان */
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;

function normalizePhone(raw: string): string {
  let digits = (raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // أرقام اليمن المحلية: 7XXXXXXXX أو 07XXXXXXXX → 9677XXXXXXXX
  if (digits.length === 9 && digits.startsWith("7")) digits = `967${digits}`;
  else if (digits.length === 10 && digits.startsWith("07")) digits = `967${digits.slice(1)}`;
  return digits.slice(0, 15);
}

function locationOf(fields: unknown): string | undefined {
  const f = (fields ?? {}) as Record<string, unknown>;
  for (const key of ["district", "city", "governorate", "location"]) {
    const value = f[key];
    if (typeof value === "string" && value.trim()) return cleanText(value, 80);
  }
  return undefined;
}

/** لقطة بيانات صاحب الإعلان — تُحفظ مرة واحدة ولا تتغير بتغير الإعلان لاحقاً. */
export function advertiserSnapshot(sub: {
  fullName: string;
  phone: string;
  email?: string;
  address?: string;
  fields?: unknown;
  price?: number;
  currency?: string;
}) {
  return {
    advertiserName: sub.fullName,
    advertiserPhone: sub.phone,
    advertiserEmail: sub.email,
    advertiserAddress: sub.address,
    advertiserLocation: locationOf(sub.fields),
    price: sub.price,
    currency: sub.currency,
  };
}

/**
 * تسجيل طلب تواصل (يُستخدم من `requests.create` ومن `ingest.requestContact`
 * ليبقى العملاء على الإصدارات السابقة يعملون بلا تحديث التطبيق).
 */
export async function registerContactRequest(
  ctx: MutationCtx,
  submissionId: Id<"submissions">,
  input: { name: string; phone: string; note?: string; channel?: string }
) {
  const sub = await ctx.db.get(submissionId);
  if (!sub || sub.status !== "published") throw new ConvexError("الإعلان غير متاح");

  const name = cleanText(input.name ?? "", 80);
  const phone = normalizePhone(input.phone);
  if (name.length < 2) throw new ConvexError("الاسم قصير جداً");
  if (phone.replace(/\D/g, "").length < 7) throw new ConvexError("رقم التواصل غير صالح");
  const note = input.note ? cleanText(input.note, 400) : undefined;
  await enforceRateLimit(ctx, "contact_request", phone, 8, 3600_000);

  // منع التكرار: نفس الرقم على نفس الإعلان خلال ٣٠ دقيقة → طلب واحد فقط.
  const recent = await ctx.db
    .query("contactRequests")
    .withIndex("by_submission", (q) => q.eq("submissionId", submissionId))
    .order("desc")
    .take(20);
  const now = Date.now();
  const duplicate = recent.find(
    (r) => r.requesterPhone === phone && now - r.createdAt < DUPLICATE_WINDOW_MS
  );
  if (duplicate) return { ok: true as const, id: duplicate._id, duplicate: true as const };

  const id = await ctx.db.insert("contactRequests", {
    submissionId,
    submissionTitle: sub.title,
    category: sub.category,
    type: sub.type,
    ...advertiserSnapshot(sub as any),
    requesterName: name,
    requesterPhone: phone,
    requesterNote: note,
    channel: input.channel,
    status: "new",
    createdAt: now,
    updatedAt: now,
  });

  // إشعار اللوحة — نفس صيغة ما سبق (استمرارية لسجل الإشعارات القائم).
  await ctx.db.insert("notifications", {
    title: `📩 طلب تواصل: ${sub.title.slice(0, 80)}`,
    message:
      `الزائر: ${name}\n` +
      `الهاتف: ${phone}\n` +
      (note ? `الرسالة: ${note}\n` : "") +
      `الإعلان: ${sub.title.slice(0, 120)}\n` +
      `القسم: ${sub.category} — افتح «طلبات العملاء» في اللوحة للتواصل والربط.`,
    category: "contact_request",
    createdAt: now,
  });

  return { ok: true as const, id, duplicate: false as const };
}

/**
 * 🎁 طلب عرض ترويجي (قسم العروض) — نفس المسار: يُسجَّل في `contactRequests`
 * بلقطة الناشر (منصة ViP Yemen) ليدخل مباشرةً إلى مركز «إدارة الإعلانات
 * والعروض» في لوحة التحكم، ومنه يُوجَّه العميل إلى جهة العرض.
 */
export async function registerOfferRequest(
  ctx: MutationCtx,
  offerId: Id<"offers">,
  input: { name: string; phone: string; note?: string; channel?: string }
) {
  const offer = await ctx.db.get(offerId);
  if (!offer || offer.status !== "published") throw new ConvexError("العرض غير متاح");
  if (offer.platformExpiresAt && offer.platformExpiresAt < Date.now()) {
    throw new ConvexError("انتهت مدة العرض");
  }

  const name = cleanText(input.name ?? "", 80);
  const phone = normalizePhone(input.phone);
  if (name.length < 2) throw new ConvexError("الاسم قصير جداً");
  if (phone.replace(/\D/g, "").length < 7) throw new ConvexError("رقم التواصل غير صالح");
  const note = input.note ? cleanText(input.note, 400) : undefined;
  await enforceRateLimit(ctx, "offer_request", phone, 8, 3600_000);
  const now = Date.now();

  const recent = await ctx.db
    .query("contactRequests")
    .withIndex("by_offer", (q) => q.eq("offerId", offerId))
    .order("desc")
    .take(20);
  const duplicate = recent.find(
    (r) => r.requesterPhone === phone && now - r.createdAt < DUPLICATE_WINDOW_MS
  );
  if (duplicate) return { ok: true as const, id: duplicate._id, duplicate: true as const };

  const id = await ctx.db.insert("contactRequests", {
    offerId,
    submissionTitle: offer.title,
    category: "offers",
    type: "offer",
    advertiserName: "ViP Yemen — إدارة العروض الترويجية",
    advertiserPhone: "00967711780999",
    advertiserEmail: "ViPYemen1@outlook.com",
    price: offer.offerPrice,
    currency: "yer",
    requesterName: name,
    requesterPhone: phone,
    requesterNote: note,
    channel: input.channel,
    status: "new",
    createdAt: now,
    updatedAt: now,
  });

  await ctx.db.insert("notifications", {
    title: `🎁 طلب عرض: ${offer.title.slice(0, 80)}`,
    message:
      `الزائر: ${name}\n` +
      `الهاتف: ${phone}\n` +
      (note ? `الرسالة: ${note}\n` : "") +
      `العرض: ${offer.title.slice(0, 120)}\n` +
      `القسم: offers — افتح «إدارة الإعلانات والعروض» للتواصل والتوجيه.`,
    category: "contact_request",
    createdAt: now,
  });

  return { ok: true as const, id, duplicate: false as const };
}

/** 📬 رسالة تواصل عامة من تذييل المنصة — تُحفظ وتُنشئ إشعاراً للإدارة. */
export const contactMessage = mutation({
  args: {
    name: v.string(),
    phone: v.string(),
    message: v.string(),
    channel: v.optional(v.string()),
    /** 🕵️ حقل خفي (honeypot): الإنسان لا يراه ولا يملؤه؛ اكتماله يعني بوتاً. */
    website: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // الرد الناجح الصامت يخدع البوت بلا كتابة صف أو إشعار في قاعدة البيانات.
    if (args.website?.trim()) return { ok: true as const, id: "ignored", duplicate: true as const };

    const name = cleanText(args.name, 80);
    const phone = normalizePhone(args.phone);
    const message = cleanText(args.message, 1200);
    if (!name || name.length < 2) throw new ConvexError("الاسم قصير جداً");
    if (phone.length < 7 || phone.length > 15) throw new ConvexError("رقم التواصل غير صالح — أدخل رقماً حقيقياً");
    if (!message || message.length < 5) throw new ConvexError("الرسالة قصيرة جداً");

    // 🔒 عميل حقيقي واحد = رسالة واحدة كل 24 ساعة لكل رقم هاتف.
    // العدّاد مُجزّأ في قاعدة البيانات، فلا يُخزَّن الرقم نفسه في جدول الحدود.
    try {
      await enforceRateLimit(ctx, "contact_message_daily", phone, 1, 24 * 3600_000);
    } catch {
      throw new ConvexError("تم إرسال رسالة واحدة من هذا الرقم خلال 24 ساعة — يمكنك التواصل مجدداً غداً");
    }

    const now = Date.now();
    const id = await ctx.db.insert("contactMessages", {
      name,
      phone,
      message,
      channel: args.channel ? cleanText(args.channel, 20) : undefined,
      status: "new",
      createdAt: now,
    });
    await ctx.db.insert("notifications", {
      title: "📬 رسالة تواصل جديدة",
      message:
        `الاسم: ${name}\n` +
        `الهاتف: ${phone}\n` +
        `الرسالة: ${message}\n` +
        `المصدر: ${args.channel ? cleanText(args.channel, 20) : "footer"} — افتح «إدارة الإعلانات والعروض» للرد.`,
      category: "contact_message",
      createdAt: now,
    });
    return { ok: true as const, id, duplicate: false as const };
  },
});

/** 📥 صندوق رسائل «تواصل سريع» — للإدارة فقط. */
export const listContactMessages = query({
  args: { token: v.string(), status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const rows = await ctx.db
      .query("contactMessages")
      .withIndex("by_created")
      .order("desc")
      .take(300);
    return rows
      .filter((r) => !args.status || args.status === "all" || r.status === args.status)
      .map((r) => ({
        _id: r._id,
        name: r.name,
        phone: r.phone,
        message: r.message,
        channel: r.channel,
        status: r.status,
        createdAt: r.createdAt,
      }));
  },
});

/** ✅ تعليم رسالة تواصل بأنها تمت معالجتها أو أرشفتها. */
export const setContactMessageStatus = mutation({
  args: { token: v.string(), id: v.id("contactMessages"), status: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    if (!["new", "handled", "archived"].includes(args.status)) {
      throw new ConvexError("حالة غير مدعومة");
    }
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("الرسالة غير موجودة");
    await ctx.db.patch(args.id, { status: args.status });
    return { ok: true };
  },
});

/** طلب عرض ترويجي من أي زائر — يُعيد نجاحاً بلا أي بيانات داخلية. */
export const createForOffer = mutation({
  args: {
    offerId: v.id("offers"),
    name: v.string(),
    phone: v.string(),
    note: v.optional(v.string()),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const res = await registerOfferRequest(ctx, args.offerId, {
      name: args.name,
      phone: args.phone,
      note: args.note,
      channel: args.channel,
    });
    return { ok: res.ok };
  },
});

/** طلب عام من أي زائر — يُعيد حالة نجاح بلا أي بيانات داخلية. */
export const create = mutation({
  args: {
    submissionId: v.id("submissions"),
    name: v.string(),
    phone: v.string(),
    note: v.optional(v.string()),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const res = await registerContactRequest(ctx, args.submissionId, {
      name: args.name,
      phone: args.phone,
      note: args.note,
      channel: args.channel,
    });
    return { ok: res.ok };
  },
});

/** عدّاد الطلبات الجديدة + توزيع الحالات — لشارة القائمة ولوحة النظرة العامة. */
export const stats = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db.query("contactRequests").withIndex("by_created").order("desc").take(2000);
    const byStatus: Record<string, number> = {};
    for (const s of REQUEST_STATUSES) byStatus[s] = 0;
    for (const r of rows) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    return {
      total: rows.length,
      pending: byStatus.new ?? 0,
      contacted: byStatus.contacted ?? 0,
      linked: byStatus.linked ?? 0,
      closed: byStatus.closed ?? 0,
      declined: byStatus.declined ?? 0,
      byStatus,
    };
  },
});

/** قائمة الطلبات كاملة البيانات (المعلن + الطالب) — لوحة التحكم فقط. */
export const list = query({
  args: {
    token: v.string(),
    status: v.optional(v.string()),
    category: v.optional(v.string()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    let rows = await ctx.db
      .query("contactRequests")
      .withIndex("by_created")
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 150, 1), 300));

    if (args.status && args.status !== "all") rows = rows.filter((r) => r.status === args.status);
    if (args.category && args.category !== "all") rows = rows.filter((r) => r.category === args.category);

    const q = (args.search ?? "").trim().toLowerCase();
    if (q) {
      const digits = q.replace(/\D/g, "");
      rows = rows.filter(
        (r) =>
          [r.requesterName, r.requesterPhone, r.advertiserName, r.advertiserPhone, r.submissionTitle, r.advertiserAddress ?? "", r.advertiserLocation ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(q) ||
          (digits.length >= 3 &&
            `${r.requesterPhone} ${r.advertiserPhone}`.replace(/\D/g, "").includes(digits))
      );
    }

    // 🧩 بقية إعلانات نفس المعلن (مفتاح الربط: هاتف المعلن) — تمكّن الإدارة من
    // ربط الطالب بكل عروض المعلن الرئيسي/صاحب المنتج في نقرة واحدة.
    return Promise.all(
      rows.map(async (r) => {
        const owned =
          r.submissionId && r.advertiserPhone
            ? await ctx.db
                .query("submissions")
                .withIndex("by_phone", (q) => q.eq("phone", r.advertiserPhone))
                .take(12)
            : [];
        return {
          ...r,
          advertiserListings: owned
            .filter((s) => s._id !== r.submissionId && (s.status === "published" || s.status === "sold"))
            .slice(0, 6)
            .map((s) => ({
              _id: s._id,
              title: s.title,
              category: s.category,
              status: s.status,
              price: s.price,
              currency: s.currency,
            })),
        };
      })
    );
  },
});

/** تغيير حالة الطلب (تواصل/ربط/إغلاق/رفض) مع تسجيل من نفّذ ذلك. */
export const setStatus = mutation({
  args: {
    token: v.string(),
    id: v.id("contactRequests"),
    status: v.string(),
    note: v.optional(v.string()),
    linkMethod: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("الطلب غير موجود");
    if (!REQUEST_STATUSES.includes(args.status as any)) throw new ConvexError("حالة غير معروفة");

    const now = Date.now();
    const actor = user.name || "الإدارة";
    const note = args.note ? cleanText(args.note, 400) : undefined;
    const patch: Record<string, unknown> = {
      status: args.status,
      handledBy: actor,
      updatedAt: now,
    };
    if (args.status === "linked") {
      patch.linkedAt = now;
      patch.linkedBy = actor;
      patch.linkMethod = args.linkMethod ?? row.linkMethod ?? "whatsapp";
    }
    if (note || args.status !== row.status) {
      patch.notes = [
        ...(row.notes ?? []),
        {
          at: now,
          by: actor,
          status: args.status,
          text:
            note ??
            (args.status === "linked"
              ? "تم ربط طالب الخدمة بالمعلن وفتح قناة تواصل مباشرة بينهما."
              : `تحديث الحالة إلى ${args.status}`),
        },
      ].slice(-40);
    }
    if (args.status === "contacted" && !row.adminNote && note) patch.adminNote = note;
    await ctx.db.patch(args.id, patch);
    return { ok: true };
  },
});

/** ملاحظة متابعة دون تغيير الحالة. */
export const addNote = mutation({
  args: { token: v.string(), id: v.id("contactRequests"), text: v.string() },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("الطلب غير موجود");
    const text = cleanText(args.text, 400);
    if (text.length < 2) throw new ConvexError("الملاحظة قصيرة جداً");
    const now = Date.now();
    await ctx.db.patch(args.id, {
      notes: [...(row.notes ?? []), { at: now, by: user.name || "الإدارة", text }].slice(-40),
      adminNote: text,
      updatedAt: now,
    });
    return { ok: true };
  },
});

/** حذف طلب (تنظيف سجل) — الإدارة فقط. */
export const remove = mutation({
  args: { token: v.string(), id: v.id("contactRequests") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) return { ok: true };
    await ctx.db.delete(args.id);
    return { ok: true };
  },
});
