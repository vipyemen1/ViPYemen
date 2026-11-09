/**
 * 🎛️ إدارة الإعلانات والعروض — مركز التحكم الموحّد (لوحة التحكم فقط)
 *
 * يجمع في شاشة واحدة كل ما نُشر على واجهات المنصة:
 *   التوظيف · العقارات · التسويق الإلكتروني · البرمجيات · العروض الترويجية
 * مع **جهة النشر الرئيسية** لكل إعلان (الاسم، النشاط، العنوان، المنطقة،
 * أرقام التواصل والبريد) وكل طلب وصله من العملاء، وأدوات الربط المباشر:
 *   • إرسال بيانات العميل إلى الناشر برسالة واتساب جاهزة.
 *   • الرد على العميل وبيانات الناشر كاملة.
 *   • تعليم الطلب «مُوجَّه/مربوط» مع تسجيل من نفّذه ووسيلته.
 *
 * 🔐 كل دوال هذا الملف خلف `requireAdmin` — لا استعلام عام واحد هنا، ولا
 * يخرج أي حقل داخلي (internalSourceRef/sourceUrl) إلى أي واجهة.
 */
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./auth";
import { cleanText } from "./ingestParsers";

const SECTION_KEYS = ["jobs", "real_estate", "emarket", "software", "offers"] as const;

/** ناشر العروض الترويجية هو المنصة نفسها (لا ناشر خارجي في جدول offers). */
const PLATFORM_PUBLISHER = {
  name: "ViP Yemen — إدارة العروض الترويجية",
  phone: "00967711780999",
  email: "vipservicesyemen@gmail.com",
  activity: "منصة إعلانية",
} as const;

function normPhone(raw?: string): string {
  return (raw ?? "").replace(/[^\d]/g, "");
}

function locationOf(fields: unknown): string | undefined {
  const f = (fields ?? {}) as Record<string, unknown>;
  for (const key of ["district", "city", "governorate", "location"]) {
    const value = f[key];
    if (typeof value === "string" && value.trim()) return cleanText(value, 80);
  }
  return undefined;
}

/** أعلى رقم مسموح به لأي قائمة في هذه اللوحة (حماية حجم الاستجابة). */
const MAX_LISTINGS = 220;
const MAX_PUBLISHERS = 90;
const MAX_REQUESTS_PER_LISTING = 6;

type PublisherBucket = {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  location?: string;
  activity: string;
  sections: string[];
  listings: number;
  requests: number;
  newRequests: number;
  lastRequestAt?: number;
};

export const board = query({
  args: {
    token: v.string(),
    category: v.optional(v.string()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);

    const subs = await ctx.db.query("submissions").withIndex("by_created").order("desc").take(700);
    const offers = await ctx.db.query("offers").take(300);
    const requests = await ctx.db
      .query("contactRequests")
      .withIndex("by_created")
      .order("desc")
      .take(1500);

    const requestsBySubmission = new Map<string, typeof requests>();
    const requestsByOffer = new Map<string, typeof requests>();
    for (const r of requests) {
      const key = r.submissionId ?? r.offerId;
      if (!key) continue;
      const map = r.submissionId ? requestsBySubmission : requestsByOffer;
      const arr = map.get(key as string) ?? [];
      arr.push(r);
      map.set(key as string, arr);
    }

    const publishers = new Map<string, PublisherBucket>();
    const bucket = (input: {
      phone: string;
      name: string;
      email?: string;
      address?: string;
      location?: string;
      activity: string;
      section: string;
    }) => {
      const key = normPhone(input.phone) || `name:${input.name}`;
      const cur =
        publishers.get(key) ??
        ({
          phone: input.phone,
          name: input.name,
          email: input.email,
          address: input.address,
          location: input.location,
          activity: input.activity,
          sections: [],
          listings: 0,
          requests: 0,
          newRequests: 0,
        } as PublisherBucket);
      if (!cur.email && input.email) cur.email = input.email;
      if (!cur.address && input.address) cur.address = input.address;
      if (!cur.location && input.location) cur.location = input.location;
      if (!cur.sections.includes(input.section)) cur.sections.push(input.section);
      publishers.set(key, cur);
      return cur;
    };

    type ListingRow = {
      kind: "ad" | "offer";
      _id: string;
      title: string;
      category: string;
      type: string;
      status: string;
      price?: number;
      currency?: string;
      createdAt: number;
      publishedAt?: number;
      liveUntil?: number;
      archived?: boolean;
      publisher: PublisherBucket;
      requestsTotal: number;
      requestsNew: number;
      requests: Array<{
        _id: string;
        requesterName: string;
        requesterPhone: string;
        requesterNote?: string;
        status: string;
        createdAt: number;
        linkedAt?: number;
        handledBy?: string;
      }>;
    };

    const rows: ListingRow[] = [];
    const seenSections = new Set<string>();
    for (const s of subs) {
      if (!SECTION_KEYS.includes(s.category as (typeof SECTION_KEYS)[number])) continue;
      if (s.category !== "offers") seenSections.add(s.category);
      const list = requestsBySubmission.get(s._id) ?? [];
      const pub = bucket({
        phone: s.phone,
        name: s.fullName,
        email: s.email,
        address: s.address,
        location: locationOf(s.fields),
        activity: s.category,
        section: s.category,
      });
      pub.listings += 1;
      pub.requests += list.length;
      pub.newRequests += list.filter((r) => r.status === "new").length;
      if (list[0] && (!pub.lastRequestAt || list[0].createdAt > pub.lastRequestAt)) {
        pub.lastRequestAt = list[0].createdAt;
      }
      rows.push({
        kind: "ad",
        _id: s._id,
        title: s.title,
        category: s.category,
        type: s.type,
        status: s.status,
        price: s.price,
        currency: s.currency,
        createdAt: s.createdAt,
        publishedAt: s.publishedAt,
        liveUntil: s.platformExpiresAt,
        publisher: pub,
        requestsTotal: list.length,
        requestsNew: list.filter((r) => r.status === "new").length,
        requests: list.slice(0, MAX_REQUESTS_PER_LISTING).map((r) => ({
          _id: r._id,
          requesterName: r.requesterName,
          requesterPhone: r.requesterPhone,
          requesterNote: r.requesterNote,
          status: r.status,
          createdAt: r.createdAt,
          linkedAt: r.linkedAt,
          handledBy: r.handledBy,
        })),
      });
    }

    for (const o of offers) {
      const list = requestsByOffer.get(o._id) ?? [];
      const pub = bucket({
        phone: PLATFORM_PUBLISHER.phone,
        name: PLATFORM_PUBLISHER.name,
        email: PLATFORM_PUBLISHER.email,
        activity: PLATFORM_PUBLISHER.activity,
        section: "offers",
      });
      pub.listings += 1;
      pub.requests += list.length;
      pub.newRequests += list.filter((r) => r.status === "new").length;
      if (list[0] && (!pub.lastRequestAt || list[0].createdAt > pub.lastRequestAt)) {
        pub.lastRequestAt = list[0].createdAt;
      }
      rows.push({
        kind: "offer",
        _id: o._id,
        title: o.title,
        category: "offers",
        type: "offer",
        status: o.status,
        price: o.offerPrice,
        currency: "yer",
        createdAt: o.createdAt,
        liveUntil: o.platformExpiresAt,
        publisher: pub,
        requestsTotal: list.length,
        requestsNew: list.filter((r) => r.status === "new").length,
        requests: list.slice(0, MAX_REQUESTS_PER_LISTING).map((r) => ({
          _id: r._id,
          requesterName: r.requesterName,
          requesterPhone: r.requesterPhone,
          requesterNote: r.requesterNote,
          status: r.status,
          createdAt: r.createdAt,
          linkedAt: r.linkedAt,
          handledBy: r.handledBy,
        })),
      });
    }

    const q = (args.search ?? "").trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    let filtered = rows;
    if (args.category && args.category !== "all") {
      filtered = filtered.filter((r) => r.category === args.category);
    }
    if (q) {
      filtered = filtered.filter(
        (r) =>
          [r.title, r.publisher.name, r.publisher.phone, r.publisher.address ?? "", r.publisher.location ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(q) ||
          (digits.length >= 3 &&
            `${r.publisher.phone} ${r.requests.map((x) => x.requesterPhone).join(" ")}`
              .replace(/\D/g, "")
              .includes(digits))
      );
    }

    const publisherList = [...publishers.values()]
      .sort((a, b) => b.requests - a.requests || b.listings - a.listings)
      .slice(0, MAX_PUBLISHERS);

    const publishedAds = rows.filter((r) => r.kind === "ad" && r.status === "published").length;
    return {
      stats: {
        listed: rows.length,
        ads: rows.filter((r) => r.kind === "ad").length,
        publishedAds,
        offers: rows.filter((r) => r.kind === "offer").length,
        publishers: publisherList.length,
        requests: rows.reduce((n, r) => n + r.requestsTotal, 0),
        newRequests: rows.reduce((n, r) => n + r.requestsNew, 0),
        pendingPublishers: publisherList.filter((p) => p.newRequests > 0).length,
        sections: [...SECTION_KEYS].filter((s) => s === "offers" || seenSections.has(s)),
      },
      publishers: publisherList,
      listings: filtered.slice(0, MAX_LISTINGS),
      platformPublisher: PLATFORM_PUBLISHER,
    };
  },
});

/**
 * تصحيح بيانات جهة النشر من داخل المركز — يُحدّث الإعلان نفسه **ولقطة**
 * الطلبات المفتوحة عليه، فلا يبقى عميل مربوطاً برقم قديم بعد التعديل.
 */
export const updatePublisher = mutation({
  args: {
    token: v.string(),
    submissionId: v.id("submissions"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const sub = await ctx.db.get(args.submissionId);
    if (!sub) throw new ConvexError("الإعلان غير موجود");

    const name = args.name !== undefined ? cleanText(args.name, 80) : undefined;
    const phone = args.phone !== undefined ? args.phone.replace(/[^\d+]/g, "").slice(0, 20) : undefined;
    const email = args.email !== undefined ? cleanText(args.email, 120) : undefined;
    const address = args.address !== undefined ? cleanText(args.address, 160) : undefined;

    if (name !== undefined && name.length < 2) throw new ConvexError("اسم الناشر قصير جداً");
    if (phone !== undefined && phone.replace(/\D/g, "").length < 7) {
      throw new ConvexError("رقم الناشر غير صالح");
    }

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (name) patch.fullName = name;
    if (phone) patch.phone = phone;
    if (email !== undefined) patch.email = email || undefined;
    if (address !== undefined) patch.address = address || undefined;
    await ctx.db.patch(args.submissionId, patch);

    // تحديث لقطة الطلبات غير المغلقة حتى لا يوجَّه عميل إلى رقم قديم.
    const open = await ctx.db
      .query("contactRequests")
      .withIndex("by_submission", (q) => q.eq("submissionId", args.submissionId))
      .order("desc")
      .take(60);
    let patched = 0;
    for (const r of open) {
      if (r.status === "closed" || r.status === "declined") continue;
      const snap: Record<string, unknown> = {};
      if (name) snap.advertiserName = name;
      if (phone) snap.advertiserPhone = phone;
      if (email !== undefined) snap.advertiserEmail = email || undefined;
      if (address !== undefined) snap.advertiserAddress = address || undefined;
      if (Object.keys(snap).length === 0) continue;
      snap.updatedAt = Date.now();
      snap.notes = [
        ...(r.notes ?? []),
        {
          at: Date.now(),
          by: user.name || "الإدارة",
          text: "تم تصحيح بيانات الناشر في هذا الطلب من مركز إدارة الإعلانات والعروض.",
        },
      ].slice(-40);
      await ctx.db.patch(r._id, snap);
      patched += 1;
    }

    return { ok: true, updatedRequests: patched };
  },
});

/** تسجيل توجيه العميل إلى الناشر (يُستدعى بعد فتح واتساب الناشر بالرسالة الجاهزة). */
export const markForwarded = mutation({
  args: {
    token: v.string(),
    requestId: v.id("contactRequests"),
    method: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.requestId);
    if (!row) throw new ConvexError("الطلب غير موجود");
    const now = Date.now();
    const actor = user.name || "الإدارة";
    await ctx.db.patch(args.requestId, {
      status: "linked",
      linkedAt: now,
      linkedBy: actor,
      handledBy: actor,
      linkMethod: args.method ?? "whatsapp",
      updatedAt: now,
      notes: [
        ...(row.notes ?? []),
        {
          at: now,
          by: actor,
          status: "linked",
          text:
            args.note ??
            "تم توجيه العميل إلى جهة النشر الرئيسية برسالة واتساب تحمل بياناته كاملة وطلب الإعلان.",
        },
      ].slice(-40),
    });
    return { ok: true };
  },
});

/** رد الإدارة على العميل (يُخزَّن في سجل الطلب ويُسجَّل من نفّذه). */
export const replyToCustomer = mutation({
  args: { token: v.string(), requestId: v.id("contactRequests"), text: v.string() },
  handler: async (ctx, args) => {
    const user = await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.requestId);
    if (!row) throw new ConvexError("الطلب غير موجود");
    const text = cleanText(args.text, 400);
    if (text.length < 2) throw new ConvexError("الرد قصير جداً");
    const now = Date.now();
    const actor = user.name || "الإدارة";
    await ctx.db.patch(args.requestId, {
      adminNote: text,
      handledBy: actor,
      updatedAt: now,
      status: row.status === "new" ? "contacted" : row.status,
      notes: [
        ...(row.notes ?? []),
        { at: now, by: actor, status: row.status === "new" ? "contacted" : row.status, text },
      ].slice(-40),
    });
    return { ok: true };
  },
});

/** عدّاد سريع لشارة القسم في القائمة الجانبية. */
export async function promotionsBadge(ctx: QueryCtx): Promise<number> {
  const rows = await ctx.db
    .query("contactRequests")
    .withIndex("by_created")
    .order("desc")
    .take(500);
  return rows.filter((r) => r.status === "new").length;
}
