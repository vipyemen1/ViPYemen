import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { randomToken, sha256Hex } from "./auth";

const LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PUBLIC_BASE = "https://vi-p-yemen.vercel.app/messages?token=";

type MatchLike = {
  _id?: string;
  category: string;
  requestId: string;
  offerId: string;
  requestName: string;
  offerName: string;
  requestPhone: string;
  offerPhone: string;
};

/**
 * 💬 إنشاء (أو إعادة فتح) محادثة مطابقة مع روابط وصول جديدة لكل طرف.
 * لا تُخزَّن الرموز الخام؛ تُجزّأ فقط، ويُعاد الرابط مرة واحدة للإرسال.
 */
export async function ensureConversation(ctx: MutationCtx, match: MatchLike) {
  let conversation = match._id
    ? await ctx.db
        .query("conversations")
        .withIndex("by_match", (q) => q.eq("matchId", match._id as any))
        .first()
    : null;

  if (!conversation) {
    const id = await ctx.db.insert("conversations", {
      matchId: match._id as any,
      category: match.category,
      requestId: match.requestId,
      offerId: match.offerId,
      requestName: match.requestName,
      offerName: match.offerName,
      requestPhone: match.requestPhone,
      offerPhone: match.offerPhone,
      status: "open",
      createdAt: Date.now(),
    });
    conversation = await ctx.db.get(id);
  }
  if (!conversation) throw new ConvexError("تعذّر إنشاء المحادثة");

  const now = Date.now();
  const expiresAt = now + LINK_TTL_MS;
  const rawRequest = randomToken();
  const rawOffer = randomToken();
  await ctx.db.insert("chatAccess", {
    conversationId: conversation._id,
    tokenHash: await sha256Hex(rawRequest),
    role: "request",
    displayName: match.requestName,
    expiresAt,
    createdAt: now,
  });
  await ctx.db.insert("chatAccess", {
    conversationId: conversation._id,
    tokenHash: await sha256Hex(rawOffer),
    role: "offer",
    displayName: match.offerName,
    expiresAt,
    createdAt: now,
  });

  return {
    conversationId: conversation._id,
    requestLink: `${PUBLIC_BASE}${encodeURIComponent(rawRequest)}`,
    offerLink: `${PUBLIC_BASE}${encodeURIComponent(rawOffer)}`,
    expiresAt,
  };
}

/** 📨 إشعار الطرفين برابط المحادثة عبر واتساب عند توفره، بلا كشف رقم للآخر. */
export async function notifyConversationLinks(
  ctx: MutationCtx,
  match: MatchLike,
  links: { requestLink: string; offerLink: string }
) {
  const text = (name: string, other: string, link: string) =>
    `مرحباً ${name}،\nتم إنشاء محادثة توافق داخل ViP Yemen مع ${other}.\nادخل من رابطك الخاص (صالح 30 يوماً):\n${link}\n\nلا تشارك الرابط مع أي شخص.`;
  for (const [phone, payload] of [
    [match.requestPhone, text(match.requestName, match.offerName, links.requestLink)],
    [match.offerPhone, text(match.offerName, match.requestName, links.offerLink)],
  ] as const) {
    try {
      await ctx.scheduler.runAfter(0, internal.whatsapp.sendDirect, { phone, text: payload });
    } catch {
      /* غياب مزود الإرسال لا يمنع فتح المحادثة */
    }
  }
}

/** فتح محادثة من رابط وصول — الاستعلام الوحيد العام. */
export const getConversation = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!token || token.length < 20) return null;
    const tokenHash = await sha256Hex(token);
    const access = await ctx.db
      .query("chatAccess")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!access) return null;
    if (access.expiresAt < Date.now()) return null;
    const conversation = await ctx.db.get(access.conversationId);
    if (!conversation || conversation.status !== "open") return null;
    const newest = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("desc")
      .take(200);
    const messages = [...newest].reverse();
    const lastReadAt = access.lastReadAt ?? 0;
    const unread = messages.filter(
      (m) => m.role !== access.role && m.role !== "system" && m.createdAt > lastReadAt
    ).length;
    const otherName =
      access.role === "request" ? conversation.offerName : conversation.requestName;
    return {
      role: access.role,
      displayName: access.displayName,
      otherName,
      category: conversation.category,
      title:
        access.role === "request"
          ? conversation.requestId
          : conversation.offerId,
      messages: messages.map((m) => ({
        _id: m._id,
        role: m.role,
        body: m.body,
        createdAt: m.createdAt,
      })),
      unread,
      lastReadAt,
      expiresAt: access.expiresAt,
    };
  },
});

/** إرسال رسالة داخل المحادثة — مع حد 10 رسائل/دقيقة لكل رابط. */
export const sendMessage = mutation({
  args: { token: v.string(), body: v.string() },
  handler: async (ctx, { token, body }) => {
    const text = body.trim();
    if (text.length < 1) throw new ConvexError("الرسالة فارغة");
    if (text.length > 1200) throw new ConvexError("الرسالة طويلة جداً (1200 حرف كحد أقصى)");
    const tokenHash = await sha256Hex(token);
    const access = await ctx.db
      .query("chatAccess")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!access) throw new ConvexError("رابط المحادثة غير صالح");
    if (access.expiresAt < Date.now()) throw new ConvexError("انتهت صلاحية رابط المحادثة");
    const conversation = await ctx.db.get(access.conversationId);
    if (!conversation || conversation.status !== "open")
      throw new ConvexError("المحادثة مغلقة");

    const recent = await ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("desc")
      .take(30);
    const now = Date.now();
    if (recent.filter((m) => m.role === access.role && m.createdAt > now - 60_000).length >= 10) {
      throw new ConvexError("تم إرسال رسائل كثيرة — انتظر دقيقة ثم حاول");
    }

    const id = await ctx.db.insert("messages", {
      conversationId: conversation._id,
      role: access.role,
      body: text.replace(/<[^>]*>/g, "").slice(0, 1200),
      createdAt: now,
    });
    await ctx.db.patch(conversation._id, { lastMessageAt: now });
    await ctx.db.patch(access._id, { lastReadAt: now });
    // 🔔 إشعار ثنائي الاتجاه: الطرف الآخر يستلم تنبيهاً على هاتفه (بلا محتوى
    // الرسالة حفاظاً على الخصوصية) — عبر واتساب أو OpenWA إن كانت القناة مربوطة.
    const otherPhone =
      access.role === "request" ? conversation.offerPhone : conversation.requestPhone;
    try {
      await ctx.scheduler.runAfter(0, internal.whatsapp.sendDirect, {
        phone: otherPhone,
        text: "لديك رسالة جديدة في محادثة توافق ViP Yemen. افتح رابط المحادثة الخاص بك للرد.",
      });
    } catch {
      /* غياب مزود الإرسال لا يمنع وصول الرسالة داخل المنصة */
    }
    await ctx.db.insert("notifications", {
      title: "رسالة جديدة في محادثة توافق",
      message: `${access.displayName} أرسل رسالة بخصوص مطابقة ${conversation.requestName} ⇄ ${conversation.offerName}`,
      category: "matching",
      createdAt: now,
    });
    return { ok: true as const, id };
  },
});

/** تعليم رسائل المحادثة كمقروءة — يصفّر عدّاد الإشعارات للطرف الحالي. */
export const markRead = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!token || token.length < 20) throw new ConvexError("رابط المحادثة غير صالح");
    const tokenHash = await sha256Hex(token);
    const access = await ctx.db
      .query("chatAccess")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .first();
    if (!access) throw new ConvexError("رابط المحادثة غير صالح");
    if (access.expiresAt < Date.now()) throw new ConvexError("انتهت صلاحية رابط المحادثة");
    await ctx.db.patch(access._id, { lastReadAt: Date.now() });
    return { ok: true as const };
  },
});
